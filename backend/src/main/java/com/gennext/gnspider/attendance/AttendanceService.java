package com.gennext.gnspider.attendance;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/** Punch in / out, correction requests, live tracker, monthly summary and admin overrides on the existing attendance table. */
@Service
public class AttendanceService {
    static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final Logger log = LoggerFactory.getLogger(AttendanceService.class);
    private static final DateTimeFormatter HMS = DateTimeFormatter.ofPattern("HH:mm:ss");
    private static final DateTimeFormatter STAMP = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
    /** Anyone still punched in this many hours after punch-in is punched out automatically (0 turns it off). */
    private final double autoPunchOutHours;
    private static final String PENDING = "Request Pending";
    private static final String SELECT = """
            SELECT a.id, a.employee_id AS employeeId, a.employee_name AS employeeName,
                   DATE_FORMAT(a.attendance_date, '%Y-%m-%d') AS date, a.login_time AS loginTime, a.logout_time AS logoutTime,
                   TIME_FORMAT(a.work_hours, '%H:%i:%s') AS workHours, a.support_type AS mode, a.work_location AS location,
                   a.check_in_gps AS checkInGps, a.check_out_location AS checkOutLocation, a.check_out_gps AS checkOutGps,
                   a.check_in_address AS checkInAddress, a.check_out_address AS checkOutAddress,
                   a.remarks AS note, a.edit_status AS status, a.edit_count AS editCount,
                   a.correction_request AS request, a.change_log AS changeLog
            FROM attendance a
            """;

    private final JdbcTemplate jdbc;
    private final ObjectMapper json;
    private final double fullDayHours;
    private final double halfDayHours;
    private final LocalTime lateAfter;

    public AttendanceService(JdbcTemplate jdbc, ObjectMapper json,
            @Value("${attendance.full-day-hours:8}") double fullDayHours,
            @Value("${attendance.half-day-hours:4}") double halfDayHours,
            @Value("${attendance.late-after:09:45}") String lateAfter,
            @Value("${attendance.auto-punch-out-hours:9}") double autoPunchOutHours) {
        this.autoPunchOutHours = autoPunchOutHours;
        this.jdbc = jdbc;
        this.json = json;
        this.fullDayHours = fullDayHours;
        this.halfDayHours = halfDayHours;
        this.lateAfter = LocalTime.parse(lateAfter.length() == 5 ? lateAfter + ":00" : lateAfter);
    }

    /* ======================= Settings ======================= */

    public Map<String, Object> settings() {
        Map<String, Object> settings = new LinkedHashMap<>();
        settings.put("fullDayHours", fullDayHours);
        settings.put("halfDayHours", halfDayHours);
        settings.put("lateAfter", lateAfter.toString().substring(0, 5));
        settings.put("autoPunchOutHours", autoPunchOutHours);
        settings.put("timezone", "IST (Asia/Kolkata)");
        settings.put("today", today().toString());
        settings.put("serverTime", LocalDateTime.now(IST).withNano(0).toString());
        return settings;
    }

    /* ======================= My attendance ======================= */

    public Map<String, Object> myAttendance(Authentication auth, String month) {
        String employeeId = auth.getName();
        LocalDate today = today();
        YearMonth selected = month == null || month.isBlank() ? YearMonth.from(today) : parseMonth(month);
        List<Map<String, Object>> log = enrichAll(jdbc.queryForList(SELECT
                + " WHERE a.employee_id = ? AND a.attendance_date BETWEEN ? AND ? ORDER BY a.attendance_date DESC, a.id DESC",
                employeeId, selected.atDay(1).toString(), selected.atEndOfMonth().toString()));
        Map<String, Object> todayRow = latestRow(employeeId, today);
        List<Map<String, Object>> missed = enrichAll(jdbc.queryForList(SELECT + """
                 WHERE a.employee_id = ? AND a.attendance_date < ? AND a.attendance_date >= ?
                   AND a.login_time IS NOT NULL AND a.login_time <> '' AND (a.logout_time IS NULL OR a.logout_time = '')
                   AND (a.edit_status IS NULL OR a.edit_status <> 'Request Pending')
                 ORDER BY a.attendance_date DESC, a.id DESC LIMIT 1
                """, employeeId, today.toString(), today.minusDays(7).toString()));

        Map<String, Object> defaults = new LinkedHashMap<>();
        defaults.put("location", jdbc.query("SELECT work_location FROM attendance WHERE employee_id = ? AND work_location IS NOT NULL AND work_location <> '' AND support_type <> 'WFH' ORDER BY id DESC LIMIT 1",
                rs -> rs.next() ? rs.getString(1) : "", employeeId));
        defaults.put("mode", jdbc.query("SELECT support_type FROM attendance WHERE employee_id = ? AND support_type IS NOT NULL ORDER BY id DESC LIMIT 1",
                rs -> rs.next() ? rs.getString(1) : "Office", employeeId));
        // Suggested cities come from employee profiles (base_location), not from typed punches,
        // so one misspelt punch (e.g. "Bengalure") never becomes an option for everyone.
        defaults.put("locations", jdbc.queryForList("""
                SELECT MIN(TRIM(base_location)) FROM employee_details
                WHERE base_location IS NOT NULL AND TRIM(base_location) NOT IN ('', 'undefined', 'null')
                GROUP BY LOWER(TRIM(base_location)) ORDER BY COUNT(*) DESC LIMIT 12
                """, String.class));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("profile", profile(employeeId));
        result.put("month", selected.toString());
        result.put("today", todayRow);
        result.put("log", log);
        result.put("missedPunchOut", missed.isEmpty() ? null : missed.get(0));
        result.put("latePattern", latePattern(log));
        result.put("defaults", defaults);
        result.put("settings", settings());
        result.put("counters", counters(employeeId));
        result.put("birthdays", birthdays(today));
        return result;
    }

    /** The four counters on top of My Attendance: open tasks, open help-desk tickets, pending leaves, personal-info status. */
    private Map<String, Object> counters(String employeeId) {
        String name = currentName(employeeId);
        Map<String, Object> counters = new LinkedHashMap<>();
        counters.put("openTasks", count("""
                SELECT COUNT(*) FROM project_activities
                WHERE LOWER(TRIM(team_member)) = LOWER(TRIM(?)) AND activity_status IN ('Open', 'In-Progress')
                """, name));
        counters.put("openTickets", count("""
                SELECT COUNT(*) FROM helpdesk
                WHERE TRIM(ticket_created_employee_id) = TRIM(?) AND (ticket_status IS NULL OR ticket_status NOT IN ('Closed', 'Completed'))
                """, employeeId));
        counters.put("pendingLeaves", count("SELECT COUNT(*) FROM apply_leave WHERE TRIM(employee_id) = TRIM(?) AND status = 'Request Pending'", employeeId));
        String profile;
        try {
            profile = jdbc.query("SELECT status FROM employee_profile_change_requests WHERE employee_id = ? ORDER BY id DESC LIMIT 1",
                    rs -> rs.next() ? text(rs.getString(1)) : "", employeeId);
        } catch (RuntimeException exception) {
            profile = "";
        }
        counters.put("profileStatus", "PENDING".equalsIgnoreCase(profile) ? "Under review" : "Locked");
        return counters;
    }

    private int count(String sql, Object... args) {
        try {
            Integer value = jdbc.queryForObject(sql, Integer.class, args);
            return value == null ? 0 : value;
        } catch (RuntimeException exception) {
            return 0;
        }
    }

    /** Dashboard celebrations: birthdays, work anniversaries (from date_of_joining) and the company anniversary. */
    public Map<String, Object> celebrations(Authentication auth, String companyName, String foundedDate) {
        LocalDate today = today();
        String me = key(auth.getName());
        List<Map<String, Object>> birthdays = birthdays(today);
        List<Map<String, Object>> anniversaries = anniversaries(today);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("today", today.toString());
        result.put("name", currentName(auth.getName()));
        result.put("birthdays", birthdays);
        result.put("anniversaries", anniversaries);
        result.put("myBirthday", birthdays.stream().anyMatch(b -> me.equals(key(b.get("employeeId"))) && Integer.valueOf(0).equals(b.get("daysUntil"))));
        result.put("myAnniversary", anniversaries.stream().filter(a -> me.equals(key(a.get("employeeId"))) && Integer.valueOf(0).equals(a.get("daysUntil"))).findFirst().orElse(null));
        List<Map<String, Object>> joiners = newJoiners(today);
        result.put("newJoiners", joiners);
        result.put("myJoining", joiners.stream().filter(j -> me.equals(key(j.get("employeeId")))).findFirst().orElse(null));
        if (foundedDate != null && !foundedDate.isBlank()) {
            try {
                // Accepts YYYY-MM-DD (shows the year count) or MM-DD (anniversary day only).
                String value = foundedDate.trim();
                boolean hasYear = value.length() > 5;
                LocalDate founded = hasYear ? LocalDate.parse(value) : java.time.MonthDay.parse("--" + value).atYear(2000);
                LocalDate next = nextOccurrence(founded, today);
                Map<String, Object> company = new LinkedHashMap<>();
                company.put("name", companyName);
                if (hasYear) company.put("foundedDate", founded.toString());
                company.put("date", next.toString());
                company.put("daysUntil", (int) java.time.temporal.ChronoUnit.DAYS.between(today, next));
                if (hasYear) company.put("years", next.getYear() - founded.getYear());
                result.put("company", company);
            } catch (RuntimeException exception) {
                log.warn("company.founded-date '{}' is not a valid YYYY-MM-DD or MM-DD date", foundedDate);
            }
        }
        return result;
    }

    /** People who joined in the last 7 days (joining date from employee_details, else the portal account creation). Newest first. */
    private List<Map<String, Object>> newJoiners(LocalDate today) {
        Map<String, Map<String, Object>> staff = staff(null);
        Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
        String from = today.minusDays(7).toString();
        try {
            jdbc.query("""
                    SELECT TRIM(employee_id), first_name, last_name, CAST(date_of_joining AS CHAR), work_location, job_title, department FROM employee_details
                    WHERE employee_id IS NOT NULL AND date_of_joining BETWEEN ? AND ? ORDER BY id DESC
                    """, rs -> {
                String id = key(rs.getString(1));
                if (byId.containsKey(id)) return;
                LocalDate joined;
                try { joined = LocalDate.parse(text(rs.getString(4)).substring(0, 10)); } catch (RuntimeException exception) { return; }
                Map<String, Object> person = staff.get(id);
                String last = text(rs.getString(3));
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("employeeId", rs.getString(1));
                item.put("name", person != null ? text(person.get("name")) : (text(rs.getString(2)) + (last.isBlank() || last.equals("undefined") ? "" : " " + last)).trim());
                item.put("designation", person != null && !text(person.get("designation")).isBlank() ? text(person.get("designation")) : text(rs.getString(6)));
                item.put("department", text(rs.getString(7)));
                item.put("location", text(rs.getString(5)));
                item.put("date", joined.toString());
                item.put("daysAgo", (int) java.time.temporal.ChronoUnit.DAYS.between(joined, today));
                byId.put(id, item);
            }, from, today.toString());
        } catch (RuntimeException exception) {
            log.warn("New joiners unavailable: {}", exception.getMessage());
        }
        List<Map<String, Object>> list = new ArrayList<>(byId.values());
        list.sort(Comparator.comparing(p -> (Integer) p.get("daysAgo")));
        return list;
    }

    private static LocalDate nextOccurrence(LocalDate original, LocalDate today) {
        LocalDate next = original.withYear(today.getYear()); // Feb 29 falls back to Feb 28
        return next.isBefore(today) ? original.withYear(today.getYear() + 1) : next;
    }

    /** Every active employee's next work anniversary (completed years ≥ 1), soonest first. */
    private List<Map<String, Object>> anniversaries(LocalDate today) {
        Map<String, Map<String, Object>> staff = staff(null);
        Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
        try {
            jdbc.query("""
                    SELECT TRIM(employee_id), first_name, last_name, CAST(date_of_joining AS CHAR), work_location, job_title FROM employee_details
                    WHERE employee_id IS NOT NULL AND date_of_joining IS NOT NULL ORDER BY id DESC
                    """, rs -> {
                String id = key(rs.getString(1));
                if (byId.containsKey(id) || (!staff.isEmpty() && !staff.containsKey(id))) return;
                LocalDate joined;
                try { joined = LocalDate.parse(text(rs.getString(4)).substring(0, 10)); } catch (RuntimeException exception) { return; }
                if (joined.getYear() < 1990 || joined.isAfter(today)) return;
                LocalDate next = nextOccurrence(joined, today);
                int years = next.getYear() - joined.getYear();
                if (years < 1) return;
                Map<String, Object> person = staff.get(id);
                String last = text(rs.getString(3));
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("employeeId", rs.getString(1));
                item.put("name", person != null ? text(person.get("name")) : (text(rs.getString(2)) + (last.isBlank() || last.equals("undefined") ? "" : " " + last)).trim());
                item.put("designation", person != null && !text(person.get("designation")).isBlank() ? text(person.get("designation")) : text(rs.getString(6)));
                item.put("location", text(rs.getString(5)));
                item.put("joined", joined.toString());
                item.put("date", next.toString());
                item.put("years", years);
                item.put("daysUntil", (int) java.time.temporal.ChronoUnit.DAYS.between(today, next));
                byId.put(id, item);
            });
        } catch (RuntimeException exception) {
            log.warn("Work anniversaries unavailable: {}", exception.getMessage());
        }
        List<Map<String, Object>> list = new ArrayList<>(byId.values());
        list.sort(Comparator.comparing(p -> (Integer) p.get("daysUntil")));
        return list;
    }

    /** Every active employee's next birthday (from employee_details.dob), soonest first. */
    private List<Map<String, Object>> birthdays(LocalDate today) {
        Map<String, Map<String, Object>> staff = staff(null);
        Map<String, Map<String, Object>> byId = new LinkedHashMap<>();
        try {
            jdbc.query("""
                    SELECT TRIM(employee_id), first_name, last_name, dob, work_location, job_title FROM employee_details
                    WHERE employee_id IS NOT NULL AND dob IS NOT NULL AND dob <> '' ORDER BY id DESC
                    """, rs -> {
                String id = key(rs.getString(1));
                if (byId.containsKey(id) || (!staff.isEmpty() && !staff.containsKey(id))) return;
                LocalDate dob;
                try { dob = LocalDate.parse(text(rs.getString(4)).substring(0, 10)); } catch (RuntimeException exception) { return; }
                LocalDate next;
                try { next = dob.withYear(today.getYear()); } catch (RuntimeException exception) { next = LocalDate.of(today.getYear(), 3, 1); }
                if (next.isBefore(today)) next = dob.withYear(today.getYear() + 1);
                Map<String, Object> person = staff.get(id);
                String last = text(rs.getString(3));
                String name = person != null ? text(person.get("name")) : (text(rs.getString(2)) + (last.isBlank() || last.equals("undefined") ? "" : " " + last)).trim();
                String designation = person != null && !text(person.get("designation")).isBlank() ? text(person.get("designation")) : text(rs.getString(6));
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("employeeId", rs.getString(1));
                item.put("name", name);
                item.put("designation", designation);
                item.put("location", text(rs.getString(5)));
                item.put("date", next.toString());
                item.put("daysUntil", (int) java.time.temporal.ChronoUnit.DAYS.between(today, next));
                byId.put(id, item);
            });
        } catch (RuntimeException exception) {
            log.warn("Birthdays unavailable: {}", exception.getMessage());
        }
        List<Map<String, Object>> list = new ArrayList<>(byId.values());
        list.sort(Comparator.comparing(p -> (Integer) p.get("daysUntil")));
        return list;
    }

    @Transactional
    public synchronized Map<String, Object> punchIn(Authentication auth, Map<String, Object> body, String address) {
        String employeeId = auth.getName();
        LocalDate today = today();
        Map<String, Object> existing = latestRow(employeeId, today);
        if (existing != null) {
            Object in = existing.get("loginTime");
            throw new ResponseStatusException(HttpStatus.CONFLICT, in == null || in.toString().isBlank()
                    ? "There is already an attendance record for today. Raise a correction request instead."
                    : "You already punched in today at " + prettyTime(in.toString()) + ". Only one punch-in is allowed per day.");
        }
        String mode = normalizeMode(text(body.get("mode")));
        String location = text(body.get("location"));
        // The device's current address is captured by default; it stands in when no location was typed.
        if (location.isBlank() && address != null && !address.isBlank()) location = address;
        if (location.isBlank()) location = "WFH".equals(mode) ? "Home" : "";
        if (location.isBlank()) throw bad("Your location could not be detected. Allow location access or enter your work location.");
        String now = LocalTime.now(IST).format(HMS);
        jdbc.update("""
                INSERT INTO attendance (employee_name, employee_id, attendance_date, login_time, support_type, work_location, check_in_gps, check_in_address, login_status, remarks, change_log)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Login', ?, ?)
                """, currentName(employeeId), employeeId, today.toString(), now, mode, limit(location, 255), gps(body.get("gps")), address, latin(limit(text(body.get("note")), 500)),
                logLine(auth, "Punched in at " + prettyTime(now) + " · " + mode + " @ " + location));
        return latestRow(employeeId, today);
    }

    @Transactional
    public synchronized Map<String, Object> punchOut(Authentication auth, Map<String, Object> body, String address) {
        String employeeId = auth.getName();
        LocalDate today = today();
        Map<String, Object> row = latestRow(employeeId, today);
        if (row == null || text(row.get("loginTime")).isBlank()) throw bad("Please punch in first. You cannot punch out before punching in.");
        if (!text(row.get("logoutTime")).isBlank()) throw new ResponseStatusException(HttpStatus.CONFLICT, "You already punched out today at " + prettyTime(text(row.get("logoutTime"))) + ".");
        LocalTime in = parseTime(text(row.get("loginTime")));
        LocalTime out = LocalTime.now(IST).withNano(0);
        if (in == null || !out.isAfter(in)) throw bad("Punch-out time must be after your punch-in time.");
        String location = text(body.get("location"));
        if (location.isBlank() && address != null && !address.isBlank()) location = address;
        if (location.isBlank()) location = text(row.get("location"));
        if (location.isBlank()) throw bad("Your location could not be detected. Allow location access or enter your punch-out location.");
        int minutes = minutesBetween(in, out);
        String handover = text(body.get("note"));
        String note = text(row.get("note"));
        if (!handover.isBlank()) note = note.isBlank() ? "Handover: " + handover : note + " | Handover: " + handover;
        jdbc.update("""
                UPDATE attendance SET logout_time = ?, logout_status = 'Logout', work_hours = ?, edit_status = ?, remarks = ?,
                       check_out_location = ?, check_out_gps = ?, check_out_address = ?, change_log = ?
                WHERE id = ?
                """, out.format(HMS), hms(minutes), classify(minutes), latin(limit(note, 500)), limit(location, 255), gps(body.get("gps")), address,
                appendLog(row, auth, "Punched out at " + prettyTime(out.format(HMS)) + " @ " + location + " · " + minutes + " mins · " + classify(minutes)), row.get("id"));
        return latestRow(employeeId, today);
    }

    /**
     * Punches out everyone still punched in {@code autoPunchOutHours} after their punch-in. The punch-out time is
     * punch-in + that many hours, at the punch-in location. Only today's and yesterday's rows are closed, so old
     * imported rows without a punch-out stay as they were.
     */
    @Transactional
    public synchronized int autoPunchOut() {
        if (autoPunchOutHours <= 0) return 0;
        int limitMinutes = (int) Math.round(autoPunchOutHours * 60);
        LocalDateTime now = LocalDateTime.now(IST).withNano(0);
        List<Map<String, Object>> open = jdbc.queryForList("""
                SELECT id, employee_id AS employeeId, DATE_FORMAT(attendance_date, '%Y-%m-%d') AS date, login_time AS loginTime,
                       work_location AS location, change_log AS changeLog
                FROM attendance
                WHERE attendance_date >= ? AND login_time IS NOT NULL AND TRIM(login_time) <> ''
                  AND (logout_time IS NULL OR TRIM(logout_time) = '')
                """, now.toLocalDate().minusDays(1).toString());
        int closed = 0;
        for (Map<String, Object> row : open) {
            LocalTime in = parseTime(text(row.get("loginTime")));
            if (in == null) continue;
            LocalDateTime out = LocalDate.parse(text(row.get("date"))).atTime(in).plusMinutes(limitMinutes);
            if (now.isBefore(out)) continue;
            String change = stamp() + " IST · System · Automatically punched out at " + prettyTime(out.toLocalTime().format(HMS))
                    + ", " + hms(limitMinutes).substring(0, 5) + " hours after punch-in";
            String previous = text(row.get("changeLog"));
            closed += jdbc.update("""
                    UPDATE attendance SET logout_time = ?, logout_status = 'Auto Logout', work_hours = ?, edit_status = ?,
                           check_out_location = ?, change_log = ?
                    WHERE id = ? AND (logout_time IS NULL OR TRIM(logout_time) = '')
                    """, out.toLocalTime().format(HMS), hms(limitMinutes), classify(limitMinutes),
                    limit(text(row.get("location")), 255), previous.isBlank() ? change : previous + "\n" + change, row.get("id"));
        }
        if (closed > 0) log.info("Automatically punched out {} attendance record(s) after {} hours.", closed, autoPunchOutHours);
        return closed;
    }

    /* ======================= Correction requests ======================= */

    public List<Map<String, Object>> requests(Authentication auth) {
        Set<String> visible = visibleIds(auth);
        Filter filter = inFilter(visible);
        List<Map<String, Object>> rows = enrichAll(jdbc.queryForList(SELECT
                + " WHERE (a.correction_request IS NOT NULL OR a.edit_status = 'Request Pending')" + filter.and()
                + " ORDER BY CASE WHEN a.edit_status = 'Request Pending' THEN 0 ELSE 1 END, a.attendance_date DESC, a.id DESC", filter.args()));
        // Every attendance request goes to HR; admins can decide everything too.
        boolean approver = isRequestApprover(auth);
        for (Map<String, Object> row : rows) {
            boolean own = auth.getName().equalsIgnoreCase(text(row.get("employeeId")));
            row.put("canDecide", approver && PENDING.equals(row.get("status")) && (!own || isAdmin(auth)));
            row.put("approver", "HR");
        }
        return rows;
    }

    @Transactional
    public Map<String, Object> createRequest(Authentication auth, Map<String, Object> body) {
        String employeeId = auth.getName();
        LocalDate date = parseDate(text(body.get("date")));
        if (date.isAfter(today())) throw bad("You cannot request a correction for a future date.");
        LocalTime in = requiredTime(body.get("loginTime"), "Correct punch-in time");
        LocalTime out = requiredTime(body.get("logoutTime"), "Correct punch-out time");
        if (!out.isAfter(in)) throw bad("Punch-out time must be after punch-in time.");
        String reason = text(body.get("reason"));
        if (reason.isBlank()) throw bad("Please tell your approver why the punch needs correcting.");
        String mode = text(body.get("mode")).isBlank() ? null : normalizeMode(text(body.get("mode")));
        String location = text(body.get("location"));

        Map<String, Object> existing = latestRow(employeeId, date);
        if (existing != null && PENDING.equals(existing.get("status"))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "A correction for " + date + " is already waiting for approval.");
        }
        Map<String, Object> request = new LinkedHashMap<>();
        request.put("loginTime", in.format(HMS));
        request.put("logoutTime", out.format(HMS));
        request.put("reason", reason);
        if (mode != null) request.put("mode", mode);
        if (!location.isBlank()) request.put("location", location);
        request.put("previousStatus", existing == null ? null : existing.get("status"));
        request.put("previousLogin", existing == null ? null : existing.get("loginTime"));
        request.put("previousLogout", existing == null ? null : existing.get("logoutTime"));
        request.put("requestedAt", stamp());
        request.put("decision", "PENDING");

        String requestLine = "Correction requested: " + prettyTime(in.format(HMS)) + " → " + prettyTime(out.format(HMS)) + " · " + reason;
        if (existing != null) {
            jdbc.update("""
                    UPDATE attendance SET correction_request = ?, edit_status = 'Request Pending',
                           edit_count = CAST(COALESCE(NULLIF(edit_count, ''), '0') AS UNSIGNED) + 1, change_log = ?
                    WHERE id = ?
                    """, write(request), appendLog(existing, auth, requestLine), existing.get("id"));
        } else {
            jdbc.update("""
                    INSERT INTO attendance (employee_name, employee_id, attendance_date, support_type, work_location, edit_status, edit_count, correction_request, change_log)
                    VALUES (?, ?, ?, ?, ?, 'Request Pending', '1', ?, ?)
                    """, currentName(employeeId), employeeId, date.toString(), mode == null ? "Office" : mode,
                    location.isBlank() ? null : limit(location, 255), write(request), logLine(auth, requestLine));
        }
        return latestRow(employeeId, date);
    }

    @Transactional
    public Map<String, Object> decideRequest(Authentication auth, int id, Map<String, Object> body) {
        if (!isRequestApprover(auth)) throw forbidden("Attendance requests are approved by HR.");
        Map<String, Object> row = rowById(id);
        if (!PENDING.equals(row.get("status"))) throw new ResponseStatusException(HttpStatus.CONFLICT, "This request has already been decided.");
        String employeeId = text(row.get("employeeId"));
        requireVisible(auth, employeeId);
        if (employeeId.equalsIgnoreCase(auth.getName()) && !isAdmin(auth)) throw forbidden("You cannot approve your own attendance request.");
        String decision = text(body.get("decision")).toUpperCase(Locale.ROOT);
        if (!decision.equals("APPROVED") && !decision.equals("REJECTED")) throw bad("Decision must be APPROVED or REJECTED.");
        String remark = text(body.get("remark"));
        if (decision.equals("REJECTED") && remark.isBlank()) throw bad("Please add a remark explaining the rejection.");

        @SuppressWarnings("unchecked")
        Map<String, Object> request = (Map<String, Object>) row.getOrDefault("requestInfo", new LinkedHashMap<>());
        boolean legacy = request.isEmpty();
        String approver = currentName(auth.getName());
        String change;
        if (decision.equals("APPROVED")) {
            String inText = text(request.get("loginTime")).isBlank() ? text(row.get("loginTime")) : text(request.get("loginTime"));
            String outText = text(request.get("logoutTime")).isBlank() ? text(row.get("logoutTime")) : text(request.get("logoutTime"));
            LocalTime in = parseTime(inText);
            LocalTime out = parseTime(outText);
            Integer minutes = in != null && out != null ? minutesBetween(in, out) : null;
            String status = minutes == null ? "Absent" : classify(minutes);
            String mode = text(request.get("mode")).isBlank() ? text(row.get("mode")) : text(request.get("mode"));
            String location = text(request.get("location")).isBlank() ? text(row.get("location")) : text(request.get("location"));
            jdbc.update("""
                    UPDATE attendance SET login_time = ?, logout_time = ?, work_hours = ?, support_type = ?, work_location = ?,
                           login_status = ?, logout_status = ?, edit_status = ?
                    WHERE id = ?
                    """, in == null ? null : in.format(HMS), out == null ? null : out.format(HMS), minutes == null ? null : hms(minutes),
                    mode.isBlank() ? null : mode, location.isBlank() ? null : limit(location, 255),
                    in == null ? null : "Login", out == null ? null : "Logout", status, id);
            change = "Request approved by " + approver + " · in " + prettyTime(text(row.get("loginTime"))) + " → " + prettyTime(inText)
                    + ", out " + prettyTime(text(row.get("logoutTime"))) + " → " + prettyTime(outText) + " · " + status;
        } else {
            String status = legacy ? "Absent" : (String) request.get("previousStatus");
            jdbc.update("UPDATE attendance SET edit_status = ? WHERE id = ?", status, id);
            change = "Request rejected by " + approver + (remark.isBlank() ? "" : " · " + remark);
        }
        request.put("decision", decision);
        request.put("decisionRemark", remark);
        request.put("decidedBy", approver);
        request.put("decidedAt", stamp());
        if (legacy) request.put("legacy", true);
        jdbc.update("UPDATE attendance SET correction_request = ?, change_log = ? WHERE id = ?", write(request), appendLog(row, auth, change), id);
        log.info("Attendance request {} for {} on {} {} by {}", id, employeeId, row.get("date"), decision, auth.getName());
        return rowById(id);
    }

    /* ======================= Daily tracker ======================= */

    public Map<String, Object> tracker(Authentication auth, String dateText) {
        requireTeamViewer(auth);
        LocalDate today = today();
        LocalDate date = dateText == null || dateText.isBlank() ? today : parseDate(dateText);
        Set<String> visible = visibleIds(auth);
        Map<String, Map<String, Object>> staff = staff(visible);
        Filter filter = inFilter(visible);
        List<Object> args = new ArrayList<>(List.of(date.toString()));
        args.addAll(List.of(filter.args()));
        Map<String, Map<String, Object>> byEmployee = new HashMap<>();
        for (Map<String, Object> row : enrichAll(jdbc.queryForList(SELECT + " WHERE a.attendance_date = ?" + filter.and() + " ORDER BY a.id", args.toArray()))) {
            byEmployee.put(key(row.get("employeeId")), row);
        }
        List<Object> missArgs = new ArrayList<>(List.of(date.minusDays(30).toString(), date.toString()));
        missArgs.addAll(List.of(filter.args()));
        Map<String, Integer> missed = new HashMap<>();
        jdbc.query("""
                SELECT a.employee_id, COUNT(*) FROM attendance a
                WHERE a.attendance_date >= ? AND a.attendance_date < ? AND a.login_time IS NOT NULL AND a.login_time <> ''
                  AND (a.logout_time IS NULL OR a.logout_time = '')
                """ + filter.and() + " GROUP BY a.employee_id", rs -> {
            missed.put(key(rs.getString(1)), rs.getInt(2));
        }, missArgs.toArray());

        Set<String> ids = new HashSet<>(staff.keySet());
        ids.addAll(byEmployee.keySet());
        LocalTime nowTime = LocalTime.now(IST);
        List<Map<String, Object>> people = new ArrayList<>();
        for (String id : ids) {
            Map<String, Object> person = staff.get(id);
            Map<String, Object> row = byEmployee.get(id);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("employeeId", person != null ? person.get("employeeId") : row.get("employeeId"));
            item.put("employeeName", person != null ? person.get("name") : row.get("employeeName"));
            item.put("designation", person == null ? "" : person.get("designation"));
            String location = row == null ? "" : text(row.get("location"));
            if (location.isBlank()) location = person == null ? "" : text(person.get("location"));
            item.put("location", location);
            item.put("checkInGps", row == null ? null : row.get("checkInGps"));
            item.put("checkOutLocation", row == null ? null : row.get("checkOutLocation"));
            item.put("checkOutGps", row == null ? null : row.get("checkOutGps"));
            item.put("checkInAddress", row == null ? null : row.get("checkInAddress"));
            item.put("checkOutAddress", row == null ? null : row.get("checkOutAddress"));
            item.put("mode", row == null ? "" : row.get("mode"));
            item.put("loginTime", row == null ? null : row.get("loginTime"));
            item.put("logoutTime", row == null ? null : row.get("logoutTime"));
            item.put("late", row != null && Boolean.TRUE.equals(row.get("late")));
            item.put("missedPunchOuts30", missed.getOrDefault(id, 0));
            String status = "Not Logged In";
            Integer minutes = null;
            if (row != null && !text(row.get("loginTime")).isBlank()) {
                if (!text(row.get("logoutTime")).isBlank()) {
                    status = "Logged Out";
                    minutes = (Integer) row.get("minutes");
                } else if (date.equals(today)) {
                    status = "Working";
                    LocalTime in = parseTime(text(row.get("loginTime")));
                    minutes = in == null || nowTime.isBefore(in) ? null : minutesBetween(in, nowTime);
                } else {
                    status = "No Punch-out";
                }
            } else if (row != null && PENDING.equals(row.get("status"))) {
                status = "Request Pending";
            }
            item.put("status", status);
            item.put("minutes", minutes);
            people.add(item);
        }
        people.sort(Comparator.comparing((Map<String, Object> p) -> statusOrder(text(p.get("status")))).thenComparing(p -> text(p.get("employeeName")).toLowerCase(Locale.ROOT)));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("date", date.toString());
        result.put("isToday", date.equals(today));
        result.put("weekend", date.getDayOfWeek() == DayOfWeek.SATURDAY || date.getDayOfWeek() == DayOfWeek.SUNDAY);
        result.put("people", people);
        result.put("settings", settings());
        return result;
    }

    /* ======================= Monthly summary ======================= */

    public Map<String, Object> summary(Authentication auth, String month) {
        requireTeamViewer(auth);
        YearMonth selected = month == null || month.isBlank() ? YearMonth.from(today()) : parseMonth(month);
        Set<String> visible = visibleIds(auth);
        Filter filter = inFilter(visible);
        List<Object> args = new ArrayList<>(List.of(selected.atDay(1).toString(), selected.atEndOfMonth().toString()));
        args.addAll(List.of(filter.args()));
        List<Map<String, Object>> rows = enrichAll(jdbc.queryForList(SELECT + " WHERE a.attendance_date BETWEEN ? AND ?" + filter.and()
                + " ORDER BY a.attendance_date, a.id", args.toArray()));
        Map<String, Map<String, Object>> staff = staff(visible);
        Map<String, List<Map<String, Object>>> grouped = new LinkedHashMap<>();
        for (Map<String, Object> row : rows) grouped.computeIfAbsent(key(row.get("employeeId")), k -> new ArrayList<>()).add(row);
        for (String id : staff.keySet()) grouped.putIfAbsent(id, new ArrayList<>());
        Map<String, String> cities = baseCities();

        List<Map<String, Object>> people = new ArrayList<>();
        for (Map.Entry<String, List<Map<String, Object>>> entry : grouped.entrySet()) {
            List<Map<String, Object>> list = entry.getValue();
            Map<String, Object> person = staff.get(entry.getKey());
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("employeeId", person != null ? person.get("employeeId") : list.get(0).get("employeeId"));
            item.put("employeeName", person != null ? person.get("name") : list.get(0).get("employeeName"));
            item.put("designation", person == null ? "" : person.get("designation"));
            Set<String> days = new HashSet<>();
            Map<String, Integer> places = new HashMap<>();
            for (Map<String, Object> row : list) {
                String place = text(row.get("location"));
                if (!place.isBlank()) places.merge(place, 1, Integer::sum);
            }
            // Location is the employee's base city (Bangalore, Pune, Chennai…); punch places are kept for reference.
            String usual = places.entrySet().stream().max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse("");
            String city = cities.getOrDefault(entry.getKey(), "");
            item.put("location", city.isBlank() ? usual : city);
            item.put("locations", places.keySet().stream().sorted().toList());
            int present = 0, half = 0, absent = 0, office = 0, onsite = 0, wfh = 0, missedOut = 0, pending = 0, worked = 0, totalMinutes = 0;
            for (Map<String, Object> row : list) {
                days.add(text(row.get("date")));
                switch (text(row.get("dayStatus"))) {
                    case "Present" -> present++;
                    case "Half Day" -> half++;
                    case "Absent" -> absent++;
                    case "Missed Punch-out" -> missedOut++;
                    case PENDING -> pending++;
                    default -> { }
                }
                switch (text(row.get("mode"))) {
                    case "Office" -> office++;
                    case "Onsite" -> onsite++;
                    case "WFH" -> wfh++;
                    default -> { }
                }
                if (row.get("minutes") instanceof Integer minutes && !text(row.get("logoutTime")).isBlank()) {
                    worked++;
                    totalMinutes += minutes;
                }
            }
            Map<String, Object> late = latePattern(list);
            item.put("daysRecorded", days.size());
            item.put("present", present);
            item.put("halfDay", half);
            item.put("absent", absent);
            item.put("office", office);
            item.put("onsite", onsite);
            item.put("wfh", wfh);
            item.put("lateDays", late.get("count"));
            item.put("lateInsight", late.get("message"));
            item.put("missedPunchOut", missedOut);
            item.put("pending", pending);
            item.put("totalMinutes", totalMinutes);
            item.put("avgMinutes", worked == 0 ? 0 : Math.round((float) totalMinutes / worked));
            people.add(item);
        }
        people.sort(Comparator.comparing(p -> text(p.get("employeeName")).toLowerCase(Locale.ROOT)));
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("month", selected.toString());
        result.put("people", people);
        result.put("settings", settings());
        return result;
    }

    @SuppressWarnings("unchecked")
    public byte[] summaryWorkbook(Authentication auth, String month) {
        Map<String, Object> summary = summary(auth, month);
        List<String> header = List.of("Employee ID", "Employee", "Designation", "Location", "Days recorded", "Present", "Half day", "Absent",
                "Office", "Onsite", "WFH", "Late days", "Missed punch-out", "Pending requests", "Average hours", "Total hours", "Late pattern");
        List<List<Object>> data = new ArrayList<>();
        for (Map<String, Object> p : (List<Map<String, Object>>) summary.get("people")) {
            data.add(List.of(text(p.get("employeeId")), text(p.get("employeeName")), text(p.get("designation")), text(p.get("location")), p.get("daysRecorded"),
                    p.get("present"), p.get("halfDay"), p.get("absent"), p.get("office"), p.get("onsite"), p.get("wfh"), p.get("lateDays"),
                    p.get("missedPunchOut"), p.get("pending"), Math.round(((Number) p.get("avgMinutes")).doubleValue() / 6.0) / 10.0,
                    Math.round(((Number) p.get("totalMinutes")).doubleValue() / 6.0) / 10.0, text(p.get("lateInsight"))));
        }
        return AttendanceXlsx.build("Attendance " + summary.get("month"), header, data);
    }

    /* ======================= Master (admin) ======================= */

    public List<Map<String, Object>> records(Authentication auth, String from, String to, String employeeId) {
        requireAdmin(auth);
        List<Object> args = new ArrayList<>();
        String where = " WHERE 1 = 1";
        if (from != null && !from.isBlank()) { where += " AND a.attendance_date >= ?"; args.add(parseDate(from).toString()); }
        if (to != null && !to.isBlank()) { where += " AND a.attendance_date <= ?"; args.add(parseDate(to).toString()); }
        if (employeeId != null && !employeeId.isBlank()) { where += " AND TRIM(a.employee_id) = TRIM(?)"; args.add(employeeId); }
        return enrichAll(jdbc.queryForList(SELECT + where + " ORDER BY a.attendance_date DESC, a.id DESC", args.toArray()));
    }

    public List<Map<String, Object>> employees(Authentication auth) {
        requireTeamViewer(auth);
        List<Map<String, Object>> list = new ArrayList<>(staff(visibleIds(auth)).values());
        list.sort(Comparator.comparing(p -> text(p.get("name")).toLowerCase(Locale.ROOT)));
        return list;
    }

    @Transactional
    public Map<String, Object> saveRecord(Authentication auth, Integer id, Map<String, Object> body) {
        requireAdmin(auth);
        Map<String, Object> existing = id == null ? null : rowById(id);
        String employeeId = existing != null ? text(existing.get("employeeId")) : text(body.get("employeeId"));
        if (employeeId.isBlank()) throw bad("Please choose an employee.");
        LocalDate date = parseDate(text(body.get("date")));
        if (date.isAfter(today())) throw bad("Attendance cannot be recorded for a future date.");
        if (existing == null) existing = latestRow(employeeId, date);
        String mode = normalizeMode(text(body.get("mode")));
        LocalTime in = requiredTime(body.get("loginTime"), "Punch-in time");
        String outText = text(body.get("logoutTime"));
        LocalTime out = outText.isBlank() ? null : requiredTime(outText, "Punch-out time");
        if (out != null && !out.isAfter(in)) throw bad("Punch-out time must be after punch-in time.");
        String location = text(body.get("location"));
        if (location.isBlank()) throw bad("Please enter the work location.");
        String note = latin(limit(text(body.get("note")), 500));
        Integer minutes = out == null ? null : minutesBetween(in, out);
        String status = minutes == null ? null : classify(minutes);
        String name = text(body.get("employeeName"));
        if (name.isBlank()) name = existing != null ? text(existing.get("employeeName")) : currentName(employeeId);

        if (existing != null) {
            String change = "Edited by admin: date " + existing.get("date") + " → " + date + ", in " + prettyTime(text(existing.get("loginTime")))
                    + " → " + prettyTime(in.format(HMS)) + ", out " + prettyTime(text(existing.get("logoutTime"))) + " → "
                    + (out == null ? "— (active)" : prettyTime(out.format(HMS))) + ", " + text(existing.get("mode")) + " → " + mode;
            jdbc.update("""
                    UPDATE attendance SET attendance_date = ?, login_time = ?, logout_time = ?, work_hours = ?, support_type = ?, work_location = ?,
                           remarks = ?, login_status = 'Login', logout_status = ?, edit_status = ?,
                           edit_count = CAST(COALESCE(NULLIF(edit_count, ''), '0') AS UNSIGNED) + 1, change_log = ?
                    WHERE id = ?
                    """, date.toString(), in.format(HMS), out == null ? null : out.format(HMS), minutes == null ? null : hms(minutes), mode,
                    limit(location, 255), note, out == null ? null : "Logout", status, appendLog(existing, auth, change), existing.get("id"));
            log.info("Attendance {} for {} edited by admin {}: {}", existing.get("id"), employeeId, auth.getName(), change);
            return rowById(((Number) existing.get("id")).intValue());
        }
        String change = "Added by admin: in " + prettyTime(in.format(HMS)) + ", out " + (out == null ? "— (active)" : prettyTime(out.format(HMS))) + ", " + mode + " @ " + location;
        jdbc.update("""
                INSERT INTO attendance (employee_name, employee_id, attendance_date, login_time, logout_time, work_hours, support_type, work_location,
                                        remarks, login_status, logout_status, edit_status, edit_count, change_log)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Login', ?, ?, '1', ?)
                """, name, employeeId, date.toString(), in.format(HMS), out == null ? null : out.format(HMS), minutes == null ? null : hms(minutes),
                mode, limit(location, 255), note, out == null ? null : "Logout", status, logLine(auth, change));
        log.info("Attendance for {} on {} added by admin {}: {}", employeeId, date, auth.getName(), change);
        return latestRow(employeeId, date);
    }

    @Transactional
    public void deleteRecord(Authentication auth, int id) {
        requireAdmin(auth);
        Map<String, Object> row = rowById(id);
        jdbc.update("DELETE FROM attendance WHERE id = ?", id);
        log.warn("Attendance {} deleted by admin {}: employee {} date {} in {} out {} mode {}", id, auth.getName(), row.get("employeeId"),
                row.get("date"), row.get("loginTime"), row.get("logoutTime"), row.get("mode"));
    }

    /* ======================= Helpers ======================= */

    private Map<String, Object> latestRow(String employeeId, LocalDate date) {
        List<Map<String, Object>> rows = enrichAll(jdbc.queryForList(SELECT
                + " WHERE a.employee_id = ? AND a.attendance_date = ? ORDER BY a.id DESC LIMIT 1", employeeId, date.toString()));
        return rows.isEmpty() ? null : rows.get(0);
    }

    private Map<String, Object> rowById(int id) {
        List<Map<String, Object>> rows = enrichAll(jdbc.queryForList(SELECT + " WHERE a.id = ?", id));
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Attendance record not found.");
        return rows.get(0);
    }

    private List<Map<String, Object>> enrichAll(List<Map<String, Object>> rows) {
        LocalDate today = today();
        for (Map<String, Object> row : rows) enrich(row, today);
        return rows;
    }

    private void enrich(Map<String, Object> row, LocalDate today) {
        LocalTime in = parseTime(text(row.get("loginTime")));
        LocalTime out = parseTime(text(row.get("logoutTime")));
        Integer minutes = null;
        if (in != null && out != null) minutes = minutesBetween(in, out);
        else if (out == null && !text(row.get("workHours")).isBlank() && !text(row.get("logoutTime")).isBlank()) minutes = minutesOf(text(row.get("workHours")));
        row.put("minutes", minutes);
        row.put("late", in != null && in.isAfter(lateAfter));
        row.put("weekday", dayName(text(row.get("date"))));
        String status = text(row.get("status"));
        String dayStatus;
        if (PENDING.equals(status)) dayStatus = PENDING;
        else if (in != null && out == null) dayStatus = today.toString().equals(row.get("date")) ? "Working" : "Missed Punch-out";
        else if (!status.isBlank()) dayStatus = status;
        else if (minutes != null) dayStatus = classify(minutes);
        else dayStatus = "Absent";
        row.put("dayStatus", dayStatus);
        String request = text(row.get("request"));
        row.remove("request");
        if (!request.isBlank()) {
            try { row.put("requestInfo", json.readValue(request, new TypeReference<LinkedHashMap<String, Object>>() { })); }
            catch (Exception exception) { row.put("requestInfo", new LinkedHashMap<>()); }
        }
    }

    private Map<String, Object> latePattern(List<Map<String, Object>> rows) {
        Map<String, Integer> byDay = new LinkedHashMap<>();
        int count = 0;
        Set<String> seen = new HashSet<>();
        for (Map<String, Object> row : rows) {
            if (!Boolean.TRUE.equals(row.get("late")) || !seen.add(text(row.get("date")))) continue;
            count++;
            byDay.merge(text(row.get("weekday")), 1, Integer::sum);
        }
        String topDay = byDay.entrySet().stream().max(Map.Entry.comparingByValue()).filter(e -> e.getValue() >= 2).map(Map.Entry::getKey).orElse("");
        String message = count == 0 ? "On time every day this month" : "Late " + count + (count == 1 ? " time" : " times") + " this month"
                + (topDay.isBlank() ? "" : ", usually " + topDay + "s");
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("count", count);
        result.put("topWeekday", topDay);
        result.put("byWeekday", byDay);
        result.put("message", message);
        return result;
    }

    /** Employee ids the user may see; {@code null} means everyone (Admin / HR). */
    private Set<String> visibleIds(Authentication auth) {
        if (isAdmin(auth) || hasRole(auth, "ROLE_HR")) return null;
        Set<String> ids = new HashSet<>();
        ids.add(key(auth.getName()));
        String name = currentName(auth.getName());
        if (hasRole(auth, "ROLE_MANAGER") || hasRole(auth, "ROLE_TEAM_MANAGER")) {
            ids.addAll(jdbc.queryForList("SELECT TRIM(employee_id) FROM employee_details WHERE employee_id IS NOT NULL AND LOWER(TRIM(reporting_manager)) = LOWER(TRIM(?))", String.class, name)
                    .stream().map(this::key).toList());
        }
        if (hasRole(auth, "ROLE_PROJECT_MANAGER")) {
            ids.addAll(jdbc.queryForList("SELECT DISTINCT TRIM(employee_id) FROM projects WHERE employee_id IS NOT NULL AND FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(project_manager)), ', ', ',')) > 0", String.class, name)
                    .stream().map(this::key).toList());
        }
        return ids;
    }

    private void requireVisible(Authentication auth, String employeeId) {
        Set<String> visible = visibleIds(auth);
        if (visible != null && !visible.contains(key(employeeId))) throw forbidden("This employee is not in your team.");
    }

    private Filter inFilter(Set<String> visible) {
        if (visible == null) return new Filter("", new Object[0]);
        if (visible.isEmpty()) return new Filter(" AND 1 = 0", new Object[0]);
        return new Filter(" AND UPPER(TRIM(a.employee_id)) IN (" + String.join(",", Collections.nCopies(visible.size(), "?")) + ")", visible.toArray());
    }

    /** Active staff (portal accounts except the system admin logins), with designation and location. */
    private Map<String, Map<String, Object>> staff(Set<String> visible) {
        Map<String, String> titles = new HashMap<>();
        jdbc.query("SELECT TRIM(employee_id), job_title FROM employee_details WHERE employee_id IS NOT NULL AND job_title IS NOT NULL AND job_title <> '' ORDER BY id", rs -> {
            titles.put(key(rs.getString(1)), rs.getString(2));
        });
        Map<String, Map<String, Object>> staff = new LinkedHashMap<>();
        jdbc.query("SELECT TRIM(employee_id), name, designation, location FROM portal_users WHERE role <> 'ADMIN' ORDER BY name", rs -> {
            String id = key(rs.getString(1));
            if (visible != null && !visible.contains(id)) return;
            Map<String, Object> person = new LinkedHashMap<>();
            person.put("employeeId", rs.getString(1));
            person.put("name", text(rs.getString(2)));
            String designation = text(rs.getString(3));
            person.put("designation", designation.isBlank() ? titles.getOrDefault(id, "") : designation);
            person.put("location", text(rs.getString(4)));
            staff.put(id, person);
        });
        return staff;
    }

    /** Base city per employee from employee_details.base_location (e.g. Bangalore), upper-case id → city. */
    private Map<String, String> baseCities() {
        Map<String, String> cities = new HashMap<>();
        try {
            jdbc.query("""
                    SELECT TRIM(employee_id), base_location FROM employee_details
                    WHERE employee_id IS NOT NULL AND NULLIF(TRIM(base_location), '') IS NOT NULL ORDER BY id
                    """, rs -> {
                String city = text(rs.getString(2));
                if (!city.equalsIgnoreCase("undefined") && !city.equalsIgnoreCase("null")) {
                    // "bangalore" and "Bangalore " are one city in the filter.
                    cities.put(key(rs.getString(1)), city.substring(0, 1).toUpperCase(Locale.ROOT) + city.substring(1));
                }
            });
        } catch (RuntimeException exception) {
            log.warn("Base locations unavailable: {}", exception.getMessage());
        }
        return cities;
    }

    private Map<String, Object> profile(String employeeId) {
        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("employeeId", employeeId);
        profile.put("name", currentName(employeeId));
        String designation = jdbc.query("SELECT designation FROM portal_users WHERE employee_id = ?", rs -> rs.next() ? text(rs.getString(1)) : "", employeeId);
        if (designation.isBlank()) {
            designation = jdbc.query("SELECT job_title FROM employee_details WHERE TRIM(employee_id) = TRIM(?) AND job_title IS NOT NULL ORDER BY id DESC LIMIT 1",
                    rs -> rs.next() ? text(rs.getString(1)) : "", employeeId);
        }
        profile.put("designation", designation);
        return profile;
    }

    private String currentName(String employeeId) {
        return jdbc.query("SELECT name FROM portal_users WHERE employee_id = ?", rs -> rs.next() ? rs.getString(1) : employeeId, employeeId);
    }

    private String appendLog(Map<String, Object> row, Authentication auth, String change) {
        String previous = text(row.get("changeLog"));
        String combined = previous.isBlank() ? logLine(auth, change) : previous + "\n" + logLine(auth, change);
        String[] lines = combined.split("\n");
        return lines.length <= 40 ? combined : String.join("\n", java.util.Arrays.copyOfRange(lines, lines.length - 40, lines.length));
    }

    private String logLine(Authentication auth, String change) {
        return stamp() + " IST · " + currentName(auth.getName()) + " (" + auth.getName() + ") · " + change;
    }

    private String classify(int minutes) {
        if (minutes >= fullDayHours * 60) return "Present";
        if (minutes >= halfDayHours * 60) return "Half Day";
        return "Absent";
    }

    private int statusOrder(String status) {
        return switch (status) {
            case "Working" -> 0;
            case "Logged Out" -> 1;
            case "No Punch-out", "Request Pending" -> 2;
            default -> 3;
        };
    }

    static LocalTime parseTime(String value) {
        if (value == null || value.isBlank()) return null;
        String trimmed = value.trim();
        if (trimmed.length() > 8 && trimmed.contains("T")) trimmed = trimmed.substring(trimmed.indexOf('T') + 1);
        try {
            String[] parts = trimmed.split(":");
            int hour = Integer.parseInt(parts[0]);
            int minute = parts.length > 1 ? Integer.parseInt(parts[1]) : 0;
            int second = parts.length > 2 ? Integer.parseInt(parts[2].substring(0, Math.min(2, parts[2].length()))) : 0;
            return LocalTime.of(hour, minute, second);
        } catch (RuntimeException exception) {
            return null;
        }
    }

    private LocalTime requiredTime(Object value, String label) {
        LocalTime time = parseTime(text(value));
        if (time == null) throw bad(label + " is required (HH:MM).");
        return time.withNano(0);
    }

    private static int minutesBetween(LocalTime in, LocalTime out) {
        int diff = (out.toSecondOfDay() - in.toSecondOfDay()) / 60;
        if (diff >= 0) return diff;
        // Old rows sometimes stored the punch-out in 12-hour form ("03:40" meaning 3:40 PM).
        if (out.getHour() < 12 && diff + 12 * 60 > 0) return diff + 12 * 60;
        return diff + 24 * 60;
    }

    private static Integer minutesOf(String hms) {
        LocalTime time = parseTime(hms);
        return time == null ? null : time.toSecondOfDay() / 60;
    }

    private static String hms(int minutes) {
        return String.format("%02d:%02d:00", minutes / 60, minutes % 60);
    }

    private static String prettyTime(String value) {
        LocalTime time = parseTime(value);
        return time == null ? "—" : time.format(DateTimeFormatter.ofPattern("hh:mm a", Locale.ENGLISH));
    }

    private static String dayName(String date) {
        try { return LocalDate.parse(date).getDayOfWeek().getDisplayName(TextStyle.FULL, Locale.ENGLISH); }
        catch (RuntimeException exception) { return ""; }
    }

    /** Keeps a device position only when it is a real one, since the map links are built from it. */
    static String gps(Object value) {
        String[] parts = text(value).split(",");
        if (parts.length != 3) return null;
        try {
            double latitude = Double.parseDouble(parts[0]);
            double longitude = Double.parseDouble(parts[1]);
            double accuracy = Double.parseDouble(parts[2]);
            if (!(Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && accuracy >= 0 && accuracy < 1e8)) return null;
            return String.format(Locale.ROOT, "%.6f,%.6f,%d", latitude, longitude, Math.round(accuracy));
        } catch (NumberFormatException exception) {
            return null;
        }
    }

    private static String normalizeMode(String mode) {
        String m = mode.trim().toLowerCase(Locale.ROOT).replace("_", " ");
        if (m.isBlank()) throw bad("Please choose a work mode.");
        if (m.equals("office")) return "Office";
        if (m.equals("onsite") || m.equals("on site") || m.equals("client") || m.equals("client site")) return "Onsite";
        if (m.equals("wfh") || m.equals("home") || m.equals("work from home")) return "WFH";
        throw bad("Work mode must be Office, Onsite (client) or WFH.");
    }

    private static LocalDate parseDate(String date) {
        try { return LocalDate.parse(date.trim().substring(0, Math.min(10, date.trim().length()))); }
        catch (RuntimeException exception) { throw bad("Date must use YYYY-MM-DD format."); }
    }

    private static YearMonth parseMonth(String month) {
        try { return YearMonth.parse(month.trim()); }
        catch (DateTimeParseException exception) { throw bad("Month must use YYYY-MM format."); }
    }

    static LocalDate today() { return LocalDate.now(IST); }
    private static String stamp() { return LocalDateTime.now(IST).format(STAMP); }
    private String key(Object id) { return text(id).toUpperCase(Locale.ROOT); }
    private static String text(Object value) { return value == null ? "" : value.toString().trim(); }
    private static String limit(String value, int max) { return value == null || value.length() <= max ? value : value.substring(0, max); }

    /** The legacy remarks column is latin1: replace characters it cannot store instead of failing the insert. */
    private static String latin(String value) {
        if (value == null) return null;
        StringBuilder out = new StringBuilder(value.length());
        value.codePoints().forEach(cp -> out.append(cp <= 0xFF ? Character.toString(cp) : cp == 0x2019 || cp == 0x2018 ? "'" : cp == 0x201C || cp == 0x201D ? "\"" : cp == 0x2013 || cp == 0x2014 ? "-" : "?"));
        return out.toString();
    }

    private String write(Map<String, Object> value) {
        try { return json.writeValueAsString(value); }
        catch (Exception exception) { throw new IllegalStateException("Unable to save the request.", exception); }
    }

    private boolean isAdmin(Authentication auth) { return hasRole(auth, "ROLE_ADMIN"); }

    private boolean isApprover(Authentication auth) {
        return isAdmin(auth) || hasRole(auth, "ROLE_HR") || hasRole(auth, "ROLE_MANAGER") || hasRole(auth, "ROLE_TEAM_MANAGER") || hasRole(auth, "ROLE_PROJECT_MANAGER");
    }

    /** Attendance correction requests are decided by HR; admins have access to everything. */
    private boolean isRequestApprover(Authentication auth) {
        return isAdmin(auth) || hasRole(auth, "ROLE_HR");
    }

    private void requireTeamViewer(Authentication auth) {
        if (!isApprover(auth)) throw forbidden("Only managers, HR or admins can view team attendance.");
    }

    private void requireAdmin(Authentication auth) {
        if (!isAdmin(auth)) throw forbidden("Only admins can change attendance records.");
    }

    private static boolean hasRole(Authentication auth, String role) {
        return auth != null && auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals(role));
    }

    private static ResponseStatusException bad(String message) { return new ResponseStatusException(HttpStatus.BAD_REQUEST, message); }
    private static ResponseStatusException forbidden(String message) { return new ResponseStatusException(HttpStatus.FORBIDDEN, message); }

    private record Filter(String and, Object[] args) {}
}
