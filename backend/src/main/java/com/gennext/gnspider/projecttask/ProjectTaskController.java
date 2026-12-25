package com.gennext.gnspider.projecttask;

import com.gennext.gnspider.auth.CurrentUser;

import com.gennext.gnspider.attendance.AttendanceXlsx;
import com.gennext.gnspider.employee.ProjectAccessController;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

/**
 * Project Management Tasks. Managers assign project tasks to employees; each employee sees only
 * their own tasks and records daily work or leave against them.
 */
@RestController
@RequestMapping("/api/project-tasks")
public class ProjectTaskController {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private static final List<String> PRIORITIES = List.of("Low", "Medium", "High");
    /** "Pending Approval": the employee says it is done; it is Completed only once the project manager approves. */
    private static final String PENDING = "Pending Approval";
    private static final List<String> STATUSES = List.of("Assigned", "In-Progress", PENDING, "Completed");
    private static final String OLE_START = "\u00D0\u00CF\u0011\u00E0";
    private static final int MAX_FILES = 5;
    private static final int MAX_FILE_MB = 10;
    /** Accepted file types; the type sent to the browser comes from here, never from the uploader. */
    private static final Map<String, String> FILE_TYPES = Map.of(
            "pdf", MediaType.APPLICATION_PDF_VALUE,
            "xls", "application/vnd.ms-excel",
            "xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    private static final String MANAGES_PROJECT =
            "FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(p.project_manager)), ', ', ',')) > 0";

    /** The task was given by this manager, or by a delivery manager on behalf of the project's managers. */
    private static final String GAVE_TASK =
            "FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(t.project_manager), ', ', ',')) > 0";

    /** The task's employee reports to this person (employee_details.reporting_manager holds the manager's name). */
    private static final String REPORTS_TO = """
            EXISTS (SELECT 1 FROM employee_details rd WHERE TRIM(rd.employee_id) = CONVERT(TRIM(t.employee_id) USING utf8mb4) COLLATE utf8mb4_general_ci
                    AND LOWER(TRIM(rd.reporting_manager)) = LOWER(TRIM(?)))""";

    /** Compares text across tables that use different collations. */
    private static String g(String sql) {
        return "CONVERT(LOWER(TRIM(" + sql + ")) USING utf8mb4) COLLATE utf8mb4_general_ci";
    }

    /**
     * A DSR entry belongs to a task when it is the same employee, the same project (by name or code) and the same task
     * name; the employee picks the task from their assigned tasks in the DSR form. Rejected entries do not count.
     */
    static final String DSR_OF_TASK = " FROM daily_status_report r WHERE " + g("r.employee_id") + " = " + g("t.employee_id")
            + " AND " + g("r.project_task") + " = " + g("t.task_name")
            + " AND (" + g("r.project") + " = " + g("COALESCE(NULLIF(TRIM(p.project_name), ''), t.project_name)")
            + " OR " + g("r.project") + " = " + g("COALESCE(NULLIF(TRIM(p.project_id), ''), t.project_code)") + ")"
            + " AND LOWER(TRIM(COALESCE(r.status, ''))) NOT LIKE 'rejected%'";

    private static final String TASK_SELECT = """
            SELECT t.id, t.project_ref AS projectRef,
                   COALESCE(NULLIF(TRIM(p.project_id), ''), t.project_code) AS projectId,
                   COALESCE(NULLIF(TRIM(p.project_name), ''), t.project_name) AS projectName,
                   p.project_scope AS projectFullName, p.project_manager AS projectManagers, p.project_status AS projectStatus,
                   NULLIF(DATE_FORMAT(p.project_start_date, '%Y-%m-%d'), '0000-00-00') AS projectStart,
                   NULLIF(DATE_FORMAT(p.project_end_date, '%Y-%m-%d'), '0000-00-00') AS projectEnd,
                   t.task_name AS task, t.description, t.employee_id AS employeeId, t.employee_name AS employeeName,
                   t.project_manager AS projectManager, t.priority, t.status, t.review_note AS reviewNote,
                   t.activity_type AS activityType, t.milestone, t.created_at AS createdAt,
                   t.activity_code AS activityCode, t.deliverable, t.resource_loading AS resourceLoading, t.finished_at AS finishedAt, t.closed_at AS closedAt, t.closed_by AS closedBy,
                   t.dm_status AS dmStatus, t.dm_request_note AS dmRequestNote, t.dm_requested_by AS dmRequestedBy,
                   DATE_FORMAT(t.dm_requested_at, '%Y-%m-%d %H:%i') AS dmRequestedAt, t.dm_note AS dmNote,
                   t.dm_reviewed_by AS dmReviewedBy, DATE_FORMAT(t.dm_reviewed_at, '%Y-%m-%d %H:%i') AS dmReviewedAt,
                   COALESCE((SELECT NULLIF(TRIM(u.name), '') FROM portal_users u WHERE u.employee_id = CONVERT(t.assigned_by USING utf8mb4) COLLATE utf8mb4_general_ci LIMIT 1), t.assigned_by) AS assignedBy,
                   (SELECT d.reporting_manager FROM employee_details d WHERE TRIM(d.employee_id) = CONVERT(TRIM(t.employee_id) USING utf8mb4) COLLATE utf8mb4_general_ci
                      AND NULLIF(TRIM(d.reporting_manager), '') IS NOT NULL ORDER BY d.id DESC LIMIT 1) AS reportingManager,
                   DATE_FORMAT(t.start_date, '%Y-%m-%d') AS startDate, DATE_FORMAT(t.due_date, '%Y-%m-%d') AS dueDate,
                   DATE_FORMAT(t.completed_on, '%Y-%m-%d') AS completedOn,
                   (SELECT COUNT(*) FROM project_task_logs l WHERE l.task_id = t.id AND l.entry_type = 'LEAVE') AS leaveDays,
            """
            // Hours and days include the DSR entries filed on the task.
            + " (SELECT COALESCE(SUM(l.hours), 0) FROM project_task_logs l WHERE l.task_id = t.id)"
            + " + (SELECT COALESCE(SUM(CAST(NULLIF(TRIM(r.work_hours), '') AS DECIMAL(10,2))), 0)" + DSR_OF_TASK + ") AS hours,"
            + " (SELECT COUNT(*) FROM project_task_logs l WHERE l.task_id = t.id AND l.entry_type = 'WORK')"
            + " + (SELECT COUNT(DISTINCT DATE(r.date))" + DSR_OF_TASK + ") AS daysWorked,"
            + " (SELECT COUNT(*)" + DSR_OF_TASK + ") AS dsrCount,"
            + " (SELECT COUNT(*)" + DSR_OF_TASK + " AND LOWER(TRIM(COALESCE(r.status, ''))) NOT LIKE 'approved%') AS dsrPending"
            + " FROM project_tasks t LEFT JOIN projects p ON p.id = t.project_ref ";

    private static final String LOG_SELECT = """
            SELECT l.id, l.task_id AS taskId, DATE_FORMAT(l.log_date, '%Y-%m-%d') AS date, l.entry_type AS type,
                   l.hours, l.summary, l.support_type AS supportType, t.project_ref AS projectRef,
                   l.review_status AS reviewStatus, l.review_note AS reviewNote, l.reviewed_by AS reviewedBy,
                   COALESCE(NULLIF(TRIM(p.project_id), ''), t.project_code) AS projectId,
                   COALESCE(NULLIF(TRIM(p.project_name), ''), t.project_name) AS projectName,
                   t.task_name AS task, t.description, t.priority, t.status AS taskStatus, t.employee_id AS employeeId,
                   DATE_FORMAT(t.start_date, '%Y-%m-%d') AS startDate, DATE_FORMAT(t.due_date, '%Y-%m-%d') AS dueDate,
                   t.employee_name AS employeeName, t.project_manager AS projectManager,
                   t.milestone, t.activity_type AS activityType,
                   COALESCE((SELECT NULLIF(TRIM(u.name), '') FROM portal_users u WHERE u.employee_id = CONVERT(t.assigned_by USING utf8mb4) COLLATE utf8mb4_general_ci LIMIT 1), t.assigned_by) AS assignedBy,
                   (SELECT d.reporting_manager FROM employee_details d WHERE TRIM(d.employee_id) = CONVERT(TRIM(t.employee_id) USING utf8mb4) COLLATE utf8mb4_general_ci
                      AND NULLIF(TRIM(d.reporting_manager), '') IS NOT NULL ORDER BY d.id DESC LIMIT 1) AS reportingManager
            FROM project_task_logs l JOIN project_tasks t ON t.id = l.task_id
            LEFT JOIN projects p ON p.id = t.project_ref
            """;

    private static final String FILE_FROM = """
             FROM project_task_files f JOIN project_task_logs l ON l.id = f.log_id
            JOIN project_tasks t ON t.id = l.task_id LEFT JOIN projects p ON p.id = t.project_ref
            """;

    private final JdbcTemplate jdbc;

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final DateTimeFormatter CREATED = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
    /** From this time (IST) a new task can no longer start today: it has to start the next morning or later. */
    private final LocalTime nightCutoff;

    public ProjectTaskController(JdbcTemplate jdbc, @Value("${project-tasks.night-cutoff:19:00}") String nightCutoff) {
        this.jdbc = jdbc;
        this.nightCutoff = LocalTime.parse(nightCutoff);
    }

    /** One task for one employee, so a team can share a task or each get their own. */
    public record AssignItem(String employeeId, String task, String description, String priority,
            String startDate, String dueDate) {}
    /** activityType: "Milestone" (inside one milestone's dates) or "Project" (inside the project's dates). */
    /** projectManager: who the task is given on behalf of (one of the project's managers); empty = the usual default. */
    public record CreateRequest(Integer projectRef, String activityType, String milestone, List<AssignItem> items, String projectManager,
            String deliverable, String resourceLoading) {}
    public record UpdateRequest(String task, String description, String priority, String startDate,
            String dueDate, String status) {}
    public record StatusRequest(String status) {}
    public record ReviewRequest(String reason) {}
    public record NoteRequest(String note) {}
    public record LogRequest(String date, String type, BigDecimal hours, String summary, String supportType,
            Boolean completed, List<Long> removeFiles) {}
    public record ExportRequest(List<Long> ids) {}

    /* ======================= Assigning (managers) ======================= */

    /** Projects this manager can assign, the tasks already planned in them, and the people who can be picked. */
    @GetMapping("/options")
    public Map<String, Object> options(Authentication auth) {
        if (!hasRole(auth, "ROLE_HR")) requireManagerRole(auth);
        boolean all = viewsEverything(auth);
        String where = all ? "" : " WHERE " + MANAGES_PROJECT;
        Object[] args = all ? new Object[0] : new Object[] { currentName(auth) };
        // Each manager picks their own team, so "no team yet" is counted per manager.
        String mine = all ? "" : " AND " + GAVE_TASK;
        List<Map<String, Object>> projects = jdbc.queryForList("""
                SELECT p.id, p.project_id AS projectId, p.project_name AS projectName, p.project_scope AS fullName,
                       p.project_manager AS projectManager, p.milestones AS milestonesJson, p.project_status AS status,
                       -- Who assigned the project (created it), by name; created_by holds their employee ID.
                       COALESCE((SELECT NULLIF(TRIM(u.name), '') FROM portal_users u
                                 WHERE u.employee_id = CONVERT(TRIM(p.created_by) USING utf8mb4) COLLATE utf8mb4_general_ci LIMIT 1),
                                NULLIF(TRIM(p.created_by), '')) AS assignedBy,
                       p.milestone_number AS milestoneNumbers, p.milestones_start_date AS milestoneStarts,
                       p.milestones_end_date AS milestoneEnds,
                       NULLIF(DATE_FORMAT(p.project_start_date, '%Y-%m-%d'), '0000-00-00') AS startDate,
                       NULLIF(DATE_FORMAT(p.project_end_date, '%Y-%m-%d'), '0000-00-00') AS endDate,
                       (SELECT COUNT(*) FROM project_tasks t WHERE t.project_ref = p.id""" + mine + """
                       ) AS taskCount
                FROM projects p
                """ + where + " ORDER BY p.id DESC", all ? args : new Object[] { args[0], args[0] });
        // Each project's milestones as the delivery manager planned them. A project manager sees only the
        // milestones given to them (or ones with no manager named); admins and delivery managers see all.
        String me = currentName(auth);
        for (Map<String, Object> project : projects) {
            List<Map<String, Object>> list = milestoneList(string(project.get("milestonesJson")), string(project.remove("milestoneNumbers")),
                    string(project.remove("milestoneStarts")), string(project.remove("milestoneEnds")));
            project.put("milestoneList", all ? list : list.stream().filter(m -> visibleTo(m, me)).toList());
        }
        // A closed project takes no new tasks.
        projects = new ArrayList<>(projects);
        projects.removeIf(project -> ProjectAccessController.isClosed(project.get("status")));
        List<Map<String, Object>> activities = jdbc.queryForList("""
                SELECT p.id AS projectRef, TRIM(pa.activity) AS name,
                       NULLIF(DATE_FORMAT(MIN(pa.start_date), '%Y-%m-%d'), '0000-00-00') AS startDate,
                       NULLIF(DATE_FORMAT(MAX(pa.end_date), '%Y-%m-%d'), '0000-00-00') AS endDate
                FROM projects p JOIN project_activities pa
                  ON TRIM(pa.project_id) = TRIM(p.project_id) AND NULLIF(TRIM(pa.activity), '') IS NOT NULL
                """ + where + " GROUP BY p.id, TRIM(pa.activity) ORDER BY p.id, MIN(pa.id)", args);
        List<Map<String, Object>> employees = jdbc.queryForList("""
                SELECT u.employee_id AS employeeId, u.name AS employeeName, u.designation
                FROM portal_users u
                WHERE NULLIF(TRIM(u.name), '') IS NOT NULL AND EXISTS (SELECT 1 FROM portal_user_roles r
                      WHERE r.employee_id = u.employee_id AND UPPER(TRIM(r.role)) = 'EMPLOYEE')
                ORDER BY u.name, u.employee_id
                """);
        // The form shows the same rule the server checks: after the cutoff, tasks start tomorrow.
        return Map.of("projects", projects, "activities", activities, "employees", employees,
                "nightCutoff", nightCutoff.toString(), "serverNow", java.time.LocalDateTime.now(IST).withNano(0).toString());
    }

    @PostMapping
    @Transactional
    public Map<String, Object> create(@RequestBody CreateRequest body, Authentication auth) {
        requireManagerRole(auth);
        if (body.projectRef() == null) throw bad("Select a project.");
        List<Map<String, Object>> found = jdbc.queryForList("""
                SELECT project_id AS projectId, project_name AS projectName, project_manager AS projectManager, milestones,
                       milestone_number AS milestoneNumbers, milestones_start_date AS milestoneStarts, milestones_end_date AS milestoneEnds,
                       NULLIF(DATE_FORMAT(project_start_date, '%Y-%m-%d'), '0000-00-00') AS startDate,
                       NULLIF(DATE_FORMAT(project_end_date, '%Y-%m-%d'), '0000-00-00') AS endDate
                FROM projects WHERE id = ?
                """, body.projectRef());
        if (found.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found.");
        Map<String, Object> project = found.get(0);
        if (!seesEverything(auth) && !manages(currentName(auth), project.get("projectManager"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can assign tasks only in projects you manage.");
        }

        if (body.items() == null || body.items().isEmpty()) throw bad("Select at least one employee.");

        // The task must fit inside the dates the delivery manager planned: the milestone's, or else the project's.
        boolean milestoneActivity = !"Project".equalsIgnoreCase(string(body.activityType()));
        String milestone = string(body.milestone());
        LocalDate windowStart;
        LocalDate windowEnd;
        String windowName;
        if (milestoneActivity) {
            if (milestone.isEmpty()) throw bad("Select a milestone, or choose Project activity.");
            String wanted = milestone;
            Map<String, Object> planned = milestoneList(string(project.get("milestones")), string(project.get("milestoneNumbers")),
                    string(project.get("milestoneStarts")), string(project.get("milestoneEnds"))).stream()
                    .filter(m -> wanted.equals(m.get("name"))).findFirst().orElse(null);
            if (planned == null) throw bad("Milestone \"" + milestone + "\" is not part of this project.");
            if (!seesEverything(auth) && !visibleTo(planned, currentName(auth))) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Milestone " + milestone + " is assigned to another project manager.");
            }
            // A milestone without dates uses the project's dates.
            windowStart = optionalDate(string(planned.get("startDate")));
            windowEnd = optionalDate(string(planned.get("endDate")));
            if (windowStart == null) windowStart = optionalDate(string(project.get("startDate")));
            if (windowEnd == null) windowEnd = optionalDate(string(project.get("endDate")));
            windowName = "milestone " + milestone;
        } else {
            milestone = "";
            windowStart = optionalDate(string(project.get("startDate")));
            windowEnd = optionalDate(string(project.get("endDate")));
            windowName = "project";
        }
        // A task created at night cannot start that same day; it starts the next morning or later.
        java.time.LocalDateTime now = java.time.LocalDateTime.now(IST);
        boolean night = !now.toLocalTime().isBefore(nightCutoff);

        // The employee sees who gave the task; admins and delivery managers assign on the project managers' behalf.
        String projectManagers = string(project.get("projectManager"));
        String manager = seesEverything(auth) && !projectManagers.isEmpty() ? projectManagers : currentName(auth);
        // The person assigning picks which of the project's managers the task belongs to; it must be one of them.
        String chosen = string(body.projectManager()).trim();
        if (!chosen.isEmpty()) {
            manager = ProjectAccessController.managerNames(projectManagers).stream().filter(chosen::equalsIgnoreCase).findFirst()
                    .orElseThrow(() -> bad(chosen + " is not a project manager of this project."));
        }
        String deliverable = optional(body.deliverable(), "Deliverable", 500);
        // How much of the person's time the milestone activity takes, as in the execution plan.
        String resourceLoading = string(body.resourceLoading()).trim();
        if (!resourceLoading.isEmpty() && !List.of("25%", "50%", "75%", "100%").contains(resourceLoading)) throw bad("Choose a resource loading of 25%, 50%, 75% or 100%.");
        // Activity IDs follow the execution plan: PROJECT-M1-001, numbered within the milestone (P for project activity).
        String milestoneNo = milestone.contains(" - ") ? milestone.substring(0, milestone.indexOf(" - ")).trim() : milestone.trim();
        if (milestoneNo.isEmpty()) milestoneNo = "P";
        String codePrefix = string(project.get("projectId")).trim();
        codePrefix = (codePrefix.isEmpty() ? "TASK" : codePrefix) + "-" + milestoneNo.replaceAll("\\s+", "") + "-";
        List<String> alreadyAssigned = new ArrayList<>();
        for (AssignItem item : body.items()) {
            String employeeId = string(item.employeeId());
            List<String> names = jdbc.queryForList("""
                    SELECT u.name FROM portal_users u WHERE u.employee_id = ? AND EXISTS (SELECT 1 FROM portal_user_roles r
                        WHERE r.employee_id = u.employee_id AND UPPER(TRIM(r.role)) = 'EMPLOYEE')
                    """, String.class, employeeId);
            if (names.isEmpty()) throw bad("Employee " + employeeId + " was not found.");
            String name = names.get(0);
            String task = text(item.task(), "Project task for " + name, 255);
            LocalDate start = date(item.startDate(), "start date for " + name);
            LocalDate due = date(item.dueDate(), "completion date for " + name);
            if (due.isBefore(start)) throw bad("The completion date for " + name + " cannot be before the start date.");
            if (night && start.equals(now.toLocalDate())) {
                throw bad("It is after " + nightCutoff + " IST, so a task created now cannot start today. Start it tomorrow ("
                        + now.toLocalDate().plusDays(1) + ") or later.");
            }
            if (windowStart != null && start.isBefore(windowStart)) throw bad("The task for " + name + " starts before the " + windowName + " (" + windowStart + ").");
            if (windowEnd != null && due.isAfter(windowEnd)) throw bad("The task for " + name + " ends after the " + windowName + " (" + windowEnd + ").");
            Integer open = jdbc.queryForObject("""
                    SELECT COUNT(*) FROM project_tasks WHERE project_ref = ? AND employee_id = ?
                      AND LOWER(task_name) = LOWER(?) AND assigned_by = ? AND status <> 'Completed'
                    """, Integer.class, body.projectRef(), employeeId, task, auth.getName());
            if (open != null && open > 0) {
                alreadyAssigned.add(name + " (" + task + ")");
                continue;
            }
            Integer used = jdbc.queryForObject("SELECT COUNT(*) FROM project_tasks WHERE project_ref = ? AND activity_code LIKE ?",
                    Integer.class, body.projectRef(), codePrefix + "%");
            String code = codePrefix + String.format("%03d", (used == null ? 0 : used) + 1);
            jdbc.update("""
                    INSERT INTO project_tasks (project_ref, project_code, project_name, task_name, description, employee_id,
                        employee_name, project_manager, assigned_by, priority, start_date, due_date, activity_type, milestone,
                        activity_code, deliverable, resource_loading)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, body.projectRef(), project.get("projectId"), project.get("projectName"), task,
                    optional(item.description(), "Description", 2000), employeeId, name, manager, auth.getName(),
                    choice(item.priority(), PRIORITIES, "Medium", "priority"), start.toString(), due.toString(),
                    milestoneActivity ? "Milestone" : "Project", milestone.isEmpty() ? null : milestone, code, deliverable,
                    resourceLoading.isEmpty() ? null : resourceLoading);
            // The employee sees the new task in a popup at their next login.
            if (!employeeId.equalsIgnoreCase(auth.getName())) {
                com.gennext.gnspider.notification.LoginPopups.toEmployee(jdbc, employeeId, "New task: " + task,
                        currentName(auth) + " gave you \"" + task + "\" on project " + string(project.get("projectId")) + " · "
                                + string(project.get("projectName")) + (milestone.isEmpty() ? "" : ", milestone " + milestone)
                                + ". " + start + " to " + due + ".",
                        "/project-tracking");
            }
        }
        // Throwing rolls the whole request back, so the manager never ends up with half a team.
        if (!alreadyAssigned.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "You already gave this task to " + String.join(", ", alreadyAssigned) + ". Nothing was saved.");
        }
        return Map.of("created", body.items().size());
    }

    @PutMapping("/{id}")
    @Transactional
    public Map<String, Object> update(@PathVariable long id, @RequestBody UpdateRequest body, Authentication auth) {
        Map<String, Object> task = managedTask(id, auth);
        LocalDate start = date(body.startDate(), "start date");
        LocalDate due = date(body.dueDate(), "completion date");
        if (due.isBefore(start)) throw bad("The completion date cannot be before the start date.");
        Integer earlier = jdbc.queryForObject("SELECT COUNT(*) FROM project_task_logs WHERE task_id = ? AND log_date < ?",
                Integer.class, id, start.toString());
        if (earlier != null && earlier > 0) throw bad("The employee already has entries before this start date.");
        jdbc.update("""
                UPDATE project_tasks SET task_name = ?, description = ?, priority = ?, start_date = ?, due_date = ? WHERE id = ?
                """, text(body.task(), "Project task", 255), optional(body.description(), "Description", 2000),
                choice(body.priority(), PRIORITIES, "Medium", "priority"), start.toString(), due.toString(), id);
        String status = string(task.get("status"));
        String next = choice(body.status(), STATUSES, status, "status");
        // Completing goes through the delivery manager: Pending Approval -> delivery manager -> Close task.
        if (next.equals("Completed") && !status.equals("Completed") && !"Approved".equals(string(task.get("dmStatus")))) {
            throw bad("A task is completed only after the delivery manager approves it. Use Send to delivery manager.");
        }
        setStatus(id, status, next, today());
        return task(id, auth);
    }

    @DeleteMapping("/{id}")
    @Transactional
    public void delete(@PathVariable long id, Authentication auth) {
        Map<String, Object> task = managedTask(id, auth);
        Integer logs = jdbc.queryForObject("SELECT COUNT(*) FROM project_task_logs WHERE task_id = ?", Integer.class, id);
        Object dsr = task.get("dsrCount");
        if ((logs != null && logs > 0) || (dsr instanceof Number n && n.longValue() > 0)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "The employee has already recorded work on this task, so it cannot be deleted. Mark it completed instead.");
        }
        jdbc.update("DELETE FROM project_tasks WHERE id = ?", id);
    }

    /* ======================= Viewing ======================= */

    @GetMapping
    public List<Map<String, Object>> tasks(Authentication auth) {
        Scope scope = scope(auth);
        List<Map<String, Object>> rows = jdbc.queryForList(
                TASK_SELECT + " WHERE " + scope.sql() + " ORDER BY t.project_ref DESC, t.due_date, t.id", scope.args());
        String name = currentName(auth);
        rows.forEach(row -> decorate(row, auth, name));
        return rows;
    }

    @PutMapping("/{id}/status")
    @Transactional
    public Map<String, Object> changeStatus(@PathVariable long id, @RequestBody StatusRequest body, Authentication auth) {
        Map<String, Object> task = ownTask(id, auth);
        String status = choice(body.status(), STATUSES, "", "status");
        if (status.isEmpty()) throw bad("Choose a status.");
        if ("Completed".equals(task.get("status"))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Your project manager has approved this task, so it cannot be changed.");
        }
        // An employee only asks for completion; the project manager approves it.
        if (status.equals("Completed")) status = PENDING;
        if (status.equals(PENDING) && ((Number) task.get("daysWorked")).longValue() == 0) {
            throw bad("Tell your manager what you did before completing this task.");
        }
        String dm = string(task.get("dmStatus"));
        if (!status.equals(PENDING) && (dm.equals("Requested") || dm.equals("Approved"))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Your project manager already sent this to the delivery manager, so it cannot be withdrawn.");
        }
        setStatus(id, string(task.get("status")), status, today());
        if (!status.equals(PENDING)) jdbc.update("UPDATE project_tasks SET " + CLEAR_DM + " WHERE id = ?", id);
        return task(id, auth);
    }

    /** The project manager accepts the employee's work: only now does the task count as Completed. */
    @PutMapping("/{id}/approve")
    @Transactional
    public Map<String, Object> approve(@PathVariable long id, Authentication auth) {
        Map<String, Object> task = reviewableTask(id, auth);
        if (!PENDING.equals(task.get("status"))) throw bad("Only a task waiting for approval can be approved.");
        // The task is closed only after the delivery manager has approved the completion.
        if (!"Approved".equals(string(task.get("dmStatus")))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Send this task to the delivery manager first. "
                    + "You can close it after the delivery manager approves the completion.");
        }
        setStatus(id, PENDING, "Completed", today());
        jdbc.update("UPDATE project_tasks SET review_note = NULL, closed_by = ? WHERE id = ?", currentName(auth), id);
        jdbc.update("""
                UPDATE project_task_logs SET review_status = 'Approved', review_note = NULL, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP
                WHERE task_id = ? AND (review_status IS NULL OR review_status = 'Pending')
                """, currentName(auth), id);
        // The same approval covers the employee's DSR entries on this project during the task, still waiting for review.
        int dsrApproved = jdbc.update("""
                UPDATE daily_status_report r SET r.status = 'Approved', r.reject_reason = NULL
                WHERE TRIM(r.employee_id) = TRIM(?)
                  AND LOWER(TRIM(r.project)) IN (LOWER(TRIM(?)), LOWER(TRIM(?)))
                  AND r.date >= ? AND r.date <= ?
                  AND LOWER(TRIM(COALESCE(r.status, ''))) NOT LIKE 'approved%'
                  AND LOWER(TRIM(COALESCE(r.status, ''))) NOT LIKE 'rejected%'
                """, string(task.get("employeeId")), string(task.get("projectName")), string(task.get("projectId")),
                string(task.get("startDate")).isEmpty() ? "1900-01-01" : string(task.get("startDate")), today().toString());
        // When the last open task of the project is approved, the project is closed. Its details stay in the database.
        Object projectRef = task.get("projectRef");
        Integer stillOpen = jdbc.queryForObject(
                "SELECT COUNT(*) FROM project_tasks WHERE project_ref = ? AND status <> 'Completed'", Integer.class, projectRef);
        boolean projectClosed = stillOpen != null && stillOpen == 0 && jdbc.update("""
                UPDATE projects SET project_status = 'Closed', closed_on = ?
                WHERE id = ? AND LOWER(TRIM(COALESCE(project_status, ''))) NOT IN ('closed', 'completed')
                """, today().toString(), projectRef) > 0;
        Map<String, Object> approved = task(id, auth);
        approved.put("status", "Completed");
        approved.put("dsrApproved", dsrApproved);
        approved.put("projectClosed", projectClosed);
        return approved;
    }

    /**
     * The project manager (or the employee's reporting manager) approves the DSR entries the employee filed on this
     * task. They are approved in DSR and DSR Summary at the same time.
     */
    @PutMapping("/{id}/approve-dsr")
    @Transactional
    public Map<String, Object> approveDsr(@PathVariable long id, Authentication auth) {
        reviewableTask(id, auth);
        int approved = jdbc.update("UPDATE daily_status_report r SET r.status = 'Approved', r.reject_reason = NULL WHERE r.id IN ("
                + "SELECT id FROM (SELECT r.id" + DSR_OF_TASK.replace(" FROM daily_status_report r WHERE ", " FROM daily_status_report r, project_tasks t LEFT JOIN projects p ON p.id = t.project_ref WHERE t.id = ? AND ")
                + " AND LOWER(TRIM(COALESCE(r.status, ''))) NOT LIKE 'approved%') pending)", id);
        Map<String, Object> task = task(id, auth);
        task.put("dsrApproved", approved);
        return task;
    }

    /** The project manager sends the work back; the employee sees the reason and continues. */
    @PutMapping("/{id}/reject")
    @Transactional
    public Map<String, Object> reject(@PathVariable long id, @RequestBody(required = false) ReviewRequest body, Authentication auth) {
        Map<String, Object> task = reviewableTask(id, auth);
        if (!PENDING.equals(task.get("status"))) throw bad("Only a task waiting for approval can be sent back.");
        String reason = body == null ? "" : string(body.reason()).trim();
        if (reason.isEmpty()) throw bad("Tell the employee what still needs to be done.");
        if ("Requested".equals(string(task.get("dmStatus")))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "The delivery manager is reviewing this task. Wait for their answer first.");
        }
        setStatus(id, PENDING, "In-Progress", today());
        jdbc.update("UPDATE project_tasks SET review_note = ?, " + CLEAR_DM + " WHERE id = ?", text(reason, "Reason", 500), id);
        return task(id, auth);
    }

    /* ======================= Delivery manager sign-off ======================= */

    private static final String CLEAR_DM = "dm_status = NULL, dm_request_note = NULL, dm_requested_by = NULL, dm_requested_at = NULL, "
            + "dm_note = NULL, dm_reviewed_by = NULL, dm_reviewed_at = NULL";

    /** The project manager tells the delivery manager the employee's task is complete, with an optional message. */
    @PutMapping("/{id}/request-dm")
    @Transactional
    public Map<String, Object> requestDeliveryManager(@PathVariable long id, @RequestBody(required = false) NoteRequest body, Authentication auth) {
        Map<String, Object> task = reviewableTask(id, auth);
        if (!PENDING.equals(task.get("status"))) throw bad("The employee has to finish the task first.");
        String dm = string(task.get("dmStatus"));
        if (dm.equals("Requested")) throw new ResponseStatusException(HttpStatus.CONFLICT, "Already sent to the delivery manager.");
        if (dm.equals("Approved")) throw new ResponseStatusException(HttpStatus.CONFLICT, "The delivery manager already approved it. Close the task.");
        jdbc.update("UPDATE project_tasks SET dm_status = 'Requested', dm_request_note = ?, dm_requested_by = ?, dm_requested_at = CURRENT_TIMESTAMP, "
                + "dm_note = NULL, dm_reviewed_by = NULL, dm_reviewed_at = NULL WHERE id = ?",
                optional(body == null ? null : body.note(), "Message", 500), currentName(auth), id);
        return task(id, auth);
    }

    /** The delivery manager confirms the completion; the project manager can then close the task. */
    @PutMapping("/{id}/dm-approve")
    @Transactional
    public Map<String, Object> deliveryManagerApprove(@PathVariable long id, @RequestBody(required = false) NoteRequest body, Authentication auth) {
        deliveryManagerTask(id, auth);
        jdbc.update("UPDATE project_tasks SET dm_status = 'Approved', dm_note = ?, dm_reviewed_by = ?, dm_reviewed_at = CURRENT_TIMESTAMP WHERE id = ?",
                optional(body == null ? null : body.note(), "Message", 500), currentName(auth), id);
        return task(id, auth);
    }

    /** The delivery manager says it is not complete yet, and why; it goes back to the project manager. */
    @PutMapping("/{id}/dm-reject")
    @Transactional
    public Map<String, Object> deliveryManagerReject(@PathVariable long id, @RequestBody(required = false) NoteRequest body, Authentication auth) {
        deliveryManagerTask(id, auth);
        String note = body == null ? "" : string(body.note()).trim();
        if (note.isEmpty()) throw bad("Tell the project manager what is not completed.");
        jdbc.update("UPDATE project_tasks SET dm_status = 'Rejected', dm_note = ?, dm_reviewed_by = ?, dm_reviewed_at = CURRENT_TIMESTAMP WHERE id = ?",
                text(note, "Message", 500), currentName(auth), id);
        return task(id, auth);
    }

    /** Delivery managers (and admins) review completions the project manager sent them, never their own task. */
    private Map<String, Object> deliveryManagerTask(long id, Authentication auth) {
        if (!hasRole(auth, "ROLE_MANAGER") && !hasRole(auth, "ROLE_ADMIN")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only a delivery manager can approve a project completion.");
        }
        Map<String, Object> task = task(id, auth);
        if (Boolean.TRUE.equals(task.get("mine"))) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You cannot review your own task.");
        if (!"Requested".equals(string(task.get("dmStatus")))) throw bad("The project manager has not sent this task for approval.");
        return task;
    }

    /* ======================= Tracking ======================= */

    /**
     * Daily Status Report entries, so Project Tracking shows DSR work next to task updates. Same visibility as the
     * tracker: admins and delivery managers see all; managers see their projects, their direct reports and their own;
     * employees see their own. Each entry is matched to its project by name.
     */
    @GetMapping("/dsr-entries")
    public List<Map<String, Object>> dsrEntries(Authentication auth) {
        String where;
        Object[] args;
        if (viewsEverything(auth)) {
            where = "1 = 1";
            args = new Object[0];
        } else if (managerRole(auth)) {
            String name = currentName(auth);
            where = """
                    (TRIM(r.employee_id) = TRIM(?) OR LOWER(TRIM(r.reporting_manager)) = LOWER(TRIM(?))
                     OR EXISTS (SELECT 1 FROM projects p WHERE LOWER(TRIM(p.project_name)) = CONVERT(LOWER(TRIM(r.project)) USING utf8mb4) COLLATE utf8mb4_general_ci
                               """ + " AND " + MANAGES_PROJECT + "))";
            args = new Object[] { auth.getName(), name, name };
        } else {
            where = "TRIM(r.employee_id) = TRIM(?)";
            args = new Object[] { auth.getName() };
        }
        List<Map<String, Object>> rows = jdbc.queryForList("""
                SELECT r.id, TRIM(r.employee_id) AS employeeId, r.employee_name AS employeeName,
                       DATE_FORMAT(r.date, '%Y-%m-%d') AS date, TRIM(r.project) AS projectName,
                       r.project_task AS task, r.project_task_summry AS summary, r.work_hours AS hours,
                       r.status, r.reporting_manager AS reportingManager, r.support_type AS supportType
                FROM daily_status_report r
                WHERE r.date IS NOT NULL""" + " AND " + where + " ORDER BY r.date DESC, r.id DESC LIMIT 5000", args);
        // The project of each entry, matched by name in memory: the projects table is small, and looking it up per
        // row in SQL made this list take about 20 seconds.
        Map<String, Map<String, Object>> byName = new HashMap<>();
        jdbc.queryForList("""
                SELECT p.id AS projectRef, p.project_id AS projectId, p.project_manager AS projectManager, p.project_type AS projectType,
                       COALESCE((SELECT NULLIF(TRIM(u.name), '') FROM portal_users u
                                 WHERE u.employee_id = CONVERT(p.created_by USING utf8mb4) COLLATE utf8mb4_general_ci LIMIT 1),
                                p.project_manager) AS assignedBy,
                       LOWER(TRIM(p.project_name)) AS nameKey
                FROM projects p WHERE NULLIF(TRIM(p.project_name), '') IS NOT NULL ORDER BY p.id DESC
                """).forEach(project -> byName.putIfAbsent(string(project.remove("nameKey")), project));
        for (Map<String, Object> row : rows) {
            Map<String, Object> project = byName.get(string(row.get("projectName")).trim().toLowerCase(java.util.Locale.ROOT));
            row.put("projectRef", project == null ? null : project.get("projectRef"));
            row.put("projectId", project == null ? null : project.get("projectId"));
            row.put("projectManager", project == null ? null : project.get("projectManager"));
            row.put("assignedBy", project == null ? null : project.get("assignedBy"));
            row.put("projectType", project == null ? null : project.get("projectType"));
        }
        return rows;
    }

    @GetMapping("/logs")
    public List<Map<String, Object>> logs(Authentication auth) {
        Scope scope = scope(auth);
        List<Map<String, Object>> rows = jdbc.queryForList(
                LOG_SELECT + " WHERE " + scope.sql() + " ORDER BY l.log_date DESC, l.id DESC", scope.args());
        Map<Object, List<Map<String, Object>>> files = new HashMap<>();
        jdbc.queryForList("SELECT f.log_id AS logId, f.id, f.file_name AS name, f.file_size AS size" + FILE_FROM
                + " WHERE " + scope.sql() + " ORDER BY f.id", scope.args())
                .forEach(file -> files.computeIfAbsent(file.remove("logId"), key -> new ArrayList<>()).add(file));
        String me = currentName(auth);
        rows.forEach(row -> {
            row.put("mine", auth.getName().equalsIgnoreCase(string(row.get("employeeId"))));
            row.put("canApprove", canReviewEntry(row, auth, me));
            row.put("files", files.getOrDefault(row.get("id"), List.of()));
        });
        return rows;
    }

    /** The employee's reporting manager, the project manager who gave the task, and admins review an entry; never its author. */
    private boolean canReviewEntry(Map<String, Object> row, Authentication auth, String me) {
        if (auth.getName().equalsIgnoreCase(string(row.get("employeeId")))) return false;
        return seesEverything(auth) || (!me.isBlank() && me.trim().equalsIgnoreCase(string(row.get("reportingManager")).trim()))
                || (managerRole(auth) && manages(me, row.get("projectManager")));
    }

    private Map<String, Object> reviewableEntry(long logId, Authentication auth) {
        Scope scope = scope(auth);
        List<Object> args = new ArrayList<>();
        args.add(logId);
        args.addAll(Arrays.asList(scope.args()));
        Map<String, Object> entry = jdbc.queryForList(LOG_SELECT + " WHERE l.id = ? AND " + scope.sql(), args.toArray()).stream()
                .findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Entry not found."));
        if (!canReviewEntry(entry, auth, currentName(auth))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the employee's reporting manager or project manager can review this entry.");
        }
        return entry;
    }

    /** The reporting manager accepts a daily update. The employee's DSR for that project and day is approved with it. */
    @PutMapping("/logs/{logId}/approve")
    @Transactional
    public Map<String, Object> approveEntry(@PathVariable long logId, Authentication auth) {
        Map<String, Object> entry = reviewableEntry(logId, auth);
        jdbc.update("UPDATE project_task_logs SET review_status = 'Approved', review_note = NULL, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?",
                currentName(auth), logId);
        int dsr = jdbc.update("""
                UPDATE daily_status_report r SET r.status = 'Approved', r.reject_reason = NULL
                WHERE TRIM(r.employee_id) = TRIM(?) AND r.date = ?
                  AND LOWER(TRIM(r.project)) IN (LOWER(TRIM(?)), LOWER(TRIM(?)))
                  AND LOWER(TRIM(COALESCE(r.status, ''))) NOT LIKE 'approved%'
                  AND LOWER(TRIM(COALESCE(r.status, ''))) NOT LIKE 'rejected%'
                """, string(entry.get("employeeId")), string(entry.get("date")), string(entry.get("projectName")), string(entry.get("projectId")));
        return Map.of("id", logId, "reviewStatus", "Approved", "dsrApproved", dsr);
    }

    /** The reporting manager sends a daily update back with a reason; the employee corrects it and it is reviewed again. */
    @PutMapping("/logs/{logId}/reject")
    @Transactional
    public Map<String, Object> rejectEntry(@PathVariable long logId, @RequestBody(required = false) ReviewRequest body, Authentication auth) {
        reviewableEntry(logId, auth);
        String reason = body == null ? "" : string(body.reason()).trim();
        if (reason.isEmpty()) throw bad("Tell the employee what to correct.");
        jdbc.update("UPDATE project_task_logs SET review_status = 'Rejected', review_note = ?, reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ?",
                text(reason, "Reason", 500), currentName(auth), logId);
        return Map.of("id", logId, "reviewStatus", "Rejected");
    }

    /** An entry and its files are sent together, so either both are saved or neither is. */
    @PostMapping(value = "/{id}/logs", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional
    public Map<String, Object> addLog(@PathVariable long id, @RequestPart("entry") LogRequest body,
            @RequestPart(name = "files", required = false) List<MultipartFile> files, Authentication auth) {
        saveLog(ownTask(id, auth), null, body, files, auth);
        return task(id, auth);
    }

    @PutMapping(value = "/logs/{logId}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional
    public Map<String, Object> updateLog(@PathVariable long logId, @RequestPart("entry") LogRequest body,
            @RequestPart(name = "files", required = false) List<MultipartFile> files, Authentication auth) {
        long id = taskOf(logId);
        saveLog(ownTask(id, auth), logId, body, files, auth);
        return task(id, auth);
    }

    /** A file can be opened by whoever can see the entry it belongs to. */
    @GetMapping("/files/{fileId}")
    public ResponseEntity<byte[]> file(@PathVariable long fileId, Authentication auth) {
        Scope scope = scope(auth);
        List<Object> args = new ArrayList<>();
        args.add(fileId);
        args.addAll(Arrays.asList(scope.args()));
        Map<String, Object> file = jdbc.queryForList("SELECT f.file_name AS name, f.file_data AS data" + FILE_FROM
                + " WHERE f.id = ? AND " + scope.sql(), args.toArray()).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "File not found."));
        String name = string(file.get("name"));
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType(FILE_TYPES.get(extension(name))));
        headers.setContentDisposition(ContentDisposition.attachment().filename(name, StandardCharsets.UTF_8).build());
        return ResponseEntity.ok().headers(headers).body((byte[]) file.get("data"));
    }

    @DeleteMapping("/logs/{logId}")
    @Transactional
    public void deleteLog(@PathVariable long logId, Authentication auth) {
        requireOpen(ownTask(taskOf(logId), auth));
        requireNotApproved(logId);
        jdbc.update("DELETE FROM project_task_logs WHERE id = ?", logId);
    }

    /** Excel of the rows on screen: the daily entries plus a per-project summary of them. */
    @PostMapping("/logs/export")
    public ResponseEntity<byte[]> export(@RequestBody ExportRequest body, Authentication auth) {
        Set<Long> wanted = new HashSet<>(body.ids() == null ? List.of() : body.ids());
        List<Map<String, Object>> entries = logs(auth).stream()
                .filter(row -> wanted.contains(((Number) row.get("id")).longValue())).toList();
        if (entries.isEmpty()) throw bad("There are no entries to download.");

        List<List<Object>> daily = new ArrayList<>();
        Map<Object, ProjectTotals> totals = new LinkedHashMap<>();
        for (Map<String, Object> row : entries) {
            boolean leave = "LEAVE".equals(row.get("type"));
            BigDecimal hours = (BigDecimal) row.get("hours");
            daily.add(Arrays.asList(row.get("date"), row.get("projectId"), row.get("projectName"), row.get("task"),
                    row.get("description"), row.get("employeeId"), row.get("employeeName"), row.get("projectManager"),
                    row.get("startDate"), row.get("dueDate"), leave ? "Leave" : "Work",
                    row.get("summary"), row.get("supportType"), row.get("priority"), hours, row.get("taskStatus"),
                    ((List<?>) row.get("files")).stream().map(file -> string(((Map<?, ?>) file).get("name")))
                            .collect(Collectors.joining(", "))));
            totals.computeIfAbsent(row.get("projectRef"), key -> new ProjectTotals(row)).add(row, leave, hours);
        }
        List<List<Object>> summary = totals.values().stream().map(ProjectTotals::row).toList();
        byte[] workbook = AttendanceXlsx.build(List.of(
                new AttendanceXlsx.Sheet("Project Tracking", List.of("Date", "Project ID", "Project", "Project Task", "Description",
                        "Employee ID", "Employee", "Reporting Manager", "Start", "Complete On", "Type", "Employee Summary", "Work location", "Priority", "Hours", "Task Status", "Files"),
                        daily, List.of(13, 16, 24, 32, 50, 14, 24, 28, 13, 13, 10, 60, 20, 11, 9, 14, 40)),
                new AttendanceXlsx.Sheet("Project Summary", List.of("Project ID", "Project", "Employees", "First Entry", "Last Entry",
                        "Days Worked", "Leave Days", "Total Hours"), summary, List.of(16, 28, 12, 13, 13, 13, 12, 13))));
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.parseMediaType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
        headers.setContentDisposition(ContentDisposition.attachment().filename("project-tracking-" + today() + ".xlsx").build());
        return ResponseEntity.ok().headers(headers).body(workbook);
    }

    private static final class ProjectTotals {
        private final Object projectId;
        private final Object projectName;
        private final Set<Object> employees = new HashSet<>();
        private final Set<Object> workDates = new HashSet<>();
        private final Set<Object> leaves = new HashSet<>();
        private String first;
        private String last;
        private BigDecimal hours = BigDecimal.ZERO;

        ProjectTotals(Map<String, Object> row) {
            projectId = row.get("projectId");
            projectName = row.get("projectName");
        }

        void add(Map<String, Object> row, boolean leave, BigDecimal value) {
            String date = string(row.get("date"));
            employees.add(row.get("employeeId"));
            if (leave) leaves.add(row.get("employeeId") + "|" + date);
            else workDates.add(date);
            if (first == null || date.compareTo(first) < 0) first = date;
            if (last == null || date.compareTo(last) > 0) last = date;
            hours = hours.add(value);
        }

        List<Object> row() {
            return Arrays.asList(projectId, projectName, employees.size(), first, last, workDates.size(), leaves.size(), hours);
        }
    }

    /* ======================= Rules ======================= */

    private void requireNotApproved(long logId) {
        String review = jdbc.queryForList("SELECT review_status FROM project_task_logs WHERE id = ?", String.class, logId)
                .stream().findFirst().orElse(null);
        if ("Approved".equalsIgnoreCase(review)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Your reporting manager approved this entry, so it cannot be changed.");
        }
    }

    private void saveLog(Map<String, Object> task, Long logId, LogRequest body, List<MultipartFile> files, Authentication auth) {
        requireOpen(task);
        if (logId != null) requireNotApproved(logId);
        long taskId = ((Number) task.get("id")).longValue();
        LocalDate day = date(body.date(), "date");
        boolean leave = "LEAVE".equalsIgnoreCase(string(body.type()));
        // Any date can be recorded: before the task's start date, or ahead of today.
        BigDecimal hours = leave ? BigDecimal.ZERO : body.hours();
        if (!leave) {
            if (hours == null || hours.signum() <= 0 || hours.compareTo(BigDecimal.valueOf(24)) > 0) {
                throw bad("Enter hours between 0.25 and 24.");
            }
            BigDecimal others = jdbc.queryForObject("""
                    SELECT COALESCE(SUM(l.hours), 0) FROM project_task_logs l JOIN project_tasks t ON t.id = l.task_id
                    WHERE t.employee_id = ? AND l.log_date = ? AND l.id <> ?
                    """, BigDecimal.class, auth.getName(), day.toString(), logId == null ? 0L : logId);
            if (others != null && others.add(hours).compareTo(BigDecimal.valueOf(24)) > 0) {
                throw bad("You already recorded " + others.stripTrailingZeros().toPlainString()
                        + " hours on this date. The total cannot pass 24.");
            }
        }
        String summary = leave && string(body.summary()).isEmpty() ? "On leave" : text(body.summary(), "Summary", 1000);
        String support = leave ? null : optional(body.supportType(), "Work location", 100);
        String type = leave ? "LEAVE" : "WORK";
        try {
            if (logId == null) {
                // Each update waits for the reporting manager's review.
                jdbc.update("INSERT INTO project_task_logs (task_id, log_date, entry_type, hours, summary, support_type, review_status) VALUES (?, ?, ?, ?, ?, ?, 'Pending')",
                        taskId, day.toString(), type, hours, summary, support);
            } else {
                // A changed entry (for example after it was sent back) is reviewed again.
                jdbc.update("UPDATE project_task_logs SET log_date = ?, entry_type = ?, hours = ?, summary = ?, support_type = ?, review_status = 'Pending', review_note = NULL WHERE id = ?",
                        day.toString(), type, hours, summary, support, logId);
            }
        } catch (DuplicateKeyException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This task already has an entry for " + day + ". Edit that entry instead.");
        }
        saveFiles(jdbc.queryForObject("SELECT id FROM project_task_logs WHERE task_id = ? AND log_date = ?", Long.class,
                taskId, day.toString()), body.removeFiles(), files);
        if (!leave) {
            setStatus(taskId, string(task.get("status")), Boolean.TRUE.equals(body.completed()) ? PENDING : "In-Progress", day);
        }
    }

    private void saveFiles(long logId, List<Long> removed, List<MultipartFile> added) {
        if (removed != null) {
            removed.forEach(id -> jdbc.update("DELETE FROM project_task_files WHERE id = ? AND log_id = ?", id, logId));
        }
        if (added == null || added.isEmpty()) return;
        Integer kept = jdbc.queryForObject("SELECT COUNT(*) FROM project_task_files WHERE log_id = ?", Integer.class, logId);
        if ((kept == null ? 0 : kept) + added.size() > MAX_FILES) throw bad("You can attach up to " + MAX_FILES + " files.");
        for (MultipartFile file : added) {
            // Some browsers send the whole path.
            String name = text(string(file.getOriginalFilename()).replaceAll("^.*[/\\\\]", "").replaceAll("\\p{Cntrl}", ""),
                    "File name", 255);
            if (file.getSize() > MAX_FILE_MB * 1024L * 1024L) throw bad(name + " is larger than " + MAX_FILE_MB + " MB.");
            byte[] data;
            try {
                data = file.getBytes();
            } catch (IOException exception) {
                throw bad(name + " could not be read. Choose it again.");
            }
            if (!matchesType(extension(name), data)) throw bad(name + " is not a valid Excel or PDF file.");
            jdbc.update("INSERT INTO project_task_files (log_id, file_name, file_size, file_data) VALUES (?, ?, ?, ?)",
                    logId, name, data.length, data);
        }
    }

    private static String extension(String name) {
        return name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
    }

    /** Checks the first bytes, so another kind of file cannot pass by being renamed. */
    private static boolean matchesType(String extension, byte[] data) {
        String start = new String(data, 0, Math.min(data.length, 1024), StandardCharsets.ISO_8859_1);
        return switch (extension) {
            case "pdf" -> start.contains("%PDF-");
            case "xlsx" -> start.startsWith("PK\u0003\u0004") || start.startsWith(OLE_START); // Password-protected workbooks use the older container.
            case "xls" -> start.startsWith(OLE_START);
            default -> false;
        };
    }

    private void setStatus(long id, String from, String to, LocalDate completedOn) {
        if (from.equals(to)) return;
        // completed_on is the day the employee finished; approval keeps that date.
        boolean finished = to.equals("Completed") || to.equals(PENDING);
        // finished_at: when the employee said it was done; closed_at: when it became Completed. Reopening clears both.
        String times = !finished ? ", finished_at = NULL, closed_at = NULL, closed_by = NULL"
                : ", finished_at = COALESCE(finished_at, CURRENT_TIMESTAMP)"
                  + (to.equals("Completed") ? ", closed_at = CURRENT_TIMESTAMP" : ", closed_at = NULL, closed_by = NULL");
        jdbc.update("UPDATE project_tasks SET status = ?, completed_on = " + (finished ? "COALESCE(completed_on, ?)" : "?") + times + " WHERE id = ?",
                to, finished ? completedOn.toString() : null, id);
    }

    private void requireOpen(Map<String, Object> task) {
        if ("Completed".equals(task.get("status"))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This task is completed. Reopen it to change its entries.");
        }
        if (PENDING.equals(task.get("status"))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This task is waiting for your project manager's approval. Withdraw it to change its entries.");
        }
    }

    private record Scope(String sql, Object[] args) {}

    /** Admins and delivery managers: everything. Other managers: the tasks they gave. Everyone else: their own tasks only. */
    private Scope scope(Authentication auth) {
        if (viewsEverything(auth)) return new Scope("1 = 1", new Object[0]);
        // Tasks of a closed project stay in the lists (shown as Completed / closed), so their details are not lost.
        String open = "";
        if (managerRole(auth)) {
            String name = currentName(auth);
            return new Scope("((" + MANAGES_PROJECT + " AND " + GAVE_TASK + ") OR t.employee_id = ? OR " + REPORTS_TO + ")" + open,
                    new Object[] { name, name, auth.getName(), name });
        }
        // An employee sees only their own tasks, never other employees' details.
        if (hasRole(auth, "ROLE_EMPLOYEE")) {
            return new Scope("t.employee_id = ?" + open, new Object[] { auth.getName() });
        }
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have access to project tasks.");
    }

    private Map<String, Object> task(long id, Authentication auth) {
        Scope scope = scope(auth);
        List<Object> args = new ArrayList<>();
        args.add(id);
        args.addAll(Arrays.asList(scope.args()));
        List<Map<String, Object>> rows = jdbc.queryForList(TASK_SELECT + " WHERE t.id = ? AND " + scope.sql(), args.toArray());
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Task not found.");
        decorate(rows.get(0), auth, currentName(auth));
        return rows.get(0);
    }

    private Map<String, Object> managedTask(long id, Authentication auth) {
        Map<String, Object> task = task(id, auth);
        if (!Boolean.TRUE.equals(task.get("canManage"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the manager who gave this task can change it.");
        }
        return task;
    }

    private Map<String, Object> reviewableTask(long id, Authentication auth) {
        Map<String, Object> task = task(id, auth);
        if (!Boolean.TRUE.equals(task.get("canApprove"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the employee's reporting manager or project manager can approve this task.");
        }
        return task;
    }

    private Map<String, Object> ownTask(long id, Authentication auth) {
        Map<String, Object> task = task(id, auth);
        if (!Boolean.TRUE.equals(task.get("mine"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the assigned employee can update this task.");
        }
        return task;
    }

    private long taskOf(long logId) {
        return jdbc.queryForList("SELECT task_id FROM project_task_logs WHERE id = ?", Long.class, logId).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Entry not found."));
    }

    private void decorate(Map<String, Object> row, Authentication auth, String name) {
        for (String key : List.of("createdAt", "finishedAt", "closedAt")) {
            Object value = row.get(key);
            if (value instanceof java.sql.Timestamp stamp) {
                row.put(key, stamp.toInstant().atZone(IST).format(CREATED));
            } else if (value != null) {
                row.put(key, value.toString().replace('T', ' ').substring(0, Math.min(16, value.toString().length())));
            }
        }
        row.put("mine", auth.getName().equalsIgnoreCase(string(row.get("employeeId"))));
        boolean canManage = seesEverything(auth) || (managerRole(auth)
                && manages(name, row.get("projectManagers")) && manages(name, row.get("projectManager")));
        row.put("canManage", canManage);
        // The employee's reporting manager may approve or send back finished work, as may the manager who gave it.
        boolean mine = auth.getName().equalsIgnoreCase(string(row.get("employeeId")));
        row.put("canApprove", !mine && (canManage || (!name.isBlank() && name.trim().equalsIgnoreCase(string(row.get("reportingManager")).trim()))));
        // The delivery manager signs off a completion the project manager sent them.
        row.put("canDmReview", !mine && "Requested".equals(string(row.get("dmStatus")))
                && (hasRole(auth, "ROLE_MANAGER") || hasRole(auth, "ROLE_ADMIN")));
    }

    private static boolean manages(String name, Object projectManagers) {
        return ProjectAccessController.managerNames(string(projectManagers)).stream().anyMatch(name.trim()::equalsIgnoreCase);
    }

    private void requireManagerRole(Authentication auth) {
        if (!managerRole(auth)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only managers can assign project tasks.");
    }

    private boolean managerRole(Authentication auth) {
        return seesEverything(auth) || hasRole(auth, "ROLE_PROJECT_MANAGER") || hasRole(auth, "ROLE_TEAM_MANAGER");
    }

    /** Admins, delivery managers and HR see every project task; HR only looks, it does not assign or approve. */
    private boolean viewsEverything(Authentication auth) {
        return seesEverything(auth) || hasRole(auth, "ROLE_HR");
    }

    private boolean seesEverything(Authentication auth) {
        return hasRole(auth, "ROLE_ADMIN") || hasRole(auth, "ROLE_MANAGER");
    }

    private boolean hasRole(Authentication auth, String role) {
        return auth != null && auth.getAuthorities().stream().anyMatch(authority -> authority.getAuthority().equals(role));
    }

    private String currentName(Authentication auth) {
        String sessionName = CurrentUser.name(auth);
        if (sessionName != null) return sessionName;
        return jdbc.queryForList("SELECT name FROM portal_users WHERE employee_id = ?", String.class, auth.getName())
                .stream().findFirst().orElse(auth.getName());
    }

    /**
     * A project's milestones: label, dates and managers. Reads the Add Project form's JSON rows and, for older
     * projects, the comma-separated milestone names / numbers / dates. A row without number and name is labelled
     * by its deliverable, else "Milestone N".
     */
    static List<Map<String, Object>> milestoneList(String json, String numbers, String starts, String ends) {
        List<Map<String, Object>> list = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        String raw = json == null ? "" : json.trim();
        if (raw.startsWith("[")) {
            try {
                List<Map<String, Object>> rows = JSON.readValue(raw, new TypeReference<List<Map<String, Object>>>() { });
                for (int i = 0; i < rows.size(); i++) {
                    Map<String, Object> row = rows.get(i);
                    String label = java.util.stream.Stream.of(string(row.get("number")), string(row.get("name")))
                            .filter(part -> !part.isEmpty()).collect(Collectors.joining(" - "));
                    if (label.isEmpty()) label = string(row.get("deliverables"));
                    if (label.isEmpty()) label = "Milestone " + (i + 1);
                    if (!seen.add(label.toLowerCase(Locale.ROOT))) continue;
                    Map<String, Object> item = milestone(label, string(row.get("startDate")), string(row.get("endDate")), string(row.get("managers")),
                            string(row.get("deliverables")), string(row.get("status")));
                    item.put("timeline", string(row.get("timeline")));
                    list.add(item);
                }
                return list;
            } catch (Exception exception) {
                // Not valid JSON: read it as the older comma-separated text below.
            }
        }
        String[] names = raw.isEmpty() ? new String[0] : raw.split(",");
        String[] nums = numbers == null || numbers.isBlank() ? new String[0] : numbers.split(",");
        String[] from = starts == null || starts.isBlank() ? new String[0] : starts.split(",");
        String[] to = ends == null || ends.isBlank() ? new String[0] : ends.split(",");
        for (int i = 0; i < names.length; i++) {
            String name = names[i].trim();
            if (name.isEmpty() || name.equalsIgnoreCase("undefined")) continue;
            String number = i < nums.length ? nums[i].trim() : "";
            String label = number.isEmpty() || number.equalsIgnoreCase("undefined") ? name : number + " - " + name;
            if (!seen.add(label.toLowerCase(Locale.ROOT))) continue;
            list.add(milestone(label, i < from.length ? from[i].trim() : "", i < to.length ? to[i].trim() : "", "", "", ""));
        }
        return list;
    }

    private static Map<String, Object> milestone(String label, String start, String end, String managers, String deliverables, String status) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("name", label);
        LocalDate from = optionalDate(start);
        LocalDate to = optionalDate(end);
        item.put("startDate", from == null ? null : from.toString());
        item.put("endDate", to == null ? null : to.toString());
        item.put("managers", ProjectAccessController.managerNames(managers));
        item.put("deliverables", deliverables);
        item.put("status", status);
        return item;
    }

    /** A milestone with named managers is visible only to them; one with none is open to the project's managers. */
    @SuppressWarnings("unchecked")
    private static boolean visibleTo(Map<String, Object> milestone, String name) {
        List<String> managers = (List<String>) milestone.get("managers");
        return managers.isEmpty() || managers.stream().anyMatch(m -> m.equalsIgnoreCase(name.trim()));
    }

    private static LocalDate optionalDate(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            return LocalDate.parse(value.trim().substring(0, Math.min(10, value.trim().length())));
        } catch (RuntimeException exception) {
            return null;
        }
    }

    private static LocalDate today() {
        return LocalDate.now(IST);
    }

    private static LocalDate date(String value, String label) {
        try {
            return LocalDate.parse(string(value));
        } catch (DateTimeParseException exception) {
            throw bad("Enter a valid " + label + ".");
        }
    }

    private static String choice(String value, List<String> allowed, String fallback, String label) {
        String wanted = string(value);
        if (wanted.isEmpty()) return fallback;
        return allowed.stream().filter(wanted::equalsIgnoreCase).findFirst()
                .orElseThrow(() -> bad("Choose a valid " + label + "."));
    }

    private static String text(String value, String label, int max) {
        String result = optional(value, label, max);
        if (result == null) throw bad(label + " is required.");
        return result;
    }

    private static String optional(String value, String label, int max) {
        String result = string(value);
        if (result.length() > max) throw bad(label + " can have at most " + max + " characters.");
        return result.isEmpty() ? null : result;
    }

    private static String string(Object value) {
        return value == null ? "" : value.toString().trim();
    }

    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
