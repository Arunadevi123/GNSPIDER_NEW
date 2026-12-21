package com.gennext.gnspider.employee;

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
        if (hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_MANAGER")) {
            return jdbc.queryForList("""
                    SELECT id, project_id AS projectId, project_name AS projectName,
                           project_manager AS projectManager, customer_name AS customerName,
                           project_status AS status, project_start_date AS startDate, project_end_date AS endDate,
                           project_location AS location, engagement_type AS engagementType,
                           project_type AS projectType, order_id AS sowNumber, project_scope AS fullName,
                           contact_person AS contactPerson, phone_number AS phoneNumber,
                           email_address AS emailAddress, milestones AS milestonesJson,
                           risks AS risksJson, wfh_eligible AS wfhEligible
                    FROM projects ORDER BY project_name, id
                    """);
        }
        if (hasRole(authentication, "ROLE_EMPLOYEE")) {
            String employeeName = currentName(authentication);
            return jdbc.queryForList("""
                    SELECT id, project_id AS projectId, project_name AS projectName,
                           project_manager AS projectManager, customer_name AS customerName,
                           project_status AS status, project_start_date AS startDate, project_end_date AS endDate,
                           project_location AS location, engagement_type AS engagementType,
                           project_type AS projectType, order_id AS sowNumber, project_scope AS fullName,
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
                                  WHERE TRIM(pa.project_id) = TRIM(projects.project_id)
                                    AND (FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(pa.team_member), ', ', ',')) > 0
                                         OR LOWER(TRIM(pa.team_member)) = LOWER(TRIM(?))))
                       OR EXISTS (SELECT 1 FROM daily_status_report r
                                  WHERE TRIM(r.employee_id) = TRIM(?)
                                    AND CONVERT(TRIM(r.project) USING utf8mb4) COLLATE utf8mb4_general_ci
                                        = CONVERT(TRIM(projects.project_name) USING utf8mb4) COLLATE utf8mb4_general_ci)
                    ORDER BY project_name, id
                    """, authentication.getName(), employeeName, employeeName, employeeName, employeeName, authentication.getName());
        }
        requireProjectManager(authentication);
        String managerName = currentName(authentication);
        return jdbc.queryForList("""
                SELECT id, project_id AS projectId, project_name AS projectName,
                       project_manager AS projectManager, customer_name AS customerName,
                       project_status AS status, project_start_date AS startDate, project_end_date AS endDate,
                       project_location AS location, engagement_type AS engagementType,
                       project_type AS projectType, order_id AS sowNumber, project_scope AS fullName,
                       contact_person AS contactPerson, phone_number AS phoneNumber,
                       email_address AS emailAddress, milestones AS milestonesJson,
                       risks AS risksJson, wfh_eligible AS wfhEligible
                FROM projects WHERE FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(project_manager)), ', ', ',')) > 0
                ORDER BY project_name, id
                """, managerName);
    }

    @GetMapping("/project-managers")
    public List<Map<String, Object>> projectManagers(Authentication authentication) {
        if (!hasRole(authentication, "ROLE_ADMIN") && !hasRole(authentication, "ROLE_MANAGER")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only administrators and delivery managers can select project managers.");
        }
        return jdbc.queryForList("""
                SELECT DISTINCT u.employee_id AS employeeId, u.name AS employeeName
                FROM portal_users u
                JOIN portal_user_roles r ON TRIM(r.employee_id) = TRIM(u.employee_id)
                WHERE UPPER(TRIM(r.role)) IN ('PROJECT_MANAGER', 'TEAM_MANAGER', 'MANAGER')
                  AND NULLIF(TRIM(u.name), '') IS NOT NULL
                ORDER BY u.name
                """);
    }

    @GetMapping("/{id}/execution-plan")
    public Map<String, Object> executionPlan(@PathVariable int id, Authentication authentication) {
        Map<String, Object> project;
        if (hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_MANAGER")) {
            project = findProject(id);
        } else if (hasRole(authentication, "ROLE_EMPLOYEE")) {
            String employeeName = currentName(authentication);
            List<Map<String, Object>> assigned = jdbc.queryForList("""
                    SELECT id, project_id AS projectId, project_name AS projectName,
                           project_start_date AS startDate, project_end_date AS endDate,
                           project_manager AS projectManager, number_of_milestones AS milestones
                    FROM projects WHERE id = ? AND (TRIM(employee_id) = TRIM(?)
                       OR LOWER(TRIM(employee_name)) = LOWER(TRIM(?))
                       OR EXISTS (SELECT 1 FROM employee_projects ep
                                  WHERE ep.project_id = projects.id
                                    AND LOWER(TRIM(ep.employee_name)) = LOWER(TRIM(?)))
                       OR EXISTS (SELECT 1 FROM project_activities pa
                                  WHERE TRIM(pa.project_id) = TRIM(projects.project_id)
                                    AND (FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(pa.team_member), ', ', ',')) > 0
                                         OR LOWER(TRIM(pa.team_member)) = LOWER(TRIM(?))))
                       OR EXISTS (SELECT 1 FROM daily_status_report r
                                  WHERE TRIM(r.employee_id) = TRIM(?)
                                    AND CONVERT(TRIM(r.project) USING utf8mb4) COLLATE utf8mb4_general_ci
                                        = CONVERT(TRIM(projects.project_name) USING utf8mb4) COLLATE utf8mb4_general_ci))
                    """, id, authentication.getName(), employeeName, employeeName, employeeName, employeeName, authentication.getName());
            if (assigned.isEmpty()) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This project is not assigned to your account.");
            project = assigned.get(0);
        } else {
            requireProjectManager(authentication);
            List<Map<String, Object>> assigned = jdbc.queryForList("""
                    SELECT id, project_id AS projectId, project_name AS projectName,
                           project_start_date AS startDate, project_end_date AS endDate,
                           project_manager AS projectManager, number_of_milestones AS milestones
                    FROM projects WHERE id = ? AND FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(project_manager)), ', ', ',')) > 0
                    """, id, currentName(authentication));
            if (assigned.isEmpty()) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This project is not assigned to your account.");
            project = assigned.get(0);
        }
        String projectCode = String.valueOf(project.getOrDefault("projectId", ""));
        project.put("activities", jdbc.queryForList("""
                SELECT milestone_number AS milestoneNumber, milestone_name AS milestoneName,
                       activity_id AS activityId, activity, team_member AS teamMember,
                       deliverable, start_date AS startDate, end_date AS endDate,
                       loading AS resourceLoading, delay, activity_status AS activityStatus
                FROM project_activities
                WHERE TRIM(project_id) = TRIM(?)
                ORDER BY CAST(NULLIF(milestone_number, '') AS UNSIGNED), id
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
        for (Map<String, Object> activity : activities) {
            jdbc.update("""
                    INSERT INTO project_activities (project_id, project_name, project_manager,
                        milestone_name, activity_id, team_member, deliverable, start_date, end_date,
                        loading, delay, activity_status, activity, milestone_number,
                        project_start_date, project_end_date, number_of_milestones)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """, projectCode, project.get("projectName"), project.get("projectManager"),
                    blankToNull(text(activity, "milestoneName")), blankToNull(text(activity, "activityId")),
                    blankToNull(text(activity, "teamMember")), blankToNull(text(activity, "deliverable")),
                    blankToNull(text(activity, "startDate")), blankToNull(text(activity, "endDate")),
                    blankToNull(text(activity, "resourceLoading")), blankToNull(text(activity, "delay")),
                    blankToNull(text(activity, "activityStatus")), blankToNull(text(activity, "activity")),
                    blankToNull(text(activity, "milestoneNumber")), project.get("startDate"), project.get("endDate"),
                    String.valueOf(milestoneCount));
        }
        return executionPlan(id, authentication);
    }

    private Map<String, Object> findProject(int id) {
        try {
            return jdbc.queryForMap("""
                    SELECT id, project_id AS projectId, project_name AS projectName,
                           project_start_date AS startDate, project_end_date AS endDate,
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
        String projectManager = normalizedManagers(required(body, "projectManager"));
        if (projectManager.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "projectManager is required.");
        }
        jdbc.update("""
                INSERT INTO projects (project_type, project_id, order_id, project_name, project_scope,
                    project_location, project_start_date, project_end_date, project_manager, engagement_type,
                    customer_name, contact_person, phone_number, email_address, milestones, risks,
                    project_status, wfh_eligible)
                VALUES (?, ?, ?, ?, ?, ?, NULLIF(?, ''), NULLIF(?, ''), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, value(body, "projectType"), value(body, "projectId"), value(body, "sowNumber"),
                required(body, "projectName"), value(body, "fullName"), value(body, "location"),
                value(body, "startDate"), value(body, "endDate"), projectManager,
                value(body, "engagementType"), value(body, "customerName"), value(body, "contactPerson"),
                value(body, "phoneNumber"), value(body, "emailAddress"), value(body, "milestonesJson"),
                value(body, "risksJson"), defaultValue(body, "status", "In-Progress"), value(body, "wfhEligible"));
        Long id = jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
        if (value(body, "projectId").isBlank()) {
            jdbc.update("UPDATE projects SET project_id = ? WHERE id = ?", "PRJ-" + id, id);
        }
        return project(id);
    }

    @PutMapping("/{id}")
    @Transactional
    public Map<String, Object> update(@PathVariable int id, @RequestBody Map<String, String> body,
            Authentication authentication) {
        requireProjectEditor(authentication);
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
                value(body, "engagementType"), value(body, "customerName"), value(body, "contactPerson"),
                value(body, "phoneNumber"), value(body, "emailAddress"), value(body, "milestonesJson"),
                value(body, "risksJson"), defaultValue(body, "status", "In-Progress"), value(body, "wfhEligible"), id) == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found.");
        }
        return project((long) id);
    }

    @DeleteMapping("/{id}")
    @Transactional
    public void delete(@PathVariable int id, Authentication authentication) {
        requireProjectEditor(authentication);
        if (jdbc.update("DELETE FROM projects WHERE id = ?", id) == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Project not found.");
        }
    }

    private Map<String, Object> project(long id) {
        return jdbc.queryForMap("""
                SELECT id, project_id AS projectId, project_name AS projectName,
                       project_manager AS projectManager, customer_name AS customerName,
                       project_status AS status, project_start_date AS startDate, project_end_date AS endDate,
                       project_location AS location, engagement_type AS engagementType,
                       project_type AS projectType, order_id AS sowNumber, project_scope AS fullName,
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
}
