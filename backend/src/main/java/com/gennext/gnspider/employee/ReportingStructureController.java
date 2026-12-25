package com.gennext.gnspider.employee;

import com.gennext.gnspider.auth.CurrentUser;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@RestController
@RequestMapping("/api/reporting-structure")
public class ReportingStructureController {
    private final JdbcTemplate jdbc;

    public ReportingStructureController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    public Map<String, Object> get(@RequestParam(required = false) String manager, Authentication authentication) {
        boolean admin = hasRole(authentication, "ROLE_ADMIN");
        boolean managerRole = hasRole(authentication, "ROLE_MANAGER") || hasRole(authentication, "ROLE_TEAM_MANAGER");
        boolean projectManagerRole = hasRole(authentication, "ROLE_PROJECT_MANAGER");
        boolean employeeRole = hasRole(authentication, "ROLE_EMPLOYEE");
        if (!admin && !managerRole && !projectManagerRole && !employeeRole) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to view reporting structure.");
        }

        String sessionName = CurrentUser.name(authentication);
        String ownName = sessionName != null ? sessionName : jdbc.query("SELECT name FROM portal_users WHERE employee_id = ?", rs ->
                rs.next() ? rs.getString("name") : authentication.getName(), authentication.getName());
        String employeeManager = employeeRole ? jdbc.query("""
                SELECT COALESCE(NULLIF(TRIM(reporting_manager), ''), '')
                FROM employee_details
                WHERE TRIM(employee_id) = TRIM(?)
                ORDER BY id DESC LIMIT 1
                """, rs -> rs.next() ? rs.getString(1) : "", authentication.getName()) : "";
        List<String> availableManagers = jdbc.queryForList("""
                        SELECT managerName FROM (
                            SELECT DISTINCT TRIM(reporting_manager) AS managerName
                            FROM employee_details
                            WHERE reporting_manager IS NOT NULL AND TRIM(reporting_manager) <> ''
                            UNION
                            SELECT DISTINCT TRIM(project_manager) AS managerName
                            FROM projects
                            WHERE project_manager IS NOT NULL AND TRIM(project_manager) <> ''
                        ) available_managers
                        ORDER BY managerName
                        """, String.class).stream()
                // A project can have several managers stored as "Name A, Name B".
                .flatMap(names -> Arrays.stream(names.split(",")))
                .map(String::trim).filter(name -> !name.isEmpty())
                .collect(Collectors.collectingAndThen(
                        Collectors.toCollection(() -> new TreeSet<>(String.CASE_INSENSITIVE_ORDER)), List::copyOf));
        List<String> managers = admin || managerRole
                ? availableManagers
                : employeeRole
                        ? (employeeManager.isBlank() ? List.of() : List.of(employeeManager))
                        : List.of(ownName);
        // Admins and manager roles can browse any reporting team.
        String requestedManager = manager == null ? "" : manager.trim();
        String selectedManager;
        if (admin || managerRole) {
            selectedManager = requestedManager.isBlank() && managerRole ? ownName : requestedManager;
        } else {
            selectedManager = employeeRole ? employeeManager : ownName;
        }
        String reportsTo = selectedManager.isBlank() ? "" : jdbc.query("""
                SELECT COALESCE(NULLIF(TRIM(d.reporting_manager), ''), '')
                FROM employee_details d
                JOIN (SELECT MAX(id) AS latest_id
                      FROM employee_details WHERE employee_id IS NOT NULL AND TRIM(employee_id) <> ''
                      GROUP BY TRIM(employee_id)) latest ON latest.latest_id = d.id
                WHERE LOWER(TRIM(CONCAT_WS(' ', NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                    NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined')))) = LOWER(TRIM(?))
                ORDER BY d.id DESC LIMIT 1
                """, rs -> rs.next() ? rs.getString(1) : "", selectedManager);
        List<Map<String, Object>> reportsToDetails = reportsTo.isBlank() || reportsTo.equalsIgnoreCase("NA")
                ? List.of()
                : jdbc.queryForList("""
                        SELECT TRIM(d.employee_id) AS employeeId,
                               TRIM(CONCAT_WS(' ', NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                                   NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined'))) AS employeeName,
                               COALESCE(NULLIF(d.designation_name, ''), NULLIF(d.job_title, ''),
                                   (SELECT NULLIF(NULLIF(TRIM(prior.job_title), ''), 'undefined')
                                    FROM employee_details prior
                                    WHERE TRIM(prior.employee_id) = TRIM(d.employee_id)
                                      AND prior.job_title IS NOT NULL AND TRIM(prior.job_title) <> ''
                                    ORDER BY prior.id DESC LIMIT 1), 'Employee') AS designation,
                               CONCAT_WS(', ',
                                   (SELECT GROUP_CONCAT(DISTINCT TRIM(p.project_name)
                                       ORDER BY TRIM(p.project_name) SEPARATOR ', ')
                                    FROM projects p
                                    WHERE p.project_name IS NOT NULL AND TRIM(p.project_name) <> ''
                                      AND (TRIM(p.employee_id) = TRIM(d.employee_id)
                                        OR FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(p.project_manager)), ', ', ',')) > 0)),
                                   (SELECT GROUP_CONCAT(DISTINCT TRIM(ep.project_name)
                                       ORDER BY TRIM(ep.project_name) SEPARATOR ', ')
                                    FROM employee_projects ep
                                    WHERE ep.project_name IS NOT NULL AND TRIM(ep.project_name) <> ''
                                      AND LOWER(TRIM(ep.employee_name)) = LOWER(TRIM(CONCAT_WS(' ',
                                          NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                                          NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined'))))),
                                   (SELECT GROUP_CONCAT(DISTINCT TRIM(pa.project_name)
                                       ORDER BY TRIM(pa.project_name) SEPARATOR ', ')
                                    FROM project_activities pa
                                    WHERE pa.project_name IS NOT NULL AND TRIM(pa.project_name) <> ''
                                      AND (FIND_IN_SET(LOWER(TRIM(CONCAT_WS(' ',
                                               NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                                               NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined')))),
                                               REPLACE(LOWER(pa.team_member), ', ', ',')) > 0
                                           OR LOWER(TRIM(pa.team_member)) = LOWER(TRIM(CONCAT_WS(' ',
                                               NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                                               NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined')))))),
                                   (SELECT GROUP_CONCAT(DISTINCT TRIM(r.project)
                                       ORDER BY TRIM(r.project) SEPARATOR ', ')
                                    FROM daily_status_report r
                                    WHERE TRIM(r.employee_id) = TRIM(d.employee_id)
                                      AND r.project IS NOT NULL AND TRIM(r.project) <> '')
                               ) AS projectName
                        FROM employee_details d
                        WHERE LOWER(TRIM(CONCAT_WS(' ', NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                            NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined')))) = LOWER(TRIM(?))
                          AND d.employee_id IS NOT NULL AND TRIM(d.employee_id) <> ''
                        ORDER BY d.id DESC LIMIT 1
                        """, reportsTo, reportsTo);
        List<Map<String, Object>> team;
        if (managerRole || employeeRole || admin) {
            team = jdbc.queryForList("""
                    SELECT TRIM(d.employee_id) AS employeeId,
                           TRIM(CONCAT_WS(' ', NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                               NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined'))) AS employeeName,
                           COALESCE(NULLIF(d.designation_name, ''), d.job_title, 'Employee') AS designation,
                           CONCAT_WS(', ',
                               (SELECT GROUP_CONCAT(DISTINCT TRIM(p.project_name)
                                   ORDER BY TRIM(p.project_name) SEPARATOR ', ')
                                FROM projects p
                                WHERE p.project_name IS NOT NULL AND TRIM(p.project_name) <> ''
                                  AND (TRIM(p.employee_id) = TRIM(d.employee_id)
                                    OR LOWER(TRIM(REPLACE(p.employee_name, ' undefined', ''))) =
                                       LOWER(TRIM(CONCAT_WS(' ', NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                                           NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined')))))),
                               (SELECT GROUP_CONCAT(DISTINCT TRIM(ep.project_name)
                                   ORDER BY TRIM(ep.project_name) SEPARATOR ', ')
                                FROM employee_projects ep
                                WHERE ep.project_name IS NOT NULL AND TRIM(ep.project_name) <> ''
                                  AND LOWER(TRIM(ep.employee_name)) = LOWER(TRIM(CONCAT_WS(' ',
                                      NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                                      NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined'))))),
                               (SELECT GROUP_CONCAT(DISTINCT TRIM(pa.project_name)
                                   ORDER BY TRIM(pa.project_name) SEPARATOR ', ')
                                FROM project_activities pa
                                WHERE pa.project_name IS NOT NULL AND TRIM(pa.project_name) <> ''
                                  AND (FIND_IN_SET(LOWER(TRIM(CONCAT_WS(' ',
                                           NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                                           NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined')))),
                                           REPLACE(LOWER(pa.team_member), ', ', ',')) > 0
                                       OR LOWER(TRIM(pa.team_member)) = LOWER(TRIM(CONCAT_WS(' ',
                                           NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                                           NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined')))))),
                               (SELECT GROUP_CONCAT(DISTINCT TRIM(r.project)
                                   ORDER BY TRIM(r.project) SEPARATOR ', ')
                                FROM daily_status_report r
                                WHERE TRIM(r.employee_id) = TRIM(d.employee_id)
                                  AND r.project IS NOT NULL AND TRIM(r.project) <> '')
                           ) AS projectName
                    FROM employee_details d
                    JOIN (SELECT MAX(id) AS latest_id
                          FROM employee_details WHERE employee_id IS NOT NULL AND TRIM(employee_id) <> ''
                          GROUP BY TRIM(employee_id)) latest ON latest.latest_id = d.id
                    WHERE LOWER(TRIM(d.reporting_manager)) = LOWER(TRIM(?))
                      AND LOWER(TRIM(CONCAT_WS(' ', NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                          NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined')))) <> LOWER(TRIM(?))
                    ORDER BY employeeName
                    """, selectedManager, selectedManager);
        } else {
            team = selectedManager.isBlank() ? List.of() : jdbc.queryForList("""
                    SELECT p.employee_id AS employeeId,
                           COALESCE(NULLIF(TRIM(p.employee_name), ''),
                               NULLIF(TRIM(CONCAT_WS(' ', d.first_name, d.last_name)), '')) AS employeeName,
                           COALESCE(NULLIF(d.designation_name, ''), d.job_title, 'Employee') AS designation,
                           p.project_name AS projectName
                    FROM projects p
                    LEFT JOIN employee_details d ON TRIM(d.employee_id) = TRIM(p.employee_id)
                    WHERE FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(p.project_manager)), ', ', ',')) > 0
                      AND ((p.employee_id IS NOT NULL AND TRIM(p.employee_id) <> '')
                           OR (p.employee_name IS NOT NULL AND TRIM(p.employee_name) <> ''))
                    ORDER BY employeeName, p.project_name
                    """, selectedManager);
        }
        return Map.of("managers", managers, "selectedManager", selectedManager, "reportsTo", reportsTo,
                "reportsToDetails", reportsToDetails, "team", team);
    }

    private boolean hasRole(Authentication authentication, String role) {
        return authentication != null && authentication.getAuthorities().stream().anyMatch(authority -> authority.getAuthority().equals(role));
    }

}
