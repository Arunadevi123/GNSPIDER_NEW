package com.gennext.gnspider.dashboard;

import com.gennext.gnspider.auth.CurrentUser;

import java.sql.Timestamp;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The dashboard's Live Activity: the signed-in person's own activity in the last two weeks (their leave, WFH,
 * DSRs, profile change requests, and project tasks they gave, finished or closed). Other people's activity is not
 * sent. Leaves the system marks for a missed punch-in are left out.
 */
@RestController
@RequestMapping("/api/activity-feed")
public class ActivityFeedController {

    private static final int DAYS = 14;
    private static final int PER_KIND = 80;
    private static final int TOTAL = 200;
    private static final String ASSIGNER = "COALESCE((SELECT NULLIF(TRIM(u.name), '') FROM portal_users u"
            + " WHERE u.employee_id = CONVERT(t.assigned_by USING utf8mb4) COLLATE utf8mb4_general_ci LIMIT 1), t.assigned_by)";

    private final JdbcTemplate jdbc;

    public ActivityFeedController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    public List<Map<String, Object>> feed(Authentication auth) {
        List<Map<String, Object>> events = new ArrayList<>();
        if (auth == null || auth.getName() == null) return events;
        // The sources run in parallel: each query is a slow round trip to the database.
        List<Map<String, Object>> found = java.util.Collections.synchronizedList(events);
        List<java.util.concurrent.CompletableFuture<Void>> jobs = new ArrayList<>();
        String me = auth.getName().trim();
        // closed_by stores a name, not an ID.
        String myName = CurrentUser.name(auth);
        if (myName == null) myName = jdbc.query("SELECT name FROM portal_users WHERE employee_id = ?",
                rs -> rs.next() ? rs.getString(1) : null, me);
        String name = myName == null ? me : myName.trim();
        add(jobs, found, "leave", "SELECT l.id, l.employee_name AS who, l.created_date AS at, l.status,"
                + " l.leave_type AS leaveType, DATE_FORMAT(l.date, '%Y-%m-%d') AS startDate,"
                + " DATE_FORMAT(l.end_date, '%Y-%m-%d') AS endDate, l.number_of_days AS days"
                + " FROM apply_leave l WHERE l.created_date >= NOW() - INTERVAL " + DAYS + " DAY"
                + " AND COALESCE(l.status, '') <> 'Approved by System' AND TRIM(l.employee_id) = ?"
                + " ORDER BY l.created_date DESC LIMIT " + PER_KIND, me);
        add(jobs, found, "wfh", "SELECT w.id, w.employee_name AS who, w.created_at AS at, w.status,"
                + " LEFT(w.wfh_start_date, 10) AS startDate, LEFT(w.wfh_end_date, 10) AS endDate, w.project_name AS project"
                + " FROM wfh w WHERE w.created_at >= NOW() - INTERVAL " + DAYS + " DAY AND TRIM(w.employee_id) = ?"
                + " ORDER BY w.created_at DESC LIMIT " + PER_KIND, me);
        add(jobs, found, "dsr", "SELECT r.id, r.employee_name AS who, r.created_date AS at, r.status,"
                + " DATE_FORMAT(r.date, '%Y-%m-%d') AS date, r.project, r.work_hours AS hours"
                + " FROM daily_status_report r WHERE r.created_date >= NOW() - INTERVAL " + DAYS + " DAY AND TRIM(r.employee_id) = ?"
                + " ORDER BY r.created_date DESC LIMIT " + PER_KIND, me);
        add(jobs, found, "profile", "SELECT p.id, p.employee_name AS who, p.submitted_at AS at, p.status,"
                + " JSON_LENGTH(p.changes_json) AS fields"
                + " FROM employee_profile_change_requests p WHERE p.submitted_at >= NOW() - INTERVAL " + DAYS + " DAY AND TRIM(p.employee_id) = ?"
                + " ORDER BY p.submitted_at DESC LIMIT " + PER_KIND, me);
        // Project tasks: given, finished by the employee, and closed after the delivery manager's approval.
        String task = " t.task_name AS task, t.employee_name AS employee, " + ASSIGNER + " AS assignedBy,"
                + " COALESCE(NULLIF(TRIM(p.project_id), ''), t.project_code) AS projectId,"
                + " COALESCE(NULLIF(TRIM(p.project_name), ''), t.project_name) AS project, t.milestone,"
                + " DATE_FORMAT(t.due_date, '%Y-%m-%d') AS dueDate"
                + " FROM project_tasks t LEFT JOIN projects p ON p.id = t.project_ref";
        add(jobs, found, "project", "SELECT t.id, 'assigned' AS step, " + ASSIGNER + " AS who, t.created_at AS at, t.status," + task
                + " WHERE t.created_at >= NOW() - INTERVAL " + DAYS + " DAY AND TRIM(t.assigned_by) = ?"
                + " ORDER BY t.created_at DESC LIMIT " + PER_KIND, me);
        add(jobs, found, "project", "SELECT t.id, 'finished' AS step, t.employee_name AS who, t.finished_at AS at, t.status," + task
                + " WHERE t.finished_at >= NOW() - INTERVAL " + DAYS + " DAY AND TRIM(t.employee_id) = ?"
                + " ORDER BY t.finished_at DESC LIMIT " + PER_KIND, me);
        add(jobs, found, "project", "SELECT t.id, 'closed' AS step, COALESCE(t.closed_by, t.project_manager) AS who, t.closed_at AS at, t.status," + task
                + " WHERE t.closed_at >= NOW() - INTERVAL " + DAYS + " DAY AND LOWER(TRIM(t.closed_by)) = LOWER(?)"
                + " ORDER BY t.closed_at DESC LIMIT " + PER_KIND, name);
        jobs.forEach(java.util.concurrent.CompletableFuture::join);
        events.sort(Comparator.comparingLong((Map<String, Object> e) -> (Long) e.get("at")).reversed());
        return events.size() > TOTAL ? events.subList(0, TOTAL) : events;
    }

    /** Runs one source; a source whose table or column is missing is skipped so the rest of the feed still shows. */
    private void add(List<java.util.concurrent.CompletableFuture<Void>> jobs, List<Map<String, Object>> events, String kind, String sql, Object... args) {
        jobs.add(java.util.concurrent.CompletableFuture.runAsync(() -> collect(events, kind, sql, args), POOL));
    }

    /** Several feeds at once share a few threads, so the database pool is not flooded. */
    private static final java.util.concurrent.ExecutorService POOL = java.util.concurrent.Executors.newFixedThreadPool(8, runnable -> {
        Thread thread = new Thread(runnable, "activity-feed");
        thread.setDaemon(true);
        return thread;
    });

    private void collect(List<Map<String, Object>> events, String kind, String sql, Object... args) {
        List<Map<String, Object>> rows;
        try {
            rows = jdbc.queryForList(sql, args);
        } catch (RuntimeException exception) {
            return;
        }
        for (Map<String, Object> row : rows) {
            Object at = row.get("at");
            long millis;
            if (at instanceof Timestamp stamp) millis = stamp.getTime();
            else if (at instanceof java.time.LocalDateTime local) millis = local.toInstant(java.time.ZoneOffset.UTC).toEpochMilli();
            else continue;
            row.put("at", millis);
            row.put("kind", kind);
            events.add(row);
        }
    }
}
