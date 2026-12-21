package com.gennext.gnspider.projecttask;

import com.gennext.gnspider.attendance.AttendanceXlsx;
import com.gennext.gnspider.employee.ProjectAccessController;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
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
    private static final List<String> STATUSES = List.of("Assigned", "In-Progress", "Completed");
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

    private static final String TASK_SELECT = """
            SELECT t.id, t.project_ref AS projectRef,
                   COALESCE(NULLIF(TRIM(p.project_id), ''), t.project_code) AS projectId,
                   COALESCE(NULLIF(TRIM(p.project_name), ''), t.project_name) AS projectName,
                   p.project_scope AS projectFullName, p.project_manager AS projectManagers,
                   NULLIF(DATE_FORMAT(p.project_start_date, '%Y-%m-%d'), '0000-00-00') AS projectStart,
                   NULLIF(DATE_FORMAT(p.project_end_date, '%Y-%m-%d'), '0000-00-00') AS projectEnd,
                   t.task_name AS task, t.description, t.employee_id AS employeeId, t.employee_name AS employeeName,
                   t.project_manager AS projectManager, t.priority, t.status,
                   DATE_FORMAT(t.start_date, '%Y-%m-%d') AS startDate, DATE_FORMAT(t.due_date, '%Y-%m-%d') AS dueDate,
                   DATE_FORMAT(t.completed_on, '%Y-%m-%d') AS completedOn,
                   (SELECT COALESCE(SUM(l.hours), 0) FROM project_task_logs l WHERE l.task_id = t.id) AS hours,
                   (SELECT COUNT(*) FROM project_task_logs l WHERE l.task_id = t.id AND l.entry_type = 'WORK') AS daysWorked,
                   (SELECT COUNT(*) FROM project_task_logs l WHERE l.task_id = t.id AND l.entry_type = 'LEAVE') AS leaveDays
            FROM project_tasks t LEFT JOIN projects p ON p.id = t.project_ref
            """;

    private static final String LOG_SELECT = """
            SELECT l.id, l.task_id AS taskId, DATE_FORMAT(l.log_date, '%Y-%m-%d') AS date, l.entry_type AS type,
                   l.hours, l.summary, l.support_type AS supportType, t.project_ref AS projectRef,
                   COALESCE(NULLIF(TRIM(p.project_id), ''), t.project_code) AS projectId,
                   COALESCE(NULLIF(TRIM(p.project_name), ''), t.project_name) AS projectName,
                   t.task_name AS task, t.description, t.priority, t.status AS taskStatus, t.employee_id AS employeeId,
                   DATE_FORMAT(t.start_date, '%Y-%m-%d') AS startDate, DATE_FORMAT(t.due_date, '%Y-%m-%d') AS dueDate,
                   t.employee_name AS employeeName, t.project_manager AS projectManager
            FROM project_task_logs l JOIN project_tasks t ON t.id = l.task_id
            LEFT JOIN projects p ON p.id = t.project_ref
            """;

    private static final String FILE_FROM = """
             FROM project_task_files f JOIN project_task_logs l ON l.id = f.log_id
            JOIN project_tasks t ON t.id = l.task_id LEFT JOIN projects p ON p.id = t.project_ref
            """;

    private final JdbcTemplate jdbc;

    public ProjectTaskController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    /** One task for one employee, so a team can share a task or each get their own. */
    public record AssignItem(String employeeId, String task, String description, String priority,
            String startDate, String dueDate) {}
    public record CreateRequest(Integer projectRef, List<AssignItem> items) {}
    public record UpdateRequest(String task, String description, String priority, String startDate,
            String dueDate, String status) {}
    public record StatusRequest(String status) {}
    public record LogRequest(String date, String type, BigDecimal hours, String summary, String supportType,
            Boolean completed, List<Long> removeFiles) {}
    public record ExportRequest(List<Long> ids) {}

    /* ======================= Assigning (managers) ======================= */

    /** Projects this manager can assign, the tasks already planned in them, and the people who can be picked. */
    @GetMapping("/options")
    public Map<String, Object> options(Authentication auth) {
        requireManagerRole(auth);
        boolean all = seesEverything(auth);
        String where = all ? "" : " WHERE " + MANAGES_PROJECT;
        Object[] args = all ? new Object[0] : new Object[] { currentName(auth) };
        // Each manager picks their own team, so "no team yet" is counted per manager.
        String mine = all ? "" : " AND " + GAVE_TASK;
        List<Map<String, Object>> projects = jdbc.queryForList("""
                SELECT p.id, p.project_id AS projectId, p.project_name AS projectName, p.project_scope AS fullName,
                       p.project_manager AS projectManager, p.milestones AS milestonesJson, p.project_status AS status,
                       NULLIF(DATE_FORMAT(p.project_start_date, '%Y-%m-%d'), '0000-00-00') AS startDate,
                       NULLIF(DATE_FORMAT(p.project_end_date, '%Y-%m-%d'), '0000-00-00') AS endDate,
                       (SELECT COUNT(*) FROM project_tasks t WHERE t.project_ref = p.id""" + mine + """
                       ) AS taskCount
                FROM projects p
                """ + where + " ORDER BY p.id DESC", all ? args : new Object[] { args[0], args[0] });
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
        return Map.of("projects", projects, "activities", activities, "employees", employees);
    }

    @PostMapping
    @Transactional
    public Map<String, Object> create(@RequestBody CreateRequest body, Authentication auth) {
        requireManagerRole(auth);
        if (body.projectRef() == null) throw bad("Select a project.");
        List<Map<String, Object>> found = jdbc.queryForList(
                "SELECT project_id AS projectId, project_name AS projectName, project_manager AS projectManager FROM projects WHERE id = ?",
                body.projectRef());
        if (found.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found.");
        Map<String, Object> project = found.get(0);
        if (!seesEverything(auth) && !manages(currentName(auth), project.get("projectManager"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can assign tasks only in projects you manage.");
        }

        if (body.items() == null || body.items().isEmpty()) throw bad("Select at least one employee.");

        // The employee sees who gave the task; admins and delivery managers assign on the project managers' behalf.
        String projectManagers = string(project.get("projectManager"));
        String manager = seesEverything(auth) && !projectManagers.isEmpty() ? projectManagers : currentName(auth);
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
            Integer open = jdbc.queryForObject("""
                    SELECT COUNT(*) FROM project_tasks WHERE project_ref = ? AND employee_id = ?
                      AND LOWER(task_name) = LOWER(?) AND assigned_by = ? AND status <> 'Completed'
                    """, Integer.class, body.projectRef(), employeeId, task, auth.getName());
            if (open != null && open > 0) {
                alreadyAssigned.add(name + " (" + task + ")");
                continue;
            }
            jdbc.update("""
                    INSERT INTO project_tasks (project_ref, project_code, project_name, task_name, description, employee_id,
                        employee_name, project_manager, assigned_by, priority, start_date, due_date)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, body.projectRef(), project.get("projectId"), project.get("projectName"), task,
                    optional(item.description(), "Description", 2000), employeeId, name, manager, auth.getName(),
                    choice(item.priority(), PRIORITIES, "Medium", "priority"), start.toString(), due.toString());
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
        setStatus(id, status, choice(body.status(), STATUSES, status, "status"), today());
        return task(id, auth);
    }

    @DeleteMapping("/{id}")
    @Transactional
    public void delete(@PathVariable long id, Authentication auth) {
        managedTask(id, auth);
        Integer logs = jdbc.queryForObject("SELECT COUNT(*) FROM project_task_logs WHERE task_id = ?", Integer.class, id);
        if (logs != null && logs > 0) {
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
        if (status.equals("Completed") && ((Number) task.get("daysWorked")).longValue() == 0) {
            throw bad("Tell your manager what you did before completing this task.");
        }
        setStatus(id, string(task.get("status")), status, today());
        return task(id, auth);
    }

    /* ======================= Tracking ======================= */

    @GetMapping("/logs")
    public List<Map<String, Object>> logs(Authentication auth) {
        Scope scope = scope(auth);
        List<Map<String, Object>> rows = jdbc.queryForList(
                LOG_SELECT + " WHERE " + scope.sql() + " ORDER BY l.log_date DESC, l.id DESC", scope.args());
        Map<Object, List<Map<String, Object>>> files = new HashMap<>();
        jdbc.queryForList("SELECT f.log_id AS logId, f.id, f.file_name AS name, f.file_size AS size" + FILE_FROM
                + " WHERE " + scope.sql() + " ORDER BY f.id", scope.args())
                .forEach(file -> files.computeIfAbsent(file.remove("logId"), key -> new ArrayList<>()).add(file));
        rows.forEach(row -> {
            row.put("mine", auth.getName().equalsIgnoreCase(string(row.get("employeeId"))));
            row.put("files", files.getOrDefault(row.get("id"), List.of()));
        });
        return rows;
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
                        "Employee ID", "Employee", "Given By", "Start", "Complete On", "Type", "Employee Summary", "Support type", "Priority", "Hours", "Task Status", "Files"),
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

    private void saveLog(Map<String, Object> task, Long logId, LogRequest body, List<MultipartFile> files, Authentication auth) {
        requireOpen(task);
        long taskId = ((Number) task.get("id")).longValue();
        LocalDate day = date(body.date(), "date");
        boolean leave = "LEAVE".equalsIgnoreCase(string(body.type()));
        if (day.isBefore(LocalDate.parse(string(task.get("startDate"))))) {
            throw bad("This task starts on " + task.get("startDate") + ".");
        }
        if (!leave && day.isAfter(today())) throw bad("Work cannot be recorded for a future date.");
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
        String support = leave ? null : optional(body.supportType(), "Support type", 100);
        String type = leave ? "LEAVE" : "WORK";
        try {
            if (logId == null) {
                jdbc.update("INSERT INTO project_task_logs (task_id, log_date, entry_type, hours, summary, support_type) VALUES (?, ?, ?, ?, ?, ?)",
                        taskId, day.toString(), type, hours, summary, support);
            } else {
                jdbc.update("UPDATE project_task_logs SET log_date = ?, entry_type = ?, hours = ?, summary = ?, support_type = ? WHERE id = ?",
                        day.toString(), type, hours, summary, support, logId);
            }
        } catch (DuplicateKeyException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "This task already has an entry for " + day + ". Edit that entry instead.");
        }
        saveFiles(jdbc.queryForObject("SELECT id FROM project_task_logs WHERE task_id = ? AND log_date = ?", Long.class,
                taskId, day.toString()), body.removeFiles(), files);
        if (!leave) {
            setStatus(taskId, string(task.get("status")), Boolean.TRUE.equals(body.completed()) ? "Completed" : "In-Progress", day);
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
        jdbc.update("UPDATE project_tasks SET status = ?, completed_on = ? WHERE id = ?",
                to, to.equals("Completed") ? completedOn.toString() : null, id);
    }

    private void requireOpen(Map<String, Object> task) {
        if ("Completed".equals(task.get("status"))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This task is completed. Reopen it to change its entries.");
        }
    }

    private record Scope(String sql, Object[] args) {}

    /** Admins and delivery managers: everything. Other managers: the tasks they gave. Everyone else: their own tasks only. */
    private Scope scope(Authentication auth) {
        if (seesEverything(auth)) return new Scope("1 = 1", new Object[0]);
        if (managerRole(auth)) {
            String name = currentName(auth);
            return new Scope("((" + MANAGES_PROJECT + " AND " + GAVE_TASK + ") OR t.employee_id = ?)",
                    new Object[] { name, name, auth.getName() });
        }
        if (hasRole(auth, "ROLE_EMPLOYEE")) return new Scope("t.employee_id = ?", new Object[] { auth.getName() });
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
        row.put("mine", auth.getName().equalsIgnoreCase(string(row.get("employeeId"))));
        row.put("canManage", seesEverything(auth) || (managerRole(auth)
                && manages(name, row.get("projectManagers")) && manages(name, row.get("projectManager"))));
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

    private boolean seesEverything(Authentication auth) {
        return hasRole(auth, "ROLE_ADMIN") || hasRole(auth, "ROLE_MANAGER");
    }

    private boolean hasRole(Authentication auth, String role) {
        return auth != null && auth.getAuthorities().stream().anyMatch(authority -> authority.getAuthority().equals(role));
    }

    private String currentName(Authentication auth) {
        return jdbc.queryForList("SELECT name FROM portal_users WHERE employee_id = ?", String.class, auth.getName())
                .stream().findFirst().orElse(auth.getName());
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
