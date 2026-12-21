package com.gennext.gnspider.workforce;

import java.util.List;
import java.util.Map;
import java.util.ArrayList;
import java.util.Arrays;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/workforce")
public class WorkforceDataController {
    private final JdbcTemplate jdbc;

    public WorkforceDataController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @GetMapping("/attendance")
    public List<Map<String, Object>> attendance(Authentication auth,
            @RequestParam(required = false) String month) {
        Scope scope = scope("a", "employee_id", auth);
        YearMonth selectedMonth = month == null || month.isBlank() ? null : requestMonth(month);
        String where = scope.where();
        List<Object> parameters = new ArrayList<>(Arrays.asList(scope.parameters()));
        if (selectedMonth != null) {
            where = appendCondition(where, "DATE_FORMAT(a.attendance_date, '%Y-%m') = ?");
            parameters.add(selectedMonth.toString());
        }
        return jdbc.queryForList("""
                SELECT a.id, a.employee_id AS employeeId, a.employee_name AS employeeName,
                       a.attendance_date AS date, a.login_time AS loginTime, a.logout_time AS logoutTime,
                       a.work_hours AS workHours, a.support_type AS workMode, a.edit_status AS status
                FROM attendance a
                """ + where + " ORDER BY CASE WHEN YEAR(a.attendance_date) = YEAR(CURRENT_DATE()) AND MONTH(a.attendance_date) = MONTH(CURRENT_DATE()) THEN 0 ELSE 1 END, a.attendance_date DESC, a.id DESC", parameters.toArray());
    }

    @GetMapping("/attendance-tracker")
    public List<Map<String, Object>> attendanceTracker(Authentication auth,
            @RequestParam(required = false) String month) {
        Scope scope = scope("a", "employee_id", auth);
        YearMonth selectedMonth = month == null || month.isBlank() ? null : requestMonth(month);
        String where = scope.where();
        List<Object> parameters = new ArrayList<>(Arrays.asList(scope.parameters()));
        if (selectedMonth != null) {
            where = appendCondition(where, "DATE_FORMAT(a.date, '%Y-%m') = ?");
            parameters.add(selectedMonth.toString());
        }
        return jdbc.queryForList("""
                SELECT a.id, a.employee_id AS employeeId, a.employee_name AS employeeName,
                       a.date, a.start_time AS startTime, a.end_time AS endTime,
                       a.work_duration AS workDuration, a.status, a.current_status AS currentStatus,
                       a.support_type AS workMode, a.start_location AS startLocation, a.end_location AS endLocation
                FROM attendance_tracker a
                """ + where + " ORDER BY CASE WHEN YEAR(a.date) = YEAR(CURRENT_DATE()) AND MONTH(a.date) = MONTH(CURRENT_DATE()) THEN 0 ELSE 1 END, a.date DESC, a.id DESC", parameters.toArray());
    }

    @GetMapping("/dsr")
    public List<Map<String, Object>> dsr(Authentication auth,
            @RequestParam(required = false) String month) {
        requireRole(auth, "ROLE_ADMIN", "ROLE_EMPLOYEE", "ROLE_MANAGER", "ROLE_TEAM_MANAGER", "ROLE_PROJECT_MANAGER");
        Scope scope = dsrScope(auth);
        boolean canReviewDsr = hasRole(auth, "ROLE_MANAGER") || hasRole(auth, "ROLE_TEAM_MANAGER");
        String approvalColumn = canReviewDsr
                ? "CASE WHEN LOWER(TRIM(COALESCE(r.reporting_manager, ''))) = LOWER(TRIM(?)) THEN TRUE ELSE FALSE END AS canApprove, "
                : "FALSE AS canApprove, ";
        String where = scope.where();
        List<Object> parameters = new ArrayList<>(Arrays.asList(scope.parameters()));
        if (canReviewDsr) parameters.add(0, currentName(auth));
        YearMonth selectedMonth = month == null || month.isBlank() ? null : requestMonth(month);
        if (selectedMonth != null) {
            where = appendCondition(where, "DATE_FORMAT(r.date, '%Y-%m') = ?");
            parameters.add(selectedMonth.toString());
        }
        return jdbc.queryForList("SELECT " + approvalColumn + """
                       r.id, r.employee_id AS employeeId,
                       CASE WHEN LOWER(TRIM(COALESCE(r.employee_name, ''))) IN ('', 'employee', 'undefined')
                            THEN COALESCE((
                                SELECT NULLIF(TRIM(CONCAT_WS(' ',
                                    NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                                    NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined'))), '')
                                FROM employee_details d
                                WHERE UPPER(TRIM(d.employee_id)) = UPPER(TRIM(r.employee_id))
                                LIMIT 1
                            ), r.employee_id)
                            ELSE r.employee_name END AS employeeName,
                       r.date, r.created_date AS createdDate, r.reporting_manager AS reportingManager, r.project,
                       r.support_type AS supportType, r.project_task AS projectTask,
                       r.project_task_summry AS projectTaskSummary, r.activity_summary AS activitySummary,
                       r.risk, r.risk_description AS riskDescription, r.priority, r.work_hours AS workHours,
                       r.status, r.reject_reason AS rejectReason, r.reasign_reason AS reassignReason
                FROM daily_status_report r
                """ + where + " ORDER BY CASE WHEN YEAR(r.date) = YEAR(CURRENT_DATE()) AND MONTH(r.date) = MONTH(CURRENT_DATE()) THEN 0 ELSE 1 END, r.date DESC, r.id DESC", parameters.toArray());
    }

    @GetMapping({"/dsr/reminder", "/dsr-reminders/current"})
    public Map<String, Object> dsrReminder(Authentication auth) {
        requireRole(auth, "ROLE_EMPLOYEE");
        String lastSubmitted = jdbc.queryForObject("""
                SELECT COALESCE(DATE_FORMAT(MAX(created_date), '%Y-%m-%d'), '')
                FROM daily_status_report WHERE TRIM(employee_id) = TRIM(?)
                """, String.class, auth.getName());
        LocalDate today = LocalDate.now();
        LocalDate lastDate = lastSubmitted == null || lastSubmitted.isBlank() ? null : LocalDate.parse(lastSubmitted);
        long daysSince = lastDate == null ? Long.MAX_VALUE : java.time.temporal.ChronoUnit.DAYS.between(lastDate, today);
        boolean overdue = daysSince >= 7;
        Map<String, Object> result = new HashMap<>();
        result.put("overdue", overdue);
        result.put("lastSubmitted", lastSubmitted == null ? "" : lastSubmitted);
        result.put("daysSinceSubmission", lastDate == null ? null : daysSince);
        result.put("message", overdue
                ? "Your DSR is overdue. Submit your report now; DSRs must be submitted within 7 days."
                : "Your DSR is up to date.");
        return result;
    }

    @GetMapping("/resource-utilization")
    public List<Map<String, Object>> resourceUtilization(Authentication auth,
            @RequestParam(required = false) String project,
            @RequestParam(required = false) String fromDate,
            @RequestParam(required = false) String toDate,
            @RequestParam(required = false) String month) {
        requireRole(auth, "ROLE_ADMIN", "ROLE_MANAGER", "ROLE_TEAM_MANAGER", "ROLE_PROJECT_MANAGER", "ROLE_EMPLOYEE");
        Scope scope = scope("r", "employee_id", auth);
        StringBuilder sql = new StringBuilder("""
                SELECT r.project AS project, r.employee_id AS employeeId, r.employee_name AS employeeName,
                       DATE_FORMAT(r.date, '%Y-%m') AS reportMonth,
                       COUNT(DISTINCT r.date) AS daysReported,
                       COALESCE(SUM(CAST(NULLIF(r.work_hours, '') AS DECIMAL(10,2))), 0) AS totalHours
                FROM daily_status_report r
                """);
        List<Object> parameters = new ArrayList<>(Arrays.asList(scope.parameters()));
        sql.append(scope.where().isBlank() ? " WHERE 1=1" : scope.where() + " AND 1=1");
        if (project != null && !project.isBlank()) {
            sql.append(" AND LOWER(TRIM(r.project)) = LOWER(TRIM(?))");
            parameters.add(project.trim());
        }
        if (fromDate != null && !fromDate.isBlank()) {
            sql.append(" AND r.date >= ?");
            parameters.add(fromDate.trim());
        }
        if (toDate != null && !toDate.isBlank()) {
            sql.append(" AND r.date <= ?");
            parameters.add(toDate.trim());
        }
        if (month != null && !month.isBlank()) {
            sql.append(" AND DATE_FORMAT(r.date, '%m') = ?");
            parameters.add(String.format("%02d", Integer.parseInt(month)));
        }
        sql.append(" GROUP BY r.project, r.employee_id, r.employee_name, DATE_FORMAT(r.date, '%Y-%m') ORDER BY reportMonth DESC, r.project, r.employee_name");
        return jdbc.queryForList(sql.toString(), parameters.toArray());
    }

    @GetMapping("/dsr/options")
    public Map<String, Object> dsrOptions(Authentication auth,
            @RequestParam(required = false) String project) {
        requireRole(auth, "ROLE_ADMIN", "ROLE_EMPLOYEE", "ROLE_MANAGER", "ROLE_TEAM_MANAGER", "ROLE_PROJECT_MANAGER");
        List<String> projects;
        if (hasRole(auth, "ROLE_ADMIN")) {
            projects = jdbc.queryForList("SELECT DISTINCT TRIM(project_name) FROM projects WHERE project_name IS NOT NULL AND TRIM(project_name) <> '' ORDER BY TRIM(project_name)", String.class);
        } else if (hasRole(auth, "ROLE_PROJECT_MANAGER")) {
            projects = jdbc.queryForList("SELECT DISTINCT TRIM(project_name) FROM projects WHERE FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(project_manager)), ', ', ',')) > 0 AND project_name IS NOT NULL AND TRIM(project_name) <> '' ORDER BY TRIM(project_name)", String.class, currentName(auth));
        } else {
            projects = jdbc.queryForList("SELECT DISTINCT TRIM(project_name) FROM projects WHERE TRIM(employee_id) = TRIM(?) AND project_name IS NOT NULL AND TRIM(project_name) <> '' ORDER BY TRIM(project_name)", String.class, auth.getName());
        }
        List<String> tasks = List.of();
        if (project != null && !project.isBlank()) {
            String selectedProject = project.trim();
            if (!hasRole(auth, "ROLE_ADMIN")) requireAssignedProject(auth, selectedProject);
            tasks = jdbc.queryForList("SELECT DISTINCT TRIM(project_task) FROM daily_status_report WHERE LOWER(TRIM(project)) = LOWER(TRIM(?)) AND project_task IS NOT NULL AND TRIM(project_task) <> '' ORDER BY TRIM(project_task)", String.class, selectedProject);
        }
        Map<String, Object> profile = profile(auth.getName());
        return Map.of("projects", projects, "tasks", tasks,
                "reportingManager", profile.get("reportingManager"));
    }

    @PostMapping("/dsr")
    public Map<String, Object> submitDsr(@RequestBody Map<String, Object> body, Authentication auth) {
        requireRole(auth, "ROLE_ADMIN", "ROLE_EMPLOYEE", "ROLE_MANAGER", "ROLE_TEAM_MANAGER", "ROLE_PROJECT_MANAGER");
        String date = parseDsrDate(required(body, "date")).toString();

        String task = required(body, "projectTask");
        String summary = required(body, "summary");
        String project = stringValue(body.get("project"));
        if (!project.isBlank() && !hasRole(auth, "ROLE_ADMIN")) requireAssignedProject(auth, project);
        Map<String, Object> profile = profile(auth.getName());
        jdbc.update("""
                INSERT INTO daily_status_report
                    (date, reporting_manager, project, project_task, project_task_summry,
                     risk, risk_description, priority, activity_summary, work_hours,
                     employee_name, employee_id, month, status, support_type)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Submitted by Employee', ?)
                """, date, profile.get("reportingManager"), project, task,
                summary, stringValue(body.get("risk")), stringValue(body.get("riskDescription")),
                defaultValue(body.get("priority"), "Medium"), summary, defaultValue(body.get("hours"), "8"),
                profile.get("name"), auth.getName(), date.length() >= 7 ? date.substring(0, 7) : "",
                stringValue(body.get("supportType")));
        Long id = jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
        return jdbc.queryForMap("SELECT id, employee_id AS employeeId, employee_name AS employeeName, date, project, project_task AS projectTask, project_task_summry AS summary, priority, work_hours AS workHours, status FROM daily_status_report WHERE id = ?", id);
    }

    @PutMapping("/dsr/{reportId}")
    public Map<String, Object> updateDsr(@PathVariable int reportId,
            @RequestBody Map<String, Object> body, Authentication auth) {
        boolean admin = hasRole(auth, "ROLE_ADMIN");
        boolean manager = hasRole(auth, "ROLE_MANAGER") || hasRole(auth, "ROLE_TEAM_MANAGER");
        if (!admin) requireRole(auth, "ROLE_EMPLOYEE", "ROLE_MANAGER", "ROLE_TEAM_MANAGER", "ROLE_PROJECT_MANAGER");
        List<Map<String, Object>> records = jdbc.queryForList(
                "SELECT employee_id AS employeeId, status FROM daily_status_report WHERE id = ?", reportId);
        if (records.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "DSR entry not found.");
        String status = String.valueOf(records.get(0).get("status"));
        if (status.toLowerCase().startsWith("approved")) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Approved DSR entries cannot be changed.");
        }
        String employeeId = String.valueOf(records.get(0).get("employeeId"));
        boolean assignedManager = manager && isDsrAssignedToManager(reportId, currentName(auth));
        if (!admin && !employeeId.equalsIgnoreCase(auth.getName()) && !assignedManager) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can edit only your own DSR entries or reports assigned to you.");
        }
        if (assignedManager && status.toLowerCase(Locale.ROOT).startsWith("rejected")) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Reporting managers can edit only pending DSR entries.");
        }
        String date = parseDsrDate(required(body, "date")).toString();
        String project = stringValue(body.get("project"));
        if (!project.isBlank() && !admin && !assignedManager) requireAssignedProject(auth, project);
        String currentManager = stringValue(profile(employeeId).get("reportingManager"));

        jdbc.update("""
                UPDATE daily_status_report
                SET date = ?,
                    reporting_manager = CASE WHEN LOWER(TRIM(status)) LIKE 'rejected%' THEN ? ELSE reporting_manager END,
                    project = ?, project_task = ?, project_task_summry = ?, activity_summary = ?,
                    priority = ?, work_hours = ?, month = ?, risk = ?, risk_description = ?, support_type = ?,
                    reject_reason = CASE WHEN LOWER(TRIM(status)) LIKE 'rejected%' THEN NULL ELSE reject_reason END,
                    status = CASE WHEN LOWER(TRIM(status)) LIKE 'rejected%' THEN 'Submitted by Employee' ELSE status END
                WHERE id = ?
                """, date, currentManager, project, required(body, "projectTask"), required(body, "summary"),
                required(body, "summary"), defaultValue(body.get("priority"), "Medium"),
                defaultValue(body.get("hours"), "8"), date.substring(0, 7), stringValue(body.get("risk")),
                stringValue(body.get("riskDescription")), stringValue(body.get("supportType")), reportId);
        return jdbc.queryForMap("SELECT id, employee_id AS employeeId, employee_name AS employeeName, date, project, project_task AS projectTask, project_task_summry AS summary, priority, work_hours AS workHours, status FROM daily_status_report WHERE id = ?", reportId);
    }

    @DeleteMapping("/dsr/{reportId}")
    @Transactional
    public void deleteDsr(@PathVariable int reportId, Authentication auth) {
        boolean admin = hasRole(auth, "ROLE_ADMIN");
        boolean manager = hasRole(auth, "ROLE_MANAGER") || hasRole(auth, "ROLE_TEAM_MANAGER");
        if (!admin) requireRole(auth, "ROLE_EMPLOYEE", "ROLE_MANAGER", "ROLE_TEAM_MANAGER");
        List<Map<String, Object>> records = jdbc.queryForList(
                "SELECT employee_id AS employeeId, status FROM daily_status_report WHERE id = ?", reportId);
        if (records.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "DSR entry not found.");
        String employeeId = String.valueOf(records.get(0).get("employeeId"));
        String status = String.valueOf(records.get(0).get("status"));
        boolean assignedManager = manager && isDsrAssignedToManager(reportId, currentName(auth));
        if (!admin && !employeeId.equalsIgnoreCase(auth.getName()) && !assignedManager) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can delete only your own DSR entries or reports assigned to you.");
        }
        if (status.toLowerCase().startsWith("approved") || status.toLowerCase().startsWith("rejected")) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Reviewed DSR entries cannot be deleted.");
        }
        jdbc.update("DELETE FROM daily_status_report WHERE id = ?", reportId);
    }

    @PutMapping("/dsr/{reportId}/decision")
    @Transactional
    public Map<String, Object> decideDsr(@PathVariable int reportId,
            @RequestBody Map<String, String> body, Authentication auth) {
        boolean manager = hasRole(auth, "ROLE_MANAGER") || hasRole(auth, "ROLE_TEAM_MANAGER");
        if (!manager) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the employee's reporting manager can review DSR entries.");
        String decision = body.getOrDefault("status", "").trim().toUpperCase();
        if (!decision.equals("APPROVED") && !decision.equals("REJECTED")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose approve or reject.");
        }
        List<Map<String, Object>> records = jdbc.queryForList(
                "SELECT status FROM daily_status_report WHERE id = ?", reportId);
        if (records.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "DSR entry not found.");
        if (!isDsrAssignedToManager(reportId, currentName(auth))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can review DSR entries only for employees who report to you.");
        }
        String oldStatus = String.valueOf(records.get(0).get("status")).trim().toLowerCase(Locale.ROOT);
        if (oldStatus.startsWith("approved") || oldStatus.startsWith("rejected")) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This DSR entry has already been reviewed.");
        }
        jdbc.update("UPDATE daily_status_report SET status = ?, reject_reason = ? WHERE id = ?",
                decision.equals("APPROVED") ? "Approved" : "Rejected",
                decision.equals("REJECTED") ? body.getOrDefault("reason", "") : null, reportId);
        return jdbc.queryForMap("""
                SELECT id, employee_id AS employeeId, employee_name AS employeeName,
                       date, reporting_manager AS reportingManager, project,
                       project_task AS projectTask, project_task_summry AS projectTaskSummary,
                       activity_summary AS activitySummary, support_type AS supportType,
                       risk, risk_description AS riskDescription, priority,
                       work_hours AS workHours, status, reject_reason AS rejectReason
                FROM daily_status_report WHERE id = ?
                """, reportId);
    }

    @GetMapping("/leave-requests")
    public List<Map<String, Object>> leaveRequests(Authentication auth,
            @RequestParam(required = false) String month) {
        requireRole(auth, "ROLE_ADMIN", "ROLE_HR", "ROLE_EMPLOYEE", "ROLE_MANAGER", "ROLE_TEAM_MANAGER");
        Scope scope = (hasRole(auth, "ROLE_ADMIN") || hasRole(auth, "ROLE_HR"))
                ? new Scope("", new Object[0]) : scope("l", "employee_id", auth);
        String where = scope.where();
        List<Object> parameters = new ArrayList<>(Arrays.asList(scope.parameters()));
        YearMonth selectedMonth = month == null || month.isBlank() ? null : requestMonth(month);
        if (selectedMonth != null) {
            where = appendCondition(where, "l.date >= ? AND l.date < ?");
            parameters.add(selectedMonth.atDay(1));
            parameters.add(selectedMonth.plusMonths(1).atDay(1));
        }
        List<Map<String, Object>> requests = jdbc.queryForList("""
                SELECT l.id, l.employee_id AS employeeId, l.employee_name AS employeeName,
                       l.date AS startDate, l.end_date AS endDate, l.leave_type AS leaveType,
                       l.number_of_days AS numberOfDays, l.non_paid_leave AS nonPaidLeave,
                       l.leave_reason AS reason, l.status,
                       l.reject_reason AS rejectReason, l.leaves_available AS leavesAvailable
                FROM apply_leave l
                """ + where + " ORDER BY CASE WHEN YEAR(l.date) = YEAR(CURRENT_DATE()) AND MONTH(l.date) = MONTH(CURRENT_DATE()) THEN 0 ELSE 1 END, l.date DESC, l.id DESC", parameters.toArray());
        requests.forEach(this::repairLeaveText);
        return requests;
    }

    @GetMapping("/leave-balances")
    public List<Map<String, Object>> leaveBalances(Authentication auth) {
        requireRole(auth, "ROLE_ADMIN", "ROLE_HR", "ROLE_EMPLOYEE", "ROLE_MANAGER", "ROLE_TEAM_MANAGER");
        Scope scope = (hasRole(auth, "ROLE_ADMIN") || hasRole(auth, "ROLE_HR"))
                ? new Scope("", new Object[0]) : scope("l", "employee_id", auth);
        return jdbc.queryForList("""
                SELECT l.employee_id AS employeeId, l.employee_name AS employeeName,
                       l.casual_leave AS casualLeave, l.sick_leave AS sickLeave,
                       l.wfh, l.total, l.closing_balance AS closingBalance, l.updated_date AS updatedAt
                FROM leaves l
                """ + scope.where() + " ORDER BY l.employee_name", scope.parameters());
    }

    @PutMapping("/leave-balances/{employeeId}")
    public Map<String, Object> updateLeaveBalance(@PathVariable String employeeId,
            @RequestBody Map<String, Object> body, Authentication auth) {
        requireRole(auth, "ROLE_ADMIN", "ROLE_HR");
        String casual = required(body, "casualLeave");
        String sick = required(body, "sickLeave");
        if (decimalValue(casual) < 0 || decimalValue(sick) < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Leave balances cannot be negative.");
        }
        int updated = jdbc.update("""
                UPDATE leaves SET casual_leave = ?, sick_leave = ?, total = ?, updated_date = CURRENT_TIMESTAMP
                WHERE TRIM(employee_id) = TRIM(?)
                """, casual, sick, String.valueOf(decimalValue(casual) + decimalValue(sick)), employeeId);
        if (updated == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Employee leave balance was not found.");
        return jdbc.queryForMap("""
                SELECT employee_id AS employeeId, employee_name AS employeeName,
                       casual_leave AS casualLeave, sick_leave AS sickLeave,
                       wfh, total, closing_balance AS closingBalance, updated_date AS updatedAt
                FROM leaves WHERE TRIM(employee_id) = TRIM(?)
                """, employeeId);
    }

    @GetMapping("/wfh-requests")
    public List<Map<String, Object>> wfhRequests(Authentication auth,
            @RequestParam(required = false) String month) {
        requireRole(auth, "ROLE_ADMIN", "ROLE_HR", "ROLE_EMPLOYEE", "ROLE_MANAGER", "ROLE_TEAM_MANAGER");
        Scope scope = (hasRole(auth, "ROLE_ADMIN") || hasRole(auth, "ROLE_HR"))
                ? new Scope("", new Object[0]) : scope("w", "employee_id", auth);
        YearMonth selectedMonth = month == null || month.isBlank() ? null : requestMonth(month);
        String where = scope.where();
        List<Object> parameters = new ArrayList<>(Arrays.asList(scope.parameters()));
        if (selectedMonth != null) {
            where = appendCondition(where, "DATE_FORMAT(w.wfh_start_date, '%Y-%m') = ?");
            parameters.add(selectedMonth.toString());
        }
        return jdbc.queryForList("""
                SELECT w.id, w.employee_id AS employeeId, w.employee_name AS employeeName,
                       w.wfh_start_date AS startDate, w.wfh_end_date AS endDate,
                       w.number_of_days AS numberOfDays, w.wfh_reason AS reason,
                       w.project_name AS projectName, w.reporting_manager AS reportingManager,
                       w.status, w.reject_reason AS rejectReason, w.created_at AS createdAt
                FROM wfh w
                """ + where + " ORDER BY CASE WHEN LEFT(w.wfh_start_date, 7) = DATE_FORMAT(CURRENT_DATE(), '%Y-%m') THEN 0 ELSE 1 END, w.wfh_start_date DESC, w.id DESC", parameters.toArray());
    }

    @PostMapping("/wfh-requests")
    public Map<String, Object> submitWfh(@RequestBody Map<String, Object> body, Authentication auth) {
        requireRole(auth, "ROLE_EMPLOYEE");
        String startDate = required(body, "startDate");
        String endDate = defaultValue(body.get("endDate"), startDate);
        if (LocalDate.parse(endDate).isBefore(LocalDate.parse(startDate))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "End date must be on or after the start date.");
        }
        String reason = required(body, "reason");
        Map<String, Object> profile = profile(auth.getName());
        jdbc.update("""
                INSERT INTO wfh (employee_id, employee_name, wfh_start_date, wfh_end_date,
                    wfh_reason, number_of_days, reporting_manager, project_name, status)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Request Pending')
                """, auth.getName(), profile.get("name"), startDate, endDate,
                reason, Math.max(1, (int) decimalValue(body.get("numberOfDays"))),
                profile.get("reportingManager"), stringValue(body.get("projectName")));
        Long id = jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
        return jdbc.queryForMap("""
                SELECT id, employee_id AS employeeId, employee_name AS employeeName,
                       wfh_start_date AS startDate, wfh_end_date AS endDate,
                       number_of_days AS numberOfDays, wfh_reason AS reason,
                       project_name AS projectName, status FROM wfh WHERE id = ?
                """, id);
    }

    @GetMapping("/leave-lop-report")
    public List<Map<String, Object>> leaveLopReport(Authentication auth,
            @RequestParam(required = false) String month) {
        requireRole(auth, "ROLE_ADMIN", "ROLE_HR", "ROLE_MANAGER", "ROLE_TEAM_MANAGER", "ROLE_PROJECT_MANAGER");
        boolean manager = hasRole(auth, "ROLE_MANAGER") || hasRole(auth, "ROLE_TEAM_MANAGER");
        String managerName = manager ? currentName(auth) : "";
        YearMonth selectedMonth = month == null || month.isBlank() ? null : requestMonth(month);
        List<Map<String, Object>> directory = jdbc.queryForList("""
                SELECT TRIM(d.employee_id) AS employeeId,
                       COALESCE(MAX(NULLIF(TRIM(CONCAT_WS(' ',
                           NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                           NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined'))), '')),
                           MAX(TRIM(d.employee_id))) AS employeeName
                FROM employee_details d
                JOIN (SELECT MAX(id) AS latest_id
                      FROM employee_details
                      WHERE employee_id IS NOT NULL AND TRIM(employee_id) <> ''
                      GROUP BY TRIM(employee_id)) latest ON latest.latest_id = d.id
                WHERE d.employee_id IS NOT NULL AND TRIM(d.employee_id) <> ''
                  AND (? = '' OR LOWER(TRIM(d.reporting_manager)) = LOWER(TRIM(?)))
                GROUP BY TRIM(d.employee_id)
                """, managerName, managerName);
        Map<String, Map<String, Object>> employees = new LinkedHashMap<>();
        Map<String, List<Map<String, Object>>> requestsByEmployee = new HashMap<>();
        Set<String> teamIds = new HashSet<>();
        Set<String> teamNames = new HashSet<>();
        for (Map<String, Object> employee : directory) {
            String employeeId = stringValue(employee.get("employeeId"));
            String key = employeeId.toUpperCase(Locale.ROOT);
            teamIds.add(key);
            teamNames.add(stringValue(employee.get("employeeName")).trim().toLowerCase(Locale.ROOT));
            employees.putIfAbsent(key, leaveLopRow(employeeId,
                    defaultValue(employee.get("employeeName"), employeeId)));
            requestsByEmployee.putIfAbsent(key, new ArrayList<>());
        }

        String requestSql = """
                SELECT l.id,
                       COALESCE(NULLIF(TRIM(l.employee_id), ''), (
                           SELECT MIN(TRIM(d.employee_id))
                           FROM employee_details d
                           WHERE LOWER(TRIM(CONCAT_WS(' ', NULLIF(TRIM(d.first_name), ''), NULLIF(TRIM(d.last_name), ''))))
                               = LOWER(TRIM(l.employee_name))
                       )) AS employeeId,
                       l.employee_name AS employeeName,
                       l.date AS startDate, l.end_date AS endDate, l.leave_type AS leaveType,
                       l.number_of_days AS numberOfDays, l.non_paid_leave AS nonPaidLeave,
                       l.leave_reason AS reason, l.reject_reason AS rejectReason, l.status
                FROM apply_leave l
                WHERE 1 = 1
                """;
        List<Object> requestParameters = new ArrayList<>();
        if (selectedMonth != null) {
            requestSql += " AND l.date >= ? AND l.date < ?";
            requestParameters.add(selectedMonth.atDay(1));
            requestParameters.add(selectedMonth.plusMonths(1).atDay(1));
        }
        List<Map<String, Object>> requests = jdbc.queryForList(
                requestSql + " ORDER BY l.date DESC, l.id DESC", requestParameters.toArray());
        for (Map<String, Object> request : requests) {
            String employeeId = stringValue(request.get("employeeId"));
            String requestName = stringValue(request.get("employeeName"));
            if (employeeId.isBlank()) employeeId = requestName.isBlank() ? "Unknown employee" : requestName;
            if (manager && !teamIds.contains(employeeId.trim().toUpperCase(Locale.ROOT))
                    && !teamNames.contains(requestName.trim().toLowerCase(Locale.ROOT))) continue;
            final String resolvedEmployeeId = employeeId;
            String key = resolvedEmployeeId.toUpperCase(Locale.ROOT);
            Map<String, Object> employee = employees.computeIfAbsent(key,
                    ignored -> leaveLopRow(resolvedEmployeeId, defaultValue(requestName, resolvedEmployeeId)));
            if (stringValue(employee.get("employeeName")).equals(resolvedEmployeeId) && !requestName.isBlank()) {
                employee.put("employeeName", requestName);
            }
            requestsByEmployee.computeIfAbsent(key, ignored -> new ArrayList<>());

            String status = stringValue(request.get("status"));
            boolean approved = status.toLowerCase(Locale.ROOT).startsWith("approved");
            double days = Math.max(0, decimalValue(request.get("numberOfDays")));
            double requestedLop = Math.max(0, decimalValue(request.get("nonPaidLeave")));
            double lopDays = approved ? Math.min(days, requestedLop) : 0;
            double paidDays = approved ? Math.max(0, days - lopDays) : 0;
            employee.put("paidDays", decimalValue(employee.get("paidDays")) + paidDays);
            employee.put("lopDays", decimalValue(employee.get("lopDays")) + lopDays);
            if (approved) {
                employee.put("approvedRequestCount", ((Number) employee.get("approvedRequestCount")).intValue() + 1);
            }

            Map<String, Object> detail = new LinkedHashMap<>(request);
            detail.put("employeeName", employee.get("employeeName"));
            detail.put("numberOfDays", days);
            detail.put("nonPaidLeave", requestedLop);
            detail.put("status", status.isBlank() ? "Unknown" : status);
            detail.put("paidDays", paidDays);
            detail.put("lopDays", lopDays);
            requestsByEmployee.get(key).add(detail);
        }

        employees.forEach((key, employee) ->
                employee.put("leaveRequests", requestsByEmployee.getOrDefault(key, List.of())));
        List<Map<String, Object>> result = new ArrayList<>(employees.values());
        result.sort((left, right) -> stringValue(left.get("employeeName"))
                .compareToIgnoreCase(stringValue(right.get("employeeName"))));
        return result;
    }

    private Map<String, Object> leaveLopRow(String employeeId, String employeeName) {
        Map<String, Object> row = new HashMap<>();
        row.put("employeeId", employeeId);
        row.put("employeeName", employeeName);
        row.put("paidDays", 0.0);
        row.put("lopDays", 0.0);
        row.put("approvedRequestCount", 0);
        row.put("leaveRequests", List.of());
        return row;
    }

    private void repairLeaveText(Map<String, Object> request) {
        for (String field : List.of("reason", "rejectReason")) {
            Object value = request.get(field);
            if (value instanceof String text) {
                request.put(field, text
                        .replace("\u00e2\u20ac\u2122", "\u2019")
                        .replace("\u00e2\u20ac\u02dc", "\u2018")
                        .replace("\u00e2\u20ac\u0153", "\u201c")
                        .replace("\u00e2\u20ac\u009d", "\u201d")
                        .replace("\u00e2\u20ac\u201c", "\u2013")
                        .replace("\u00e2\u20ac\u201d", "\u2014")
                        .replace("\u00e2\u20ac\u2026", "\u2026")
                        .replace("\u00c2\u00a0", " "));
            }
        }
    }

    @PostMapping("/leave-requests")
    public Map<String, Object> submitLeave(@RequestBody Map<String, Object> body, Authentication auth) {
        requireRole(auth, "ROLE_EMPLOYEE");
        String startDate = required(body, "startDate");
        String endDate = defaultValue(body.get("endDate"), startDate);
        String type = required(body, "leaveType");
        String days = required(body, "numberOfDays");
        String reason = required(body, "reason");
        Map<String, Object> profile = profile(auth.getName());
        jdbc.update("""
                INSERT INTO apply_leave (employee_name, employee_id, date, end_date, leave_type,
                    number_of_days, leave_reason, status, non_paid_leave)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'Request Pending', ?)
                """, profile.get("name"), auth.getName(), startDate, endDate, type, days, reason,
                defaultValue(body.get("nonPaidLeave"), "0"));
        Long id = jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
        return jdbc.queryForMap("SELECT id, employee_id AS employeeId, employee_name AS employeeName, date AS startDate, end_date AS endDate, leave_type AS leaveType, number_of_days AS numberOfDays, leave_reason AS reason, status FROM apply_leave WHERE id = ?", id);
    }

    @PutMapping("/leave-requests/{requestId}")
    public Map<String, Object> updateLeaveRequest(@PathVariable int requestId,
            @RequestBody Map<String, Object> body, Authentication auth) {
        requireRole(auth, "ROLE_ADMIN", "ROLE_HR");
        String startDate = required(body, "startDate");
        String endDate = defaultValue(body.get("endDate"), startDate);
        if (LocalDate.parse(endDate).isBefore(LocalDate.parse(startDate))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "End date must be on or after the start date.");
        }
        int updated = jdbc.update("""
                UPDATE apply_leave SET date = ?, end_date = ?, leave_type = ?, number_of_days = ?,
                    non_paid_leave = ?, leave_reason = ?, updated_date = CURRENT_TIMESTAMP
                WHERE id = ?
                """, startDate, endDate, required(body, "leaveType"),
                required(body, "numberOfDays"), defaultValue(body.get("nonPaidLeave"), "0"),
                stringValue(body.get("reason")), requestId);
        if (updated == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Leave request not found.");
        return jdbc.queryForMap("""
                SELECT id, employee_id AS employeeId, employee_name AS employeeName,
                       date AS startDate, end_date AS endDate, leave_type AS leaveType,
                       number_of_days AS numberOfDays, non_paid_leave AS nonPaidLeave,
                       leave_reason AS reason, status FROM apply_leave WHERE id = ?
                """, requestId);
    }

    @DeleteMapping("/leave-requests/{requestId}")
    public Map<String, Object> deleteLeaveRequest(@PathVariable int requestId, Authentication auth) {
        requireRole(auth, "ROLE_ADMIN", "ROLE_HR");
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT id, employee_id AS employeeId, employee_name AS employeeName,
                       date AS startDate, end_date AS endDate, leave_type AS leaveType,
                       number_of_days AS numberOfDays, leave_reason AS reason, status
                FROM apply_leave WHERE id = ?
                """, requestId);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Leave request not found.");
        jdbc.update("DELETE FROM apply_leave WHERE id = ?", requestId);
        return rows.get(0);
    }

    @PutMapping("/leave-requests/{requestId}/decision")
    @Transactional
    public Map<String, Object> decideLeave(@PathVariable int requestId,
            @RequestBody Map<String, String> body, Authentication auth) {
        boolean admin = hasRole(auth, "ROLE_ADMIN");
        boolean manager = hasRole(auth, "ROLE_MANAGER") || hasRole(auth, "ROLE_TEAM_MANAGER");
        if (!admin && !manager) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only admins and managers can review leave requests.");
        String decision = body.getOrDefault("status", "").trim().toUpperCase();
        if (!decision.equals("APPROVED") && !decision.equals("REJECTED")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose approve or reject.");
        }
        Map<String, Object> request = jdbc.query("SELECT employee_id AS employeeId, status FROM apply_leave WHERE id = ?", rs -> {
            if (!rs.next()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Leave request not found.");
            return Map.of("employeeId", rs.getString("employeeId") == null ? "" : rs.getString("employeeId"),
                    "status", rs.getString("status") == null ? "" : rs.getString("status"));
        }, requestId);
        String oldStatus = String.valueOf(request.get("status"));
        if (!oldStatus.equalsIgnoreCase("PENDING") && !oldStatus.equalsIgnoreCase("REQUEST PENDING")) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This leave request is no longer pending.");
        }
        String employeeId = String.valueOf(request.get("employeeId"));
        if (!admin && !isDirectReport(employeeId, currentName(auth))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Managers can review requests from their reporting employees only.");
        }
        jdbc.update("UPDATE apply_leave SET status = ?, reject_reason = ? WHERE id = ?",
                decision.equals("APPROVED") ? "Approved by Manager" : "Rejected by Manager",
                decision.equals("REJECTED") ? body.getOrDefault("reason", "") : null, requestId);
        return jdbc.queryForMap("SELECT id, employee_id AS employeeId, employee_name AS employeeName, date AS startDate, end_date AS endDate, leave_type AS leaveType, number_of_days AS numberOfDays, status, reject_reason AS rejectReason FROM apply_leave WHERE id = ?", requestId);
    }

    private Scope scope(String alias, String employeeIdColumn, Authentication auth) {
        if (hasRole(auth, "ROLE_ADMIN")) return new Scope("", new Object[0]);
        if (hasRole(auth, "ROLE_EMPLOYEE") || hasRole(auth, "ROLE_HR")) {
            return new Scope(" WHERE " + alias + "." + employeeIdColumn + " = ?", new Object[] { auth.getName() });
        }
        String name = currentName(auth);
        if (hasRole(auth, "ROLE_MANAGER") || hasRole(auth, "ROLE_TEAM_MANAGER")) {
            return new Scope(" WHERE EXISTS (SELECT 1 FROM employee_details d WHERE d.employee_id = " + alias + "." + employeeIdColumn + " AND LOWER(TRIM(d.reporting_manager)) = LOWER(TRIM(?)))", new Object[] { name });
        }
        if (hasRole(auth, "ROLE_PROJECT_MANAGER")) {
            return new Scope(" WHERE EXISTS (SELECT 1 FROM projects p WHERE FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(p.project_manager)), ', ', ',')) > 0 AND TRIM(p.employee_id) = TRIM(" + alias + "." + employeeIdColumn + "))", new Object[] { name });
        }
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have access to this workforce data.");
    }

    private Scope dsrScope(Authentication auth) {
        if (hasRole(auth, "ROLE_ADMIN")) return new Scope("", new Object[0]);
        if (hasRole(auth, "ROLE_EMPLOYEE") || hasRole(auth, "ROLE_HR")) {
            return new Scope(" WHERE r.employee_id = ?", new Object[] { auth.getName() });
        }
        return new Scope(" WHERE LOWER(TRIM(r.reporting_manager)) = LOWER(TRIM(?))",
                new Object[] { currentName(auth) });
    }

    private YearMonth requestMonth(String month) {
        if (month == null || month.isBlank()) return YearMonth.now();
        try {
            return YearMonth.parse(month);
        } catch (DateTimeParseException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Month must use YYYY-MM format.");
        }
    }

    private String appendCondition(String where, String condition) {
        return where == null || where.isBlank() ? " WHERE " + condition : where + " AND " + condition;
    }

    private boolean isDsrAssignedToManager(int reportId, String managerName) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM daily_status_report
                WHERE id = ? AND LOWER(TRIM(reporting_manager)) = LOWER(TRIM(?))
                """, Integer.class, reportId, managerName);
        return count != null && count > 0;
    }

    private LocalDate parseDsrDate(String date) {
        try {
            LocalDate parsed = LocalDate.parse(date);
            if (parsed.isAfter(LocalDate.now())) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A DSR date cannot be in the future.");
            }
            return parsed;
        } catch (DateTimeParseException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "DSR date must use YYYY-MM-DD format.");
        }
    }

    private Map<String, Object> profile(String employeeId) {
        return jdbc.query("""
                SELECT u.name, COALESCE(d.reporting_manager, '') AS reportingManager
                FROM portal_users u LEFT JOIN employee_details d
                  ON CONVERT(TRIM(d.employee_id) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci
                   = CONVERT(TRIM(u.employee_id) USING utf8mb4) COLLATE utf8mb4_0900_ai_ci
                WHERE TRIM(u.employee_id) = TRIM(?) ORDER BY d.id DESC LIMIT 1
                """, rs -> {
            if (!rs.next()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Employee profile not found.");
            return Map.of("name", rs.getString("name"), "reportingManager", rs.getString("reportingManager"));
        }, employeeId);
    }

    private String currentName(Authentication auth) {
        return jdbc.query("SELECT name FROM portal_users WHERE employee_id = ?", rs ->
                rs.next() ? rs.getString("name") : auth.getName(), auth.getName());
    }

    private boolean isDirectReport(String employeeId, String managerName) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM employee_details
                WHERE TRIM(employee_id) = TRIM(?) AND LOWER(TRIM(reporting_manager)) = LOWER(TRIM(?))
                """, Integer.class, employeeId, managerName);
        return count != null && count > 0;
    }

    private void requireAssignedProject(Authentication auth, String projectName) {
        String sql;
        Object[] params;
        if (hasRole(auth, "ROLE_PROJECT_MANAGER")) {
            sql = "SELECT COUNT(*) FROM projects WHERE LOWER(TRIM(project_name)) = LOWER(TRIM(?)) AND FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(project_manager)), ', ', ',')) > 0";
            params = new Object[] { projectName, currentName(auth) };
        } else {
            sql = "SELECT COUNT(*) FROM projects WHERE LOWER(TRIM(project_name)) = LOWER(TRIM(?)) AND TRIM(employee_id) = TRIM(?)";
            params = new Object[] { projectName, auth.getName() };
        }
        Integer count = jdbc.queryForObject(sql, Integer.class, params);
        if (count == null || count == 0) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can submit DSR entries only for assigned projects.");
    }

    private void requireRole(Authentication auth, String... roles) {
        for (String role : roles) if (hasRole(auth, role)) return;
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to perform this action.");
    }

    private boolean hasRole(Authentication auth, String role) {
        return auth != null && auth.getAuthorities().stream().anyMatch(a -> a.getAuthority().equals(role));
    }

    private String required(Map<String, Object> body, String key) {
        String value = stringValue(body.get(key));
        if (value.isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " is required.");
        return value;
    }

    private double decimalValue(Object value) {
        try { return Double.parseDouble(stringValue(value)); }
        catch (NumberFormatException exception) { return 0; }
    }
    private String stringValue(Object value) { return value == null ? "" : value.toString().trim(); }
    private String defaultValue(Object value, String fallback) { String text = stringValue(value); return text.isBlank() ? fallback : text; }
    private record Scope(String where, Object[] parameters) {}
}
