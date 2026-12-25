package com.gennext.gnspider.notification;

import com.gennext.gnspider.auth.CurrentUser;

import com.gennext.gnspider.attendance.AttendanceService;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;

/**
 * Builds the header bell feed: approvals waiting for the signed-in person, reminders about their own work, and messages
 * (decisions on their requests, ticket updates, announcements, birthdays). Every source is read in parallel and on its
 * own, so one missing table or slow query never empties the whole bell.
 */
@Service
public class NotificationService {
    private static final Logger log = LoggerFactory.getLogger(NotificationService.class);
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final String PENDING_LIKE = "LOWER(COALESCE(%s, '')) LIKE '%%pending%%'";

    /** kind: approval | reminder | message. tone: info | warn | danger | success. */
    public record Item(String id, String kind, String title, String detail, String path, String tone, Integer count, String at) {}

    private final JdbcTemplate jdbc;
    private final AttendanceService attendance;
    private final ExecutorService pool = Executors.newFixedThreadPool(8, r -> {
        Thread thread = new Thread(r, "notifications");
        thread.setDaemon(true);
        return thread;
    });

    public NotificationService(JdbcTemplate jdbc, AttendanceService attendance) {
        this.jdbc = jdbc;
        this.attendance = attendance;
    }

    public Map<String, Object> feed(Authentication auth) {
        Who who = who(auth);
        List<Supplier<List<Item>>> sources = List.of(
                () -> leaveApprovals(who), () -> wfhApprovals(who), () -> dsrApprovals(who), () -> attendanceApprovals(auth, who),
                () -> hrApprovals(who), () -> pmsItems(who), () -> attendanceReminders(who), () -> dsrReminder(who),
                () -> upcomingHolidays(), () -> myDecisions(who), () -> myTickets(who), () -> announcement(),
                () -> birthdays(auth), () -> interviewsToday(who), () -> taskApprovals(who), () -> completionSignOffs(who));
        List<CompletableFuture<List<Item>>> futures = sources.stream()
                .map(source -> CompletableFuture.supplyAsync(() -> safely(source), pool)).toList();
        List<Item> items = new ArrayList<>();
        futures.forEach(future -> items.addAll(future.join()));
        items.sort(Comparator.comparingInt((Item item) -> switch (item.kind()) { case "approval" -> 0; case "reminder" -> 1; default -> 2; })
                .thenComparing(item -> item.at() == null ? "" : item.at(), Comparator.reverseOrder()));
        int approvals = items.stream().filter(i -> i.kind().equals("approval")).mapToInt(i -> i.count() == null ? 1 : i.count()).sum();
        return Map.of("items", items, "approvals", approvals, "generatedAt", java.time.ZonedDateTime.now(IST).toString());
    }

    private List<Item> safely(Supplier<List<Item>> source) {
        try {
            return source.get();
        } catch (RuntimeException exception) {
            log.debug("Notification source skipped: {}", exception.getMessage());
            return List.of();
        }
    }

    /* ---------------- Approvals ---------------- */

    private List<Item> leaveApprovals(Who who) {
        if (!who.admin && !who.manager) return List.of();
        int n = who.admin
                ? count("SELECT COUNT(*) FROM apply_leave WHERE " + pending("status"))
                : count("SELECT COUNT(*) FROM apply_leave l WHERE " + pending("l.status") + " AND EXISTS (SELECT 1 FROM employee_details d WHERE TRIM(d.employee_id) = TRIM(l.employee_id) AND LOWER(TRIM(d.reporting_manager)) = LOWER(TRIM(?)))", who.name);
        return n == 0 ? List.of() : List.of(new Item("leave-approvals-" + n, "approval", plural(n, "leave request") + " to approve",
                "Waiting for your approve / reject decision.", "/leave-approvals", "warn", n, null));
    }

    private List<Item> wfhApprovals(Who who) {
        if (!who.admin && !who.manager) return List.of();
        int n = who.admin
                ? count("SELECT COUNT(*) FROM wfh WHERE " + pending("status"))
                : count("SELECT COUNT(*) FROM wfh w WHERE " + pending("w.status") + " AND (LOWER(TRIM(w.reporting_manager)) = LOWER(TRIM(?)) OR EXISTS (SELECT 1 FROM employee_details d WHERE TRIM(d.employee_id) = TRIM(w.employee_id) AND LOWER(TRIM(d.reporting_manager)) = LOWER(TRIM(?))))", who.name, who.name);
        return n == 0 ? List.of() : List.of(new Item("wfh-approvals-" + n, "approval", plural(n, "WFH request") + " to approve",
                "Work-from-home requests from your team.", "/wfh-approvals", "warn", n, null));
    }

    /** Project tasks employees marked done, waiting for the project manager who gave them. */
    private List<Item> taskApprovals(Who who) {
        // Only manager roles review project work; an employee login never sees other employees' tasks.
        if (!who.admin && !who.manager && !who.has("ROLE_PROJECT_MANAGER") && !who.has("ROLE_TEAM_MANAGER")) return List.of();
        // Admins see all; project managers the tasks they gave; anyone the tasks of the people who report to them.
        int n = who.admin
                ? count("SELECT COUNT(*) FROM project_tasks WHERE status = 'Pending Approval' AND COALESCE(dm_status, '') <> 'Requested'")
                : count("""
                        SELECT COUNT(*) FROM project_tasks t
                        WHERE t.status = 'Pending Approval' AND COALESCE(t.dm_status, '') <> 'Requested'
                          AND (FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(t.project_manager), ', ', ',')) > 0
                               OR EXISTS (SELECT 1 FROM employee_details d WHERE TRIM(d.employee_id) = CONVERT(TRIM(t.employee_id) USING utf8mb4) COLLATE utf8mb4_general_ci
                                          AND LOWER(TRIM(d.reporting_manager)) = LOWER(TRIM(?))))
                        """, who.name, who.name);
        // Daily updates waiting for the reporting manager (or the project manager who gave the task).
        n += who.admin
                ? count("SELECT COUNT(*) FROM project_task_logs WHERE review_status = 'Pending'")
                : count("""
                        SELECT COUNT(*) FROM project_task_logs l JOIN project_tasks t ON t.id = l.task_id
                        WHERE l.review_status = 'Pending'
                          AND (FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(t.project_manager), ', ', ',')) > 0
                               OR EXISTS (SELECT 1 FROM employee_details d WHERE TRIM(d.employee_id) = CONVERT(TRIM(t.employee_id) USING utf8mb4) COLLATE utf8mb4_general_ci
                                          AND LOWER(TRIM(d.reporting_manager)) = LOWER(TRIM(?))))
                        """, who.name, who.name);
        return n == 0 ? List.of() : List.of(new Item("task-approvals-" + n, "approval", plural(n, "project update") + " to approve",
                "Daily updates and finished tasks from your team.", "/project-tracking", "warn", n, null));
    }

    /**
     * Closing a finished task: the delivery manager sees completions sent to them; the project manager sees the
     * delivery manager's answer (approved: close the task; not completed: read why).
     */
    private List<Item> completionSignOffs(Who who) {
        List<Item> items = new ArrayList<>();
        if (who.admin || who.has("ROLE_MANAGER")) {
            int n = count("SELECT COUNT(*) FROM project_tasks WHERE status = 'Pending Approval' AND dm_status = 'Requested'");
            if (n > 0) items.add(new Item("dm-signoff-" + n, "approval", plural(n, "project completion") + " to approve",
                    "Project managers say these tasks are completed. Approve, or tell them what is missing.", "/project-view-activity", "warn", n, null));
        }
        String mine = """
                SELECT COUNT(*) FROM project_tasks t
                WHERE t.status = 'Pending Approval' AND t.dm_status = ?
                  AND FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(t.project_manager), ', ', ',')) > 0
                """;
        int approved = count(mine, "Approved", who.name);
        if (approved > 0) items.add(new Item("dm-approved-" + approved, "approval", "Delivery manager approved " + plural(approved, "task"),
                "Close them to finish the employees' work.", "/project-view-activity", "info", approved, null));
        int rejected = count(mine, "Rejected", who.name);
        if (rejected > 0) items.add(new Item("dm-rejected-" + rejected, "message", plural(rejected, "task") + " not completed yet",
                "The delivery manager sent them back with a message.", "/project-view-activity", "danger", rejected, null));
        return items;
    }

    private List<Item> dsrApprovals(Who who) {
        if (!who.manager) return List.of();
        int n = count("""
                SELECT COUNT(*) FROM daily_status_report
                WHERE LOWER(TRIM(reporting_manager)) = LOWER(TRIM(?)) AND date >= ?
                  AND LOWER(COALESCE(status, '')) NOT LIKE 'approved%' AND LOWER(COALESCE(status, '')) NOT LIKE 'rejected%'
                """, who.name, today().minusDays(60));
        return n == 0 ? List.of() : List.of(new Item("dsr-approvals-" + n, "approval", plural(n, "DSR entry", "DSR entries") + " to review",
                "Daily status reports submitted in the last 60 days.", who.has("ROLE_MANAGER") ? "/dsr" : "/dsr-summary", "info", n, null));
    }

    private List<Item> attendanceApprovals(Authentication auth, Who who) {
        if (!who.admin && !who.hr && !who.manager && !who.has("ROLE_PROJECT_MANAGER")) return List.of();
        long n = attendance.requests(auth).stream().filter(row -> Boolean.TRUE.equals(row.get("canDecide"))).count();
        return n == 0 ? List.of() : List.of(new Item("attendance-approvals-" + n, "approval", plural((int) n, "attendance correction") + " to approve",
                "Missed punches and time corrections from your team.", "/attendance-request", "warn", (int) n, null));
    }

    private List<Item> hrApprovals(Who who) {
        if (!who.admin && !who.hr) return List.of();
        List<Item> items = new ArrayList<>();
        int profiles = count("SELECT COUNT(*) FROM employee_profile_change_requests WHERE status = 'PENDING'");
        if (profiles > 0) items.add(new Item("profile-approvals-" + profiles, "approval", plural(profiles, "profile change") + " to review",
                "Employees asked to update their personal details.", "/profile-change-approvals", "info", profiles, null));
        int tickets = count("""
                SELECT COUNT(*) FROM helpdesk
                WHERE (ticket_status IS NULL OR ticket_status NOT IN ('Closed', 'Completed'))
                  AND (ticket_assign_to_id IS NULL OR TRIM(ticket_assign_to_id) = '')
                """);
        if (tickets > 0) items.add(new Item("tickets-unassigned-" + tickets, "approval", plural(tickets, "help-desk ticket") + " not assigned",
                "Assign them so someone picks them up.", "/tickets", "danger", tickets, null));
        return items;
    }

    private List<Item> pmsItems(Who who) {
        List<Item> items = new ArrayList<>();
        if (!who.admin) {
            String stage = jdbc.query("SELECT pms_stage FROM pmstable WHERE TRIM(employee_id) = TRIM(?) ORDER BY id DESC LIMIT 1",
                    rs -> rs.next() ? rs.getString(1) : null, who.id);
            if ("Initiated by HR".equalsIgnoreCase(trim(stage))) items.add(new Item("pms-self-open", "reminder", "Your PMS appraisal is open",
                    "Fill in your project evaluations, goals and self-review, then submit.", "/performance", "warn", null, null));
        }
        if (who.manager || who.has("ROLE_PROJECT_MANAGER")) {
            int n = count("SELECT COUNT(*) FROM pmstable WHERE LOWER(TRIM(manager_name)) = LOWER(TRIM(?)) AND pms_stage = 'Submitted by Employee'", who.name);
            if (n > 0) items.add(new Item("pms-team-" + n, "approval", plural(n, "PMS self-review") + " waiting for you",
                    "Your team submitted their appraisal — add your review.", "/performance", "warn", n, null));
        }
        if (who.admin || who.hr) {
            int n = count("SELECT COUNT(*) FROM pmstable WHERE pms_stage = 'Reviewed by Manager'");
            if (n > 0) items.add(new Item("pms-hr-" + n, "approval", plural(n, "PMS review") + " ready to finalise",
                    "Managers have reviewed these — finalise ratings.", "/performance", "info", n, null));
        }
        return items;
    }

    /* ---------------- Reminders ---------------- */

    private List<Item> attendanceReminders(Who who) {
        if (who.admin) return List.of();
        List<Item> items = new ArrayList<>();
        LocalDate today = today();
        boolean workday = today.getDayOfWeek() != DayOfWeek.SATURDAY && today.getDayOfWeek() != DayOfWeek.SUNDAY
                && count("SELECT COUNT(*) FROM holidays WHERE holiday_date = ? AND COALESCE(restricted, 'No') <> 'Yes'", today) == 0;
        if (workday) {
            int punched = count("SELECT COUNT(*) FROM attendance WHERE TRIM(employee_id) = TRIM(?) AND attendance_date = ? AND login_time IS NOT NULL AND login_time <> ''", who.id, today);
            int onLeave = count("SELECT COUNT(*) FROM apply_leave WHERE TRIM(employee_id) = TRIM(?) AND ? BETWEEN date AND COALESCE(end_date, date) AND LOWER(COALESCE(status, '')) NOT LIKE '%reject%'", who.id, today);
            if (punched == 0 && onLeave == 0) items.add(new Item("punch-in-" + today, "reminder", "You haven't punched in today",
                    "Mark your attendance for " + today + ".", "/attendance", "warn", null, today.toString()));
        }
        int missed = count("""
                SELECT COUNT(*) FROM attendance
                WHERE TRIM(employee_id) = TRIM(?) AND attendance_date >= ? AND attendance_date < ?
                  AND login_time IS NOT NULL AND login_time <> '' AND (logout_time IS NULL OR logout_time = '')
                  AND (edit_status IS NULL OR edit_status <> 'Request Pending')
                """, who.id, today.minusDays(7), today);
        if (missed > 0) items.add(new Item("missed-punch-out-" + missed + "-" + today, "reminder", plural(missed, "missed punch-out") + " this week",
                "Raise an attendance correction so the hours count.", "/attendance-request", "danger", missed, null));
        return items;
    }

    private List<Item> dsrReminder(Who who) {
        if (!who.has("ROLE_EMPLOYEE")) return List.of();
        String last = jdbc.queryForObject("SELECT COALESCE(DATE_FORMAT(MAX(created_date), '%Y-%m-%d'), '') FROM daily_status_report WHERE TRIM(employee_id) = TRIM(?)", String.class, who.id);
        long days = last == null || last.isBlank() ? 999 : java.time.temporal.ChronoUnit.DAYS.between(LocalDate.parse(last), today());
        if (days < 7) return List.of();
        return List.of(new Item("dsr-overdue-" + today(), "reminder", "Your DSR is overdue",
                last == null || last.isBlank() ? "You haven't submitted a daily status report yet." : "Last submitted " + days + " days ago — DSRs are due within 7 days.",
                "/reports", "danger", null, null));
    }

    private List<Item> upcomingHolidays() {
        LocalDate today = today();
        return jdbc.query("""
                SELECT DATE_FORMAT(holiday_date, '%Y-%m-%d'), COALESCE(name, 'Holiday') FROM holidays
                WHERE holiday_date BETWEEN ? AND ? AND COALESCE(restricted, 'No') <> 'Yes' ORDER BY holiday_date LIMIT 3
                """, (rs, i) -> {
            LocalDate date = LocalDate.parse(rs.getString(1));
            long days = java.time.temporal.ChronoUnit.DAYS.between(today, date);
            String when = days == 0 ? "today" : days == 1 ? "tomorrow" : "on " + date.getDayOfWeek().getDisplayName(java.time.format.TextStyle.FULL, java.util.Locale.ENGLISH);
            return new Item("holiday-" + date, "reminder", trim(rs.getString(2)) + " — holiday " + when, date.toString(), "/holidays", "success", null, date.toString());
        }, today, today.plusDays(3));
    }

    private List<Item> interviewsToday(Who who) {
        if (!who.admin && !who.hr) return List.of();
        LocalDate today = today();
        int n = count("SELECT COUNT(*) FROM rec_interview WHERE scheduled_at >= ? AND scheduled_at < ? AND result = 'PENDING'", today, today.plusDays(1));
        return n == 0 ? List.of() : List.of(new Item("interviews-" + today + "-" + n, "reminder", plural(n, "interview") + " scheduled today",
                "Candidates are waiting — check the times and links.", "/ai-recruitment", "info", n, today.toString()));
    }

    /* ---------------- Messages ---------------- */

    private List<Item> myDecisions(Who who) {
        if (who.admin) return List.of();
        LocalDate since = today().minusDays(21);
        List<Item> items = new ArrayList<>(jdbc.query("""
                SELECT id, COALESCE(leave_type, 'Leave'), DATE_FORMAT(date, '%Y-%m-%d'), status, COALESCE(reject_reason, '') FROM apply_leave
                WHERE TRIM(employee_id) = TRIM(?) AND date >= ? AND LOWER(COALESCE(status, '')) NOT LIKE '%pending%' ORDER BY date DESC LIMIT 5
                """, (rs, i) -> decision("leave-" + rs.getLong(1) + "-" + rs.getString(4), trim(rs.getString(2)) + " on " + rs.getString(3),
                rs.getString(4), rs.getString(5), "/leave-summary", rs.getString(3)), who.id, since));
        items.addAll(jdbc.query("""
                SELECT id, LEFT(wfh_start_date, 10), status, COALESCE(reject_reason, '') FROM wfh
                WHERE TRIM(employee_id) = TRIM(?) AND wfh_start_date >= ? AND LOWER(COALESCE(status, '')) NOT LIKE '%pending%' ORDER BY wfh_start_date DESC LIMIT 5
                """, (rs, i) -> decision("wfh-" + rs.getLong(1) + "-" + rs.getString(3), "WFH on " + rs.getString(2),
                rs.getString(3), rs.getString(4), "/wfh-summary", rs.getString(2)), who.id, since.toString()));
        items.addAll(jdbc.query("""
                SELECT id, DATE_FORMAT(date, '%Y-%m-%d'), COALESCE(reject_reason, '') FROM daily_status_report
                WHERE TRIM(employee_id) = TRIM(?) AND date >= ? AND LOWER(COALESCE(status, '')) LIKE 'rejected%' ORDER BY date DESC LIMIT 5
                """, (rs, i) -> new Item("dsr-rejected-" + rs.getLong(1), "message", "DSR for " + rs.getString(2) + " was rejected",
                blankOr(rs.getString(3), "Open it to see what to change."), "/reports", "danger", null, rs.getString(2)), who.id, since));
        items.addAll(jdbc.query("""
                SELECT id, status, COALESCE(review_comment, ''), DATE_FORMAT(reviewed_at, '%Y-%m-%d') FROM employee_profile_change_requests
                WHERE employee_id = ? AND status <> 'PENDING' AND reviewed_at >= ? ORDER BY reviewed_at DESC LIMIT 3
                """, (rs, i) -> decision("profile-" + rs.getLong(1) + "-" + rs.getString(2), "Your profile change", rs.getString(2), rs.getString(3), "/profile", rs.getString(4)), who.id, since));
        return items;
    }

    private Item decision(String id, String what, String status, String reason, String path, String at) {
        String s = trim(status).toLowerCase(java.util.Locale.ROOT);
        boolean rejected = s.contains("reject");
        String verdict = rejected ? "rejected" : s.contains("approv") ? "approved" : trim(status);
        return new Item(id, "message", what + " was " + verdict, rejected ? blankOr(reason, "Rejected by your manager.") : "Status: " + trim(status),
                path, rejected ? "danger" : "success", null, at);
    }

    private List<Item> myTickets(Who who) {
        List<Item> items = new ArrayList<>(jdbc.query("""
                SELECT id, COALESCE(ticket_number, id), COALESCE(ticket_type, 'Ticket'), COALESCE(ticket_status, 'Open'), DATE_FORMAT(updated_at, '%Y-%m-%d')
                FROM helpdesk WHERE TRIM(ticket_created_employee_id) = TRIM(?) AND updated_at >= ? AND updated_at > created_at
                ORDER BY updated_at DESC LIMIT 5
                """, (rs, i) -> new Item("ticket-" + rs.getLong(1) + "-" + rs.getString(4), "message",
                "Ticket " + rs.getString(2) + " is " + rs.getString(4), trim(rs.getString(3)), "/ticket-summary",
                rs.getString(4).equalsIgnoreCase("Closed") ? "success" : "info", null, rs.getString(5)), who.id, today().minusDays(14)));
        if (!who.admin) items.addAll(jdbc.query("""
                SELECT id, COALESCE(ticket_number, id), COALESCE(ticket_type, 'Ticket'), COALESCE(ticket_created_employee_name, ''), DATE_FORMAT(updated_at, '%Y-%m-%d')
                FROM helpdesk WHERE TRIM(ticket_assign_to_id) = TRIM(?) AND (ticket_status IS NULL OR ticket_status NOT IN ('Closed', 'Completed'))
                ORDER BY updated_at DESC LIMIT 5
                """, (rs, i) -> new Item("ticket-assigned-" + rs.getLong(1), "reminder", "Ticket " + rs.getString(2) + " is assigned to you",
                trim(rs.getString(3)) + (trim(rs.getString(4)).isEmpty() ? "" : " · from " + trim(rs.getString(4))), "/tickets", "warn", null, rs.getString(5)), who.id));
        return items;
    }

    private List<Item> announcement() {
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT important_deadlines, upcoming_events, training_announcements, policies_changes, organization_achievements, new_openings, new_joiners_information
                FROM announcements ORDER BY id DESC LIMIT 1
                """);
        if (rows.isEmpty()) return List.of();
        String[] labels = {"Deadline", "Upcoming event", "Training", "Policy change", "Achievement", "New opening", "New joiner"};
        List<Item> items = new ArrayList<>();
        int i = 0;
        for (Object value : rows.get(0).values()) {
            String text = trim(value == null ? "" : value.toString()).replaceAll("<[^>]+>", " ").replaceAll("\\s+", " ").trim();
            if (!text.isEmpty() && !text.equals("-") && !text.equalsIgnoreCase("nil") && !text.equalsIgnoreCase("na")) {
                items.add(new Item("announcement-" + i + "-" + Integer.toHexString(text.hashCode()), "message", labels[i],
                        text.length() > 140 ? text.substring(0, 137) + "…" : text, "/announcements", "info", null, null));
            }
            i++;
        }
        return items;
    }

    @SuppressWarnings("unchecked")
    private List<Item> birthdays(Authentication auth) {
        Map<String, Object> celebrations = attendance.celebrations(auth, "", "");
        List<Item> items = new ArrayList<>();
        String today = today().toString();
        for (Map<String, Object> b : (List<Map<String, Object>>) celebrations.getOrDefault("birthdays", List.of())) {
            if (Integer.valueOf(0).equals(b.get("daysUntil"))) items.add(new Item("birthday-" + b.get("employeeId") + "-" + today, "message",
                    "🎂 Today is " + b.get("name") + "'s birthday", "Send your wishes!", "/dashboard", "success", null, today));
        }
        for (Map<String, Object> a : (List<Map<String, Object>>) celebrations.getOrDefault("anniversaries", List.of())) {
            if (Integer.valueOf(0).equals(a.get("daysUntil"))) items.add(new Item("anniversary-" + a.get("employeeId") + "-" + today, "message",
                    "🎉 Work anniversary: " + a.get("name"), a.get("years") == null ? "Congratulate them!" : a.get("years") + " years at the company", "/dashboard", "success", null, today));
        }
        return items;
    }

    /* ---------------- helpers ---------------- */

    private record Who(String id, String name, boolean admin, boolean hr, boolean manager, List<String> roles) {
        boolean has(String role) { return roles.contains(role); }
    }

    private Who who(Authentication auth) {
        List<String> roles = auth.getAuthorities().stream().map(a -> a.getAuthority()).toList();
        String name = CurrentUser.name(auth);
        if (name == null) name = jdbc.query("SELECT name FROM portal_users WHERE employee_id = ?", rs -> rs.next() ? rs.getString(1) : null, auth.getName());
        return new Who(auth.getName(), name == null ? auth.getName() : name.trim(), roles.contains("ROLE_ADMIN"), roles.contains("ROLE_HR"),
                roles.contains("ROLE_MANAGER") || roles.contains("ROLE_TEAM_MANAGER"), roles);
    }

    private int count(String sql, Object... args) {
        Integer value = jdbc.queryForObject(sql, Integer.class, args);
        return value == null ? 0 : value;
    }

    private static String pending(String column) { return String.format(PENDING_LIKE, column); }
    private static LocalDate today() { return LocalDate.now(IST); }
    private static String trim(String value) { return value == null ? "" : value.trim(); }
    private static String blankOr(String value, String fallback) { return trim(value).isEmpty() ? fallback : trim(value); }
    private static String plural(int n, String word) { return plural(n, word, word + "s"); }
    private static String plural(int n, String one, String many) { return n + " " + (n == 1 ? one : many); }
}
