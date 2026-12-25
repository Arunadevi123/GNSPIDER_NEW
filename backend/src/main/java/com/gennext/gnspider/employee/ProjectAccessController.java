package com.gennext.gnspider.employee;

import com.gennext.gnspider.auth.CurrentUser;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/projects")
public class ProjectAccessController {
    private final JdbcTemplate jdbc;

    public ProjectAccessController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/assigned")
    public List<Map<String, Object>> assigned(Authentication authentication) {
        // HR reads every project (for the DSR Summary), like admins and delivery managers.
        if (hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_MANAGER") || hasRole(authentication, "ROLE_HR")) {
            // Only delivery managers (and admins) see every project ever created, closed ones included; HR sees open ones.
            boolean everyProject = hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_MANAGER");
            List<Map<String, Object>> all = jdbc.queryForList("""
                    SELECT id, project_id AS projectId, project_name AS projectName,
                           project_manager AS projectManager, customer_name AS customerName,
                           project_status AS status, NULLIF(DATE_FORMAT(project_start_date, '%Y-%m-%d'), '0000-00-00') AS startDate, NULLIF(DATE_FORMAT(project_end_date, '%Y-%m-%d'), '0000-00-00') AS endDate,
                           project_location AS location, engagement_type AS engagementType,
                           project_type AS projectType, order_id AS sowNumber, project_scope AS fullName, DATE_FORMAT(create_date, '%Y-%m-%d') AS createdOn,
                           contact_person AS contactPerson, phone_number AS phoneNumber,
                           email_address AS emailAddress, milestones AS milestonesJson,
                           risks AS risksJson, wfh_eligible AS wfhEligible
                    FROM projects ORDER BY project_name, id
                    """);
            return everyProject ? all : openOnly(all);
        }
        if (hasRole(authentication, "ROLE_EMPLOYEE")) {
            String employeeName = currentName(authentication);
            // A closed project leaves every project list and picker; its past entries (DSRs, tasks) keep showing it.
            return openOnly(jdbc.queryForList("""
                    SELECT id, project_id AS projectId, project_name AS projectName,
                           project_manager AS projectManager, customer_name AS customerName,
                           project_status AS status, NULLIF(DATE_FORMAT(project_start_date, '%Y-%m-%d'), '0000-00-00') AS startDate, NULLIF(DATE_FORMAT(project_end_date, '%Y-%m-%d'), '0000-00-00') AS endDate,
                           project_location AS location, engagement_type AS engagementType,
                           project_type AS projectType, order_id AS sowNumber, project_scope AS fullName, DATE_FORMAT(create_date, '%Y-%m-%d') AS createdOn,
                           contact_person AS contactPerson, phone_number AS phoneNumber,
                           email_address AS emailAddress, milestones AS milestonesJson,
                           risks AS risksJson, wfh_eligible AS wfhEligible
                    FROM projects
                    WHERE TRIM(employee_id) = TRIM(?)
                       OR LOWER(TRIM(employee_name)) = LOWER(TRIM(?))
                       OR EXISTS (SELECT 1 FROM employee_projects ep
                                  WHERE ep.project_id = projects.id
                                    AND LOWER(TRIM(ep.employee_name)) = LOWER(TRIM(?)))
                       OR EXISTS (SELECT 1 FROM project_activities pa
                                  WHERE TRIM(pa.project_id) = CONVERT(TRIM(projects.project_id) USING utf8mb4) COLLATE utf8mb4_general_ci
                                    AND (FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(pa.team_member), ', ', ',')) > 0
                                         OR LOWER(TRIM(pa.team_member)) = LOWER(TRIM(?))))
                       OR EXISTS (SELECT 1 FROM daily_status_report r
                                  WHERE TRIM(r.employee_id) = TRIM(?)
                                    AND CONVERT(TRIM(r.project) USING utf8mb4) COLLATE utf8mb4_general_ci
                                        = CONVERT(TRIM(projects.project_name) USING utf8mb4) COLLATE utf8mb4_general_ci)
                    ORDER BY project_name, id
                    """, authentication.getName(), employeeName, employeeName, employeeName, employeeName, authentication.getName()));
        }
        requireProjectManager(authentication);
        String managerName = currentName(authentication);
        return openOnly(jdbc.queryForList("""
                SELECT id, project_id AS projectId, project_name AS projectName,
                       project_manager AS projectManager, customer_name AS customerName,
                       project_status AS status, NULLIF(DATE_FORMAT(project_start_date, '%Y-%m-%d'), '0000-00-00') AS startDate, NULLIF(DATE_FORMAT(project_end_date, '%Y-%m-%d'), '0000-00-00') AS endDate,
                       project_location AS location, engagement_type AS engagementType,
                       project_type AS projectType, order_id AS sowNumber, project_scope AS fullName, DATE_FORMAT(create_date, '%Y-%m-%d') AS createdOn,
                       contact_person AS contactPerson, phone_number AS phoneNumber,
                       email_address AS emailAddress, milestones AS milestonesJson,
                       risks AS risksJson, wfh_eligible AS wfhEligible
                FROM projects WHERE FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(project_manager)), ', ', ',')) > 0
                ORDER BY project_name, id
                """, managerName));
    }

    /**
     * Projects linked to the signed-in person, for the Project Execution Plan: ones they manage or created, are
     * assigned to, have project tasks on, are a team member of, or wrote DSR entries for. Admins see every project.
     */
    @GetMapping("/mine")
    public List<Map<String, Object>> mine(Authentication authentication) {
        String columns = """
                SELECT id, project_id AS projectId, project_name AS projectName,
                       project_manager AS projectManager, customer_name AS customerName,
                       project_status AS status, NULLIF(DATE_FORMAT(project_start_date, '%Y-%m-%d'), '0000-00-00') AS startDate,
                       NULLIF(DATE_FORMAT(project_end_date, '%Y-%m-%d'), '0000-00-00') AS endDate,
                       project_location AS location, engagement_type AS engagementType,
                       project_type AS projectType, order_id AS sowNumber, project_scope AS fullName, DATE_FORMAT(create_date, '%Y-%m-%d') AS createdOn,
                       contact_person AS contactPerson, phone_number AS phoneNumber,
                       email_address AS emailAddress, milestones AS milestonesJson,
                       risks AS risksJson, wfh_eligible AS wfhEligible
                FROM projects
                """;
        if (hasRole(authentication, "ROLE_ADMIN")) return jdbc.queryForList(columns + " ORDER BY project_name, id");
        String id = authentication.getName();
        String name = currentName(authentication);
        List<Map<String, Object>> rows = jdbc.queryForList(columns + " WHERE " + LINKED + " ORDER BY project_name, id", linkedArgs(id, name));
        // Only delivery managers keep closed projects here; for everyone else they leave the picker.
        return hasRole(authentication, "ROLE_MANAGER") ? rows : openOnly(rows);
    }

    /** The project is linked to a person: they manage or created it, are assigned, have tasks, are on the team, or wrote DSRs for it. */
    public static final String LINKED = """
            (FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(projects.project_manager)), ', ', ',')) > 0
               OR TRIM(projects.created_by) = TRIM(?)
               OR TRIM(projects.employee_id) = TRIM(?)
               OR LOWER(TRIM(projects.employee_name)) = LOWER(TRIM(?))
               OR EXISTS (SELECT 1 FROM project_tasks t WHERE t.project_ref = projects.id
                          AND (TRIM(t.employee_id) = TRIM(?)
                               OR FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(t.project_manager), ', ', ',')) > 0))
               OR EXISTS (SELECT 1 FROM employee_projects ep
                          WHERE ep.project_id = projects.id AND LOWER(TRIM(ep.employee_name)) = LOWER(TRIM(?)))
               OR EXISTS (SELECT 1 FROM project_activities pa
                          WHERE TRIM(pa.project_id) = CONVERT(TRIM(projects.project_id) USING utf8mb4) COLLATE utf8mb4_general_ci
                            AND (FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(pa.team_member), ', ', ',')) > 0
                                 OR LOWER(TRIM(pa.team_member)) = LOWER(TRIM(?))))
               OR EXISTS (SELECT 1 FROM daily_status_report r
                          WHERE TRIM(r.employee_id) = TRIM(?)
                            AND CONVERT(TRIM(r.project) USING utf8mb4) COLLATE utf8mb4_general_ci
                                = CONVERT(TRIM(projects.project_name) USING utf8mb4) COLLATE utf8mb4_general_ci))
            """;

    public static Object[] linkedArgs(String id, String name) {
        return new Object[] { name, id, id, name, id, name, name, name, name, id };
    }

    @GetMapping("/project-managers")
    public List<Map<String, Object>> projectManagers(Authentication authentication) {
        if (!hasRole(authentication, "ROLE_ADMIN") && !hasRole(authentication, "ROLE_MANAGER")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only administrators and delivery managers can select project managers.");
        }
        // The account's own role counts too, so a project manager just added by HR is listed straight away.
        return jdbc.queryForList("""
                SELECT DISTINCT u.employee_id AS employeeId, u.name AS employeeName
                FROM portal_users u
                WHERE (UPPER(TRIM(u.role)) IN ('PROJECT_MANAGER', 'TEAM_MANAGER', 'MANAGER')
                       OR EXISTS (SELECT 1 FROM portal_user_roles r WHERE TRIM(r.employee_id) = TRIM(u.employee_id)
                                  AND UPPER(TRIM(r.role)) IN ('PROJECT_MANAGER', 'TEAM_MANAGER', 'MANAGER')))
                  AND NULLIF(TRIM(u.name), '') IS NOT NULL
                ORDER BY u.name
                """);
    }

    /**
     * Everyone chosen as a manager of a project gets the PROJECT_MANAGER role, so the
     * Project Management menu (Project Activity, View Activity, Tracking) appears when they sign in.
     */
    private void grantProjectManagerRole(String projectManagers) {
        for (String name : managerNames(projectManagers)) {
            jdbc.update("""
                    INSERT INTO portal_user_roles (employee_id, role)
                    SELECT u.employee_id, 'PROJECT_MANAGER' FROM portal_users u
                    WHERE LOWER(TRIM(u.name)) = LOWER(TRIM(?))
                      AND NOT EXISTS (SELECT 1 FROM portal_user_roles r
                                      WHERE r.employee_id = u.employee_id AND UPPER(TRIM(r.role)) = 'PROJECT_MANAGER')
                    """, name);
        }
    }

    @GetMapping("/{id}/execution-plan")
    public Map<String, Object> executionPlan(@PathVariable int id, Authentication authentication) {
        Map<String, Object> project;
        if (hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_MANAGER")) {
            project = findProject(id);
        } else {
            // Anyone else opens only the projects linked to them, the same ones the Execution Plan list shows.
            List<Object> args = new ArrayList<>();
            args.add(id);
            args.addAll(java.util.Arrays.asList(linkedArgs(authentication.getName(), currentName(authentication))));
            List<Map<String, Object>> assigned = jdbc.queryForList("""
                    SELECT id, project_id AS projectId, project_name AS projectName,
                           NULLIF(DATE_FORMAT(project_start_date, '%Y-%m-%d'), '0000-00-00') AS startDate,
                           NULLIF(DATE_FORMAT(project_end_date, '%Y-%m-%d'), '0000-00-00') AS endDate,
                           project_manager AS projectManager, number_of_milestones AS milestones
                    FROM projects WHERE id = ? AND """ + LINKED, args.toArray());
            if (assigned.isEmpty()) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This project is not assigned to your account.");
            project = assigned.get(0);
        }
        String projectCode = String.valueOf(project.getOrDefault("projectId", ""));
        project.put("activities", jdbc.queryForList("""
                SELECT milestone_number AS milestoneNumber, milestone_name AS milestoneName,
                       activity_id AS activityId, activity, team_member AS teamMember,
                       deliverable,
                       NULLIF(DATE_FORMAT(start_date, '%Y-%m-%d'), '0000-00-00') AS startDate,
                       NULLIF(DATE_FORMAT(end_date, '%Y-%m-%d'), '0000-00-00') AS endDate,
                       loading AS resourceLoading, delay, activity_status AS activityStatus
                FROM project_activities
                WHERE TRIM(project_id) = TRIM(?)
                ORDER BY CASE WHEN TRIM(milestone_number) REGEXP '^[0-9]+$'
                              THEN CAST(TRIM(milestone_number) AS UNSIGNED) ELSE 999999 END, id
                """, projectCode));
        return project;
    }

    @PutMapping("/{id}/execution-plan")
    @Transactional
    @SuppressWarnings("unchecked")
    public Map<String, Object> saveExecutionPlan(@PathVariable int id,
            @RequestBody Map<String, Object> body, Authentication authentication) {
        boolean admin = hasRole(authentication, "ROLE_ADMIN");
        boolean projectManager = hasRole(authentication, "ROLE_PROJECT_MANAGER")
                || hasRole(authentication, "ROLE_TEAM_MANAGER") || hasRole(authentication, "ROLE_MANAGER");
        if (!admin && !projectManager) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only the assigned project manager can update this team plan.");
        }
        Map<String, Object> project = findProject(id);
        String managerName = currentName(authentication);
        if (!admin && managerNames(String.valueOf(project.getOrDefault("projectManager", ""))).stream()
                .noneMatch(name -> name.equalsIgnoreCase(managerName.trim()))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only update a project assigned to you.");
        }
        Object raw = body.get("activities");
        List<Map<String, Object>> activities = raw instanceof List<?> list
                ? (List<Map<String, Object>>) list : List.of();
        String projectCode = String.valueOf(project.getOrDefault("projectId", ""));
        jdbc.update("DELETE FROM project_activities WHERE TRIM(project_id) = TRIM(?)", projectCode);
        long milestoneCount = activities.stream()
                .map(activity -> text(activity, "milestoneNumber"))
                .filter(value -> !value.isBlank()).distinct().count();
        // The imported table may have lost AUTO_INCREMENT on id (as projects did); then ids are given here.
        long nextId = idIsAutoIncrement("project_activities") ? 0
                : jdbc.queryForObject("SELECT COALESCE(MAX(id), 0) + 1 FROM project_activities FOR UPDATE", Long.class);
        for (Map<String, Object> activity : activities) {
            jdbc.update("""
                    INSERT INTO project_activities (id, project_id, project_name, project_manager,
                        milestone_name, activity_id, team_member, deliverable, start_date, end_date,
                        loading, delay, activity_status, activity, milestone_number,
                        project_start_date, project_end_date, number_of_milestones)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, nextId > 0 ? nextId++ : null, cut(projectCode, 50), cut(string(project.get("projectName")), 100),
                    cut(string(project.get("projectManager")), 255),
                    cut(blankToNull(text(activity, "milestoneName")), 255), cut(blankToNull(text(activity, "activityId")), 50),
                    cut(blankToNull(text(activity, "teamMember")), 255), cut(blankToNull(text(activity, "deliverable")), 255),
                    blankToNull(dateOnly(text(activity, "startDate"))), blankToNull(dateOnly(text(activity, "endDate"))),
                    cut(blankToNull(text(activity, "resourceLoading")), 50), cut(blankToNull(text(activity, "delay")), 50),
                    cut(blankToNull(text(activity, "activityStatus")), 50), cut(blankToNull(text(activity, "activity")), 500),
                    cut(blankToNull(text(activity, "milestoneNumber")), 10), project.get("startDate"), project.get("endDate"),
                    String.valueOf(milestoneCount));
        }
        return executionPlan(id, authentication);
    }

    private static String cut(String value, int max) {
        return value == null || value.length() <= max ? value : value.substring(0, max);
    }

    private static String string(Object value) {
        return value == null ? "" : value.toString();
    }

    /** "2026-12-23T00:00:00" or "2026-12-23" → "2026-12-23". */
    private static String dateOnly(String value) {
        return value == null || value.length() < 10 ? value : value.substring(0, 10);
    }

    private Map<String, Object> findProject(int id) {
        try {
            return jdbc.queryForMap("""
                    SELECT id, project_id AS projectId, project_name AS projectName,
                           NULLIF(DATE_FORMAT(project_start_date, '%Y-%m-%d'), '0000-00-00') AS startDate,
                           NULLIF(DATE_FORMAT(project_end_date, '%Y-%m-%d'), '0000-00-00') AS endDate,
                           project_manager AS projectManager, number_of_milestones AS milestones
                    FROM projects WHERE id = ?
                    """, id);
        } catch (org.springframework.dao.EmptyResultDataAccessException exception) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found.");
        }
    }

    @PostMapping
    @Transactional
    public Map<String, Object> create(@RequestBody Map<String, String> body, Authentication authentication) {
        requireProjectEditor(authentication);
        requireDatesAndMilestone(body);
        String projectManager = normalizedManagers(required(body, "projectManager"));
        if (projectManager.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "projectManager is required.");
        }
        String projectName = required(body, "projectName");
        String projectCode = value(body, "projectId");
        if (!projectCode.isBlank()) {
            Integer duplicates = jdbc.queryForObject(
                    "SELECT COUNT(*) FROM projects WHERE LOWER(TRIM(project_id)) = LOWER(TRIM(?))", Integer.class, projectCode);
            if (duplicates != null && duplicates > 0) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Project ID / SOW No. " + projectCode + " already exists.");
            }
        }
        // The projects table was imported from the old system; on some databases (e.g. TiDB imports)
        // its id lost AUTO_INCREMENT, so an INSERT without an id is refused. Assign one explicitly then.
        Long explicitId = idIsAutoIncrement("projects") ? null
                : jdbc.queryForObject("SELECT COALESCE(MAX(id), 0) + 1 FROM projects FOR UPDATE", Long.class);
        jdbc.update("""
                INSERT INTO projects (id, project_type, project_id, order_id, project_name, project_scope,
                    project_location, project_start_date, project_end_date, project_manager, engagement_type,
                    customer_name, contact_person, phone_number, email_address, milestones, risks,
                    project_status, wfh_eligible, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, NULLIF(?, ''), NULLIF(?, ''), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, explicitId, value(body, "projectType"), projectCode, value(body, "sowNumber"),
                projectName, value(body, "fullName"), value(body, "location"),
                value(body, "startDate"), value(body, "endDate"), projectManager,
                value(body, "engagementType"), value(body, "customerName"), contactPerson(body),
                phoneNumber(body), value(body, "emailAddress"), value(body, "milestonesJson"),
                value(body, "risksJson"), defaultValue(body, "status", "In-Progress"), value(body, "wfhEligible"),
                authentication.getName());
        Long id = explicitId != null ? explicitId : jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
        grantProjectManagerRole(projectManager);
        if (value(body, "projectId").isBlank()) {
            jdbc.update("UPDATE projects SET project_id = ? WHERE id = ?", "PRJ-" + id, id);
        }
        tellNewManagers(List.of(), projectManager, projectCode.isBlank() ? "PRJ-" + id : projectCode, projectName,
                value(body, "startDate"), value(body, "endDate"), authentication);
        return project(id);
    }

    /** A phone number: digits only (no letters). Blank is allowed. */
    private static String phoneNumber(Map<String, String> body) {
        String phone = body.get("phoneNumber") == null ? "" : body.get("phoneNumber").trim();
        if (!phone.isEmpty() && !phone.matches("[0-9]{1,15}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Phone number must contain numbers only.");
        }
        return phone;
    }

    /** A contact person's name: letters, spaces and . ' - only (no numbers). Blank is allowed. */
    private static String contactPerson(Map<String, String> body) {
        String name = body.get("contactPerson") == null ? "" : body.get("contactPerson").trim().replaceAll("\\s+", " ");
        if (!name.isEmpty() && !name.matches("[\\p{L}][\\p{L} .'-]*")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Contact person must contain letters only, not numbers.");
        }
        return name;
    }

    @PutMapping("/{id}")
    @Transactional
    public Map<String, Object> update(@PathVariable int id, @RequestBody Map<String, String> body,
            Authentication authentication) {
        requireProjectEditor(authentication);
        requireDatesAndMilestone(body);
        List<String> managersBefore = managerNames(jdbc.queryForList("SELECT project_manager FROM projects WHERE id = ?", String.class, id)
                .stream().findFirst().orElse(""));
        if (jdbc.update("""
                UPDATE projects SET project_type = ?, project_id = ?, order_id = ?, project_name = ?,
                    project_scope = ?, project_location = ?, project_start_date = NULLIF(?, ''),
                    project_end_date = NULLIF(?, ''), project_manager = ?, engagement_type = ?,
                    customer_name = ?, contact_person = ?, phone_number = ?, email_address = ?,
                    milestones = ?, risks = ?, project_status = ?, wfh_eligible = ?
                WHERE id = ?
                """, value(body, "projectType"), value(body, "projectId"), value(body, "sowNumber"),
                required(body, "projectName"), value(body, "fullName"), value(body, "location"),
                value(body, "startDate"), value(body, "endDate"), normalizedManagers(value(body, "projectManager")),
                value(body, "engagementType"), value(body, "customerName"), contactPerson(body),
                phoneNumber(body), value(body, "emailAddress"), value(body, "milestonesJson"),
                value(body, "risksJson"), defaultValue(body, "status", "In-Progress"), value(body, "wfhEligible"), id) == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found.");
        }
        grantProjectManagerRole(value(body, "projectManager"));
        tellNewManagers(managersBefore, normalizedManagers(value(body, "projectManager")), value(body, "projectId"),
                required(body, "projectName"), value(body, "startDate"), value(body, "endDate"), authentication);
        return project((long) id);
    }

    /** A popup at their next login for every project manager newly put on the project (not the person doing it). */
    private void tellNewManagers(List<String> before, String managers, String code, String name, String start, String end,
            Authentication authentication) {
        String me = currentName(authentication);
        String dates = start.isBlank() && end.isBlank() ? "" : " It runs " + (start.isBlank() ? "?" : start) + " to " + (end.isBlank() ? "?" : end) + ".";
        for (String manager : managerNames(managers)) {
            if (manager.equalsIgnoreCase(me) || before.stream().anyMatch(manager::equalsIgnoreCase)) continue;
            com.gennext.gnspider.notification.LoginPopups.toName(jdbc, manager, "You are a project manager of " + name,
                    me + " added you as project manager of " + (code.isBlank() ? "" : code + " · ") + name + "." + dates,
                    "/projects");
        }
    }

    @DeleteMapping("/{id}")
    @Transactional
    public void delete(@PathVariable int id, Authentication authentication) {
        requireProjectEditor(authentication);
        if (jdbc.update("DELETE FROM projects WHERE id = ?", id) == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found.");
        }
    }

    private boolean idIsAutoIncrement(String table) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = ? AND column_name = 'id'
                  AND LOWER(extra) LIKE '%auto_increment%'
                """, Integer.class, table);
        return count != null && count > 0;
    }

    /**
     * Every project, newest first, for any signed-in user (employee, manager, delivery manager,
     * project manager, reporting manager) to pick from — a project shows here as soon as it is created.
     */
    @GetMapping("/selectable")
    public List<Map<String, Object>> selectable() {
        return jdbc.queryForList("""
                SELECT id, project_id AS projectId, project_name AS projectName,
                       project_manager AS projectManager, customer_name AS customerName,
                       project_status AS status, NULLIF(DATE_FORMAT(project_start_date, '%Y-%m-%d'), '0000-00-00') AS startDate, NULLIF(DATE_FORMAT(project_end_date, '%Y-%m-%d'), '0000-00-00') AS endDate,
                       project_location AS location, engagement_type AS engagementType,
                       project_type AS projectType, wfh_eligible AS wfhEligible
                FROM projects
                WHERE NULLIF(TRIM(project_name), '') IS NOT NULL
                ORDER BY id DESC
                """).stream().filter(row -> !isClosed(row.get("status"))).toList();
    }

    private static List<Map<String, Object>> openOnly(List<Map<String, Object>> rows) {
        return rows.stream().filter(row -> !isClosed(row.get("status"))).toList();
    }

    /** A project is closed once its status is Closed (or Completed): its last task was approved, or it was closed by hand. */
    public static boolean isClosed(Object status) {
        String value = status == null ? "" : status.toString().trim().toLowerCase(Locale.ROOT);
        return value.equals("closed") || value.equals("completed");
    }

    /** SQL: the project (alias) is not closed. */
    public static String openProject(String alias) {
        return "LOWER(TRIM(COALESCE(" + alias + ".project_status, ''))) NOT IN ('closed', 'completed')";
    }

    private Map<String, Object> project(long id) {
        return jdbc.queryForMap("""
                SELECT id, project_id AS projectId, project_name AS projectName,
                       project_manager AS projectManager, customer_name AS customerName,
                       project_status AS status, NULLIF(DATE_FORMAT(project_start_date, '%Y-%m-%d'), '0000-00-00') AS startDate, NULLIF(DATE_FORMAT(project_end_date, '%Y-%m-%d'), '0000-00-00') AS endDate,
                       project_location AS location, engagement_type AS engagementType,
                       project_type AS projectType, order_id AS sowNumber, project_scope AS fullName, DATE_FORMAT(create_date, '%Y-%m-%d') AS createdOn,
                       contact_person AS contactPerson, phone_number AS phoneNumber,
                       email_address AS emailAddress, milestones AS milestonesJson,
                       risks AS risksJson, wfh_eligible AS wfhEligible
                FROM projects WHERE id = ?
                """, id);
    }

    /** A project can have several managers, stored as "Name A, Name B" in project_manager. */
    public static List<String> managerNames(String value) {
        Map<String, String> names = new LinkedHashMap<>();
        for (String name : value.split(",")) {
            if (!name.isBlank()) names.putIfAbsent(name.trim().toLowerCase(Locale.ROOT), name.trim());
        }
        return List.copyOf(names.values());
    }

    private static String normalizedManagers(String value) {
        String joined = String.join(", ", managerNames(value));
        if (joined.length() > 255) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Too many project managers selected for one project.");
        }
        return joined;
    }

    private void requireProjectEditor(Authentication authentication) {
        if (!hasRole(authentication, "ROLE_ADMIN") && !hasRole(authentication, "ROLE_MANAGER")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only administrators and delivery managers can create, edit, or delete projects.");
        }
    }

    private String required(Map<String, String> body, String key) {
        String value = body.get(key);
        if (value == null || value.trim().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " is required.");
        }
        return value.trim();
    }

    private String value(Map<String, String> body, String key) {
        return body.getOrDefault(key, "").trim();
    }

    private String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private String defaultValue(Map<String, String> body, String key, String fallback) {
        String value = body.get(key);
        return value == null || value.isBlank() ? fallback : value.trim();
    }

    @GetMapping("/{projectId}/team")
    public List<Map<String, Object>> team(@PathVariable int projectId, Authentication authentication) {
        if (!hasRole(authentication, "ROLE_ADMIN")) requireProjectManager(authentication);
        String managerName = currentName(authentication);
        if (!hasRole(authentication, "ROLE_ADMIN") && !isAssigned(projectId, managerName)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only access teams for your assigned projects.");
        }
        return jdbc.queryForList("""
                SELECT p.employee_id AS employeeId,
                       COALESCE(NULLIF(TRIM(p.employee_name), ''),
                           NULLIF(TRIM(CONCAT_WS(' ', d.first_name, d.last_name)), '')) AS employeeName,
                       COALESCE(NULLIF(d.designation_name, ''), d.job_title, 'Employee') AS designation
                FROM projects p
                LEFT JOIN employee_details d ON TRIM(d.employee_id) = TRIM(p.employee_id)
                WHERE p.id = ? AND ((p.employee_id IS NOT NULL AND TRIM(p.employee_id) <> '')
                    OR (p.employee_name IS NOT NULL AND TRIM(p.employee_name) <> ''))
                ORDER BY employeeName
                """, projectId);
    }

    private boolean isAssigned(int projectId, String managerName) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM projects
                WHERE id = ? AND FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(project_manager)), ', ', ',')) > 0
                """, Integer.class, projectId, managerName);
        return count != null && count > 0;
    }

    private String currentName(Authentication authentication) {
        String sessionName = CurrentUser.name(authentication);
        if (sessionName != null) return sessionName;
        return jdbc.query("SELECT name FROM portal_users WHERE employee_id = ?", rs ->
                rs.next() ? rs.getString("name") : authentication.getName(), authentication.getName());
    }

    private String text(Map<String, Object> values, String key) {
        Object value = values.get(key);
        return value == null ? "" : value.toString().trim();
    }

    private void requireProjectManager(Authentication authentication) {
        if (!hasRole(authentication, "ROLE_PROJECT_MANAGER") && !hasRole(authentication, "ROLE_MANAGER") && !hasRole(authentication, "ROLE_TEAM_MANAGER")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Project access is available to project managers and administrators.");
        }
    }

    private boolean hasRole(Authentication authentication, String role) {
        return authentication != null && authentication.getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals(role));
    }

    /**
     * A project needs its start and end dates and at least one milestone, and every milestone row needs its
     * MS/WP#, name, start date and end date.
     */
    private static void requireDatesAndMilestone(Map<String, String> body) {
        java.time.LocalDate start = projectDate(body.get("startDate"), "Start date");
        java.time.LocalDate end = projectDate(body.get("endDate"), "End date");
        if (end.isBefore(start)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "End date must be on or after the start date.");
        }
        String json = body.get("milestonesJson");
        List<Map<String, Object>> rows;
        try {
            rows = json == null || json.isBlank() ? List.of()
                    : new com.fasterxml.jackson.databind.ObjectMapper().readValue(json,
                            new com.fasterxml.jackson.core.type.TypeReference<List<Map<String, Object>>>() {});
        } catch (com.fasterxml.jackson.core.JsonProcessingException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Milestone details could not be read.");
        }
        if (rows.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Add at least one milestone.");
        }
        for (Map<String, Object> row : rows) {
            for (String[] field : new String[][] {{"number", "MS/WP#"}, {"name", "MS/WP name"}, {"startDate", "start date"}, {"endDate", "end date"}}) {
                Object value = row.get(field[0]);
                if (value == null || value.toString().isBlank()) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Every milestone needs its " + field[1] + ".");
                }
            }
        }
    }

    private static java.time.LocalDate projectDate(String value, String label) {
        if (value == null || value.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, label + " is required.");
        }
        try {
            return java.time.LocalDate.parse(value.trim().substring(0, Math.min(10, value.trim().length())));
        } catch (java.time.format.DateTimeParseException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid " + label.toLowerCase() + ".");
        }
    }
}
