package com.gennext.gnspider.workforce;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** Read-only adapters for existing HRMS data tables that do not yet have typed APIs. */
@RestController
@RequestMapping("/api/legacy")
public class LegacyModuleDataController {
    private final JdbcTemplate jdbc;
    public LegacyModuleDataController(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @GetMapping("/{module}")
    public List<Map<String, Object>> list(@PathVariable String module, Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        String id = auth.getName();
        String name = jdbc.query("SELECT name FROM portal_users WHERE employee_id = ?", rs -> rs.next() ? rs.getString(1) : id, id);
        boolean admin = role(auth, "ROLE_ADMIN");
        boolean hr = role(auth, "ROLE_HR");
        boolean manager = role(auth, "ROLE_MANAGER") || role(auth, "ROLE_TEAM_MANAGER")
                || role(auth, "ROLE_PROJECT_MANAGER") || role(auth, "ROLE_DELIVERY_MANAGER");
        String sql;
        Object[] args = new Object[0];
        switch (module) {
            case "announcements" -> sql = "SELECT id, important_deadlines AS importantDeadlines, organization_achievements AS organizationAchievements, training_announcements AS trainingAnnouncements, upcoming_events AS upcomingEvents, policies_changes AS policiesChanges, new_openings AS newOpenings, new_joiners_information AS newJoinersInformation FROM announcements ORDER BY id DESC";
            case "tickets" -> {
                String select = "SELECT id, ticket_number AS number, ticket_type AS type, ticket_priority AS priority, ticket_description AS description, ticket_created_employee_name AS createdBy, ticket_created_employee_id AS employeeId, ticket_assign_to AS assignTo, ticket_assign_to_id AS assigneeId, reporting_manager AS manager, hr_remarks AS hrRemarks, manager_remarks AS managerRemarks, employee_remarks AS employeeRemarks, resolver_remarks AS supportComments, ticket_status AS status, ticket_image AS image, created_at AS created, updated_at AS updated FROM helpdesk";
                if (admin || hr || manager || role(auth, "ROLE_EMPLOYEE")) sql = select + " ORDER BY created_at DESC, id DESC";
                else { sql = select + " WHERE TRIM(ticket_created_employee_id) = TRIM(?) OR TRIM(ticket_assign_to_id) = TRIM(?) ORDER BY created_at DESC, id DESC"; args = new Object[]{id, id}; }
            }
            case "referrals" -> {
                String select = "SELECT id, DATE_FORMAT(date, '%Y-%m-%d') AS date, employee_name AS empName, employee_id AS employeeId, candidate_name AS candidate, candidate_email AS email, candidate_contact_number AS contact, current_company AS company, yoe, relevant_skills AS skills, referral_source AS source, status, shortlist_status AS shortlistStatus FROM employee_referrals";
                if (admin || hr) sql = select + " ORDER BY date DESC, id DESC";
                else { sql = select + " WHERE TRIM(employee_id) = TRIM(?) ORDER BY date DESC, id DESC"; args = new Object[]{id}; }
            }
            case "interview-process", "interview-feedback", "selected-candidates" -> {
                String select = "SELECT id, candidate_id AS candidateId, DATE_FORMAT(interview_date, '%Y-%m-%d') AS date, employee_name AS empName, employee_id AS employeeId, candidate_name AS candidate, candidate_email AS email, candidate_contact_number AS contact, yoe, request_id AS requestId, interview_round AS interviewRound, remarks, status, mode, hr_round AS hrRound, assigned_employee AS assignedEmployee, hr_remarks AS hrRemarks, hr_status AS hrStatus, feedback, feedback_id AS feedbackId, rating, feedback_status AS feedbackStatus, result_status AS resultStatus, result_remarks AS resultRemarks, final_expected_ctc AS finalExpectedCtc, final_notice_period AS finalNoticePeriod, DATE_FORMAT(final_joining_date, '%Y-%m-%d') AS finalJoiningDate, technical_skills_rating AS technicalSkillsRating, selection_recommendation AS selectionRecommendation, meeting_link AS meetingLink, final_hr_result AS finalHrResult FROM interview_process";
                String where = module.equals("selected-candidates") ? " WHERE LOWER(COALESCE(result_status, '')) LIKE '%select%' OR LOWER(COALESCE(final_hr_result, '')) LIKE '%select%'" : "";
                if (!admin && !hr) {
                    // Everyone else sees only candidates they referred or are assigned to interview.
                    String mine = "(TRIM(employee_id) = TRIM(?) OR LOWER(TRIM(assigned_employee)) IN (LOWER(TRIM(?)), LOWER(TRIM(?)))"
                            + " OR FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(COALESCE(assigned_employee, ''))), ', ', ',')) > 0)";
                    where = where.isEmpty() ? " WHERE " + mine : " WHERE (" + where.substring(7) + ") AND " + mine;
                    args = new Object[]{id, id, name, name};
                }
                sql = select + where + " ORDER BY interview_date DESC, id DESC";
                if (!admin && !hr) {
                    List<Map<String, Object>> rows = jdbc.queryForList(sql, args);
                    // Pay and HR notes stay with HR.
                    rows.forEach(row -> { row.remove("finalExpectedCtc"); row.remove("hrRemarks"); row.remove("hrStatus"); row.remove("finalHrResult"); });
                    return rows;
                }
            }
            case "job-opportunities" -> { sql = "SELECT id, request_id AS requestId, DATE_FORMAT(submitted_date, '%Y-%m-%d') AS date, role, yoe, skills, application_tool AS applicationTool, roles_responsibilities AS responsibilities, location, status FROM job_opportunity ORDER BY submitted_date DESC, id DESC"; }
            case "resource-requests" -> {
                if (!admin && !hr && !manager && !role(auth, "ROLE_PROJECT_MANAGER")) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have access to resource requests.");
                sql = "SELECT id, request_id AS requestId, DATE_FORMAT(requested_date, '%Y-%m-%d') AS date, requested_by AS requestedBy, role, skillset, yoe, location, status, hr_status AS hrStatus, hr_remarks AS hrRemarks, reject_reason AS rejectReason FROM resource_request";
                if (!admin && !hr) { sql += " WHERE LOWER(TRIM(requested_by)) = LOWER(TRIM(?))"; args = new Object[]{name}; }
                sql += " ORDER BY requested_date DESC, id DESC";
            }
            case "performance" -> {
                String select = "SELECT id, employee_id AS employeeId, employee_name AS employeeName, manager_name AS manager, assessment_year AS assessmentYear, appraisal_cycle AS appraisalCycle, pms_stage AS stage, average_rating AS rating, designation, designation_change AS designationChange, level_change AS levelChange, DATE_FORMAT(start_date, '%Y-%m-%d') AS startDate, DATE_FORMAT(end_date, '%Y-%m-%d') AS endDate, DATE_FORMAT(salary_revision_date, '%Y-%m-%d') AS salaryRevisionDate FROM pmstable";
                if (admin || hr) sql = select + " ORDER BY assessment_year DESC, employee_name";
                else if (manager) { sql = select + " WHERE LOWER(TRIM(manager_name)) = LOWER(TRIM(?)) ORDER BY assessment_year DESC, employee_name"; args = new Object[]{name}; }
                else { sql = select + " WHERE TRIM(employee_id) = TRIM(?) ORDER BY assessment_year DESC, employee_name"; args = new Object[]{id}; }
            }
            // Release notes are company-wide information. All authenticated employees may read them;
            // write operations are restricted to admins and managers.
            case "release-notes" -> sql = "SELECT id, product_name AS product, ev AS oldVersion, nv AS version, DATE_FORMAT(release_date, '%Y-%m-%d') AS date, heighlights AS highlights, new_features AS newFeatures, improvements, bug_fixes AS bugFixes, deprecations, updated_by AS updatedBy FROM hrms_release_notes ORDER BY release_date DESC, id DESC";
            case "onboarding" -> {
                requireHr(auth);
                sql = "SELECT id, candidate_name AS candidateName, candidate_email AS email, "
                        + "candidate_contact_number AS contact, designation, mail_status AS mailStatus, "
                        + "reporting_manager AS reportingManager, created_at AS createdAt, updated_at AS updatedAt "
                        + "FROM onboarding_details ORDER BY created_at DESC, id DESC";
            }
            default -> throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Unknown data module.");
        }
        return jdbc.queryForList(sql, args);
    }

    @PutMapping("/announcements")
    public Map<String, Object> saveAnnouncements(@RequestBody Map<String, String> values, Authentication auth) {
        if (!role(auth, "ROLE_ADMIN") && !role(auth, "ROLE_HR")) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "HR or admin access is required.");
        String[] fields = {"importantDeadlines", "organizationAchievements", "trainingAnnouncements", "upcomingEvents", "policiesChanges", "newOpenings", "newJoinersInformation"};
        String[] columns = {"important_deadlines", "organization_achievements", "training_announcements", "upcoming_events", "policies_changes", "new_openings", "new_joiners_information"};
        Object[] params = new Object[fields.length];
        for (int i = 0; i < fields.length; i++) params[i] = values.getOrDefault(fields[i], "");
        Long latestId = jdbc.query("SELECT id FROM announcements ORDER BY id DESC LIMIT 1", rs -> rs.next() ? rs.getLong(1) : null);
        if (latestId == null) {
            jdbc.update("INSERT INTO announcements (" + String.join(",", columns) + ") VALUES (?,?,?,?,?,?,?)", params);
        } else {
            Object[] updateParams = Arrays.copyOf(params, params.length + 1);
            updateParams[params.length] = latestId;
            jdbc.update("UPDATE announcements SET important_deadlines=?, organization_achievements=?, training_announcements=?, upcoming_events=?, policies_changes=?, new_openings=?, new_joiners_information=? WHERE id=?", updateParams);
        }
        return jdbc.queryForMap("SELECT id, important_deadlines AS importantDeadlines, organization_achievements AS organizationAchievements, training_announcements AS trainingAnnouncements, upcoming_events AS upcomingEvents, policies_changes AS policiesChanges, new_openings AS newOpenings, new_joiners_information AS newJoinersInformation FROM announcements ORDER BY id DESC LIMIT 1");
    }

    @PostMapping("/{module}")
    @Transactional
    public Map<String, Object> create(@PathVariable String module,
            @RequestBody Map<String, String> body, Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        String employeeId = auth.getName();
        String name = jdbc.query("SELECT name FROM portal_users WHERE employee_id = ?", rs -> rs.next() ? rs.getString(1) : employeeId, employeeId);
        String requestId = "GN-" + System.currentTimeMillis();
        switch (module) {
            case "tickets" -> {
                String type = required(body, "type");
                String priority = required(body, "priority");
                String description = required(body, "description");
                if (description.length() > 500) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "description must be 500 characters or fewer.");
                }
                String ticketNumber = "TK-" + System.currentTimeMillis();
                String reportingManager = jdbc.query(
                        "SELECT reporting_manager FROM employee_details WHERE TRIM(employee_id) = TRIM(?) ORDER BY id DESC LIMIT 1",
                        rs -> rs.next() ? rs.getString(1) : null, employeeId);
                jdbc.update("""
                        INSERT INTO helpdesk (ticket_number, ticket_type, ticket_priority, ticket_description,
                            ticket_status, ticket_created_employee_name, ticket_created_employee_id, reporting_manager)
                        VALUES (?, ?, ?, ?, 'New', ?, ?, ?)
                        """, ticketNumber, type, priority, description, name, employeeId, reportingManager);
                return jdbc.queryForMap("""
                        SELECT id, ticket_number AS number, ticket_type AS type, ticket_priority AS priority,
                               ticket_description AS description, ticket_created_employee_name AS createdBy,
                               ticket_created_employee_id AS employeeId, ticket_assign_to AS assignTo, ticket_assign_to_id AS assigneeId,
                               reporting_manager AS manager, hr_remarks AS hrRemarks, manager_remarks AS managerRemarks,
                               employee_remarks AS employeeRemarks, resolver_remarks AS supportComments,
                               ticket_status AS status, created_at AS created
                        FROM helpdesk WHERE id = LAST_INSERT_ID()
                        """);
            }
            case "resource-requests" -> {
                if (!role(auth, "ROLE_ADMIN") && !role(auth, "ROLE_HR") && !role(auth, "ROLE_MANAGER")
                        && !role(auth, "ROLE_TEAM_MANAGER") && !role(auth, "ROLE_PROJECT_MANAGER")) {
                    throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have access to resource requests.");
                }
                jdbc.update("INSERT INTO resource_request (request_id, requested_date, requested_by, role, skillset, yoe, location, status, hr_status) VALUES (?, COALESCE(?, CURRENT_DATE()), ?, ?, ?, ?, ?, 'Request Pending', 'Pending')",
                        requestId, blankToNull(body.get("date")), name, required(body, "role"), body.get("skillset"), body.get("yoe"), body.get("location"));
                return jdbc.queryForMap("SELECT id, request_id AS requestId, DATE_FORMAT(requested_date, '%Y-%m-%d') AS date, requested_by AS requestedBy, role, skillset, yoe, location, status, hr_status AS hrStatus, hr_remarks AS hrRemarks, reject_reason AS rejectReason FROM resource_request WHERE id = LAST_INSERT_ID()");
            }
            case "job-opportunities" -> {
                jdbc.update("INSERT INTO job_opportunity (request_id, submitted_date, role, yoe, skills, application_tool, roles_responsibilities, location, status) VALUES (?, COALESCE(?, CURRENT_DATE()), ?, ?, ?, ?, ?, ?, ?)",
                        requestId, blankToNull(body.get("date")), required(body, "role"), body.get("yoe"), body.get("skills"), body.get("applicationTool"), body.get("responsibilities"), body.get("location"), defaultValue(body.get("status"), "Open"));
                return jdbc.queryForMap("SELECT id, request_id AS requestId, DATE_FORMAT(submitted_date, '%Y-%m-%d') AS date, role, yoe, skills, application_tool AS applicationTool, roles_responsibilities AS responsibilities, location, status FROM job_opportunity WHERE id = LAST_INSERT_ID()");
            }
            case "referrals" -> {
                jdbc.update("INSERT INTO employee_referrals (date, employee_name, employee_id, candidate_name, candidate_email, candidate_contact_number, current_company, yoe, relevant_skills, referral_source, status, shortlist_status) VALUES (COALESCE(?, CURRENT_DATE()), ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Pending')",
                        blankToNull(body.get("date")), name, employeeId, required(body, "candidate"), body.get("email"), body.get("contact"), body.get("company"), body.get("yoe"), body.get("skills"), body.get("source"));
                return jdbc.queryForMap("SELECT id, DATE_FORMAT(date, '%Y-%m-%d') AS date, employee_name AS empName, employee_id AS employeeId, candidate_name AS candidate, candidate_email AS email, candidate_contact_number AS contact, current_company AS company, yoe, relevant_skills AS skills, referral_source AS source, status, shortlist_status AS shortlistStatus FROM employee_referrals WHERE id = LAST_INSERT_ID()");
            }
            case "release-notes" -> {
                requireReleaseNotesCreator(auth);
                requireVersionTwo(body.get("version"));
                jdbc.update("INSERT INTO hrms_release_notes (product_name, ev, nv, release_date, heighlights, new_features, improvements, bug_fixes, deprecations, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        required(body, "product"), body.get("oldVersion"), required(body, "version"), blankToNull(body.get("date")), body.get("highlights"), body.get("newFeatures"), body.get("improvements"), body.get("bugFixes"), body.get("deprecations"), name);
                return jdbc.queryForMap("SELECT id, product_name AS product, ev AS oldVersion, nv AS version, DATE_FORMAT(release_date, '%Y-%m-%d') AS date, heighlights AS highlights, new_features AS newFeatures, improvements, bug_fixes AS bugFixes, deprecations, updated_by AS updatedBy FROM hrms_release_notes WHERE id = LAST_INSERT_ID()");
            }
            default -> throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This module does not accept new records.");
        }
    }

    @PutMapping("/{module}/{recordId}")
    @Transactional
    public Map<String, Object> updateReleaseNote(@PathVariable String module, @PathVariable long recordId,
            @RequestBody Map<String, String> body, Authentication auth) {
        if ("tickets".equals(module)) {
            if (auth == null || !auth.isAuthenticated()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
            String description = required(body, "description");
            if (description.length() > 500) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "description must be 500 characters or fewer.");
            int updated = jdbc.update("UPDATE helpdesk SET ticket_type=?, ticket_priority=?, ticket_description=? WHERE id=? AND TRIM(ticket_created_employee_id)=TRIM(?) AND LOWER(TRIM(ticket_status))='new'",
                    required(body, "type"), required(body, "priority"), description, recordId, auth.getName());
            if (updated == 0) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only your new tickets can be edited.");
            return jdbc.queryForMap("SELECT id, ticket_number AS number, ticket_type AS type, ticket_priority AS priority, ticket_description AS description, ticket_created_employee_name AS createdBy, ticket_created_employee_id AS employeeId, ticket_assign_to AS assignTo, ticket_assign_to_id AS assigneeId, reporting_manager AS manager, hr_remarks AS hrRemarks, manager_remarks AS managerRemarks, employee_remarks AS employeeRemarks, resolver_remarks AS supportComments, ticket_status AS status, ticket_image AS image, created_at AS created, updated_at AS updated FROM helpdesk WHERE id=?", recordId);
        }
        if (!"release-notes".equals(module)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This module does not support updates.");
        requireReleaseNotesManager(auth);
        requireVersionTwo(body.get("version"));
        jdbc.update("UPDATE hrms_release_notes SET product_name=?, ev=?, nv=?, release_date=?, heighlights=?, new_features=?, improvements=?, bug_fixes=?, deprecations=? WHERE id=?",
                required(body, "product"), body.get("oldVersion"), required(body, "version"), blankToNull(body.get("date")),
                body.get("highlights"), body.get("newFeatures"), body.get("improvements"), body.get("bugFixes"), body.get("deprecations"), recordId);
        return jdbc.queryForMap("SELECT id, product_name AS product, ev AS oldVersion, nv AS version, DATE_FORMAT(release_date, '%Y-%m-%d') AS date, heighlights AS highlights, new_features AS newFeatures, improvements, bug_fixes AS bugFixes, deprecations, updated_by AS updatedBy FROM hrms_release_notes WHERE id=?", recordId);
    }

    @PutMapping("/tickets/{recordId}/assign")
    @Transactional
    public Map<String, Object> assignTicket(@PathVariable long recordId,
            @RequestBody Map<String, String> body, Authentication auth) {
        if (auth == null || !auth.isAuthenticated() || !role(auth, "ROLE_ADMIN"))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only admins can assign tickets.");
        String employeeId = required(body, "employeeId");
        Map<String, Object> employee = jdbc.query("""
                SELECT u.employee_id AS employeeId, u.name AS employeeName
                FROM portal_users u WHERE TRIM(u.employee_id) = TRIM(?)
                AND EXISTS (SELECT 1 FROM employee_details d WHERE TRIM(d.employee_id) = TRIM(u.employee_id))
                AND EXISTS (SELECT 1 FROM portal_user_roles r WHERE TRIM(r.employee_id) = TRIM(u.employee_id) AND UPPER(TRIM(r.role)) = 'EMPLOYEE')
                LIMIT 1
                """, rs -> rs.next() ? Map.of("employeeId", rs.getString("employeeId"), "employeeName", rs.getString("employeeName")) : null,
                employeeId);
        if (employee == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a valid employee.");
        int updated = jdbc.update("""
                UPDATE helpdesk SET ticket_assign_to = ?, ticket_assign_to_id = ?, ticket_status = 'In Progress'
                WHERE id = ? AND LOWER(TRIM(ticket_status)) NOT IN ('completed', 'closed', 'resolved')
                """, employee.get("employeeName"), employee.get("employeeId"), recordId);
        if (updated == 0) throw new ResponseStatusException(HttpStatus.CONFLICT, "Ticket not found or already solved.");
        return jdbc.queryForMap("SELECT id, ticket_number AS number, ticket_type AS type, ticket_priority AS priority, ticket_description AS description, ticket_created_employee_name AS createdBy, ticket_created_employee_id AS employeeId, ticket_assign_to AS assignTo, ticket_assign_to_id AS assigneeId, reporting_manager AS manager, hr_remarks AS hrRemarks, manager_remarks AS managerRemarks, employee_remarks AS employeeRemarks, resolver_remarks AS supportComments, ticket_status AS status, ticket_image AS image, created_at AS created, updated_at AS updated FROM helpdesk WHERE id = ?", recordId);
    }

    @PutMapping("/tickets/{recordId}/hr-remarks")
    @Transactional
    public Map<String, Object> updateTicketHrRemarks(@PathVariable long recordId,
            @RequestBody Map<String, String> body, Authentication auth) {
        requireHr(auth);
        String remarks = body.getOrDefault("hrRemarks", "").trim();
        if (remarks.length() > 2000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "HR remarks must be 2000 characters or fewer.");
        }
        Integer exists = jdbc.queryForObject("SELECT COUNT(*) FROM helpdesk WHERE id = ?", Integer.class, recordId);
        if (exists == null || exists == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Ticket not found.");
        jdbc.update("UPDATE helpdesk SET hr_remarks = ? WHERE id = ?", blankToNull(remarks), recordId);
        return jdbc.queryForMap("SELECT id, ticket_number AS number, ticket_type AS type, ticket_priority AS priority, ticket_description AS description, ticket_created_employee_name AS createdBy, ticket_created_employee_id AS employeeId, ticket_assign_to AS assignTo, ticket_assign_to_id AS assigneeId, reporting_manager AS manager, hr_remarks AS hrRemarks, manager_remarks AS managerRemarks, employee_remarks AS employeeRemarks, resolver_remarks AS supportComments, ticket_status AS status, ticket_image AS image, created_at AS created, updated_at AS updated FROM helpdesk WHERE id = ?", recordId);
    }

    @PutMapping("/tickets/{recordId}/solve")
    @Transactional
    public Map<String, Object> solveTicket(@PathVariable long recordId, Authentication auth) {
        if (auth == null || !auth.isAuthenticated()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        boolean admin = role(auth, "ROLE_ADMIN");
        boolean manager = role(auth, "ROLE_MANAGER") || role(auth, "ROLE_TEAM_MANAGER")
                || role(auth, "ROLE_PROJECT_MANAGER") || role(auth, "ROLE_DELIVERY_MANAGER");
        boolean employee = role(auth, "ROLE_EMPLOYEE");
        if (!admin && !manager && !employee)
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only employees, managers and admins can solve tickets.");
        int updated;
        if (admin) {
            updated = jdbc.update("""
                    UPDATE helpdesk SET ticket_status = 'Closed'
                    WHERE id = ? AND LOWER(TRIM(ticket_status)) NOT IN ('completed', 'closed', 'resolved')
                    """, recordId);
        } else if (manager) {
            updated = jdbc.update("""
                    UPDATE helpdesk SET ticket_status = 'Closed'
                    WHERE id = ? AND (
                        LOWER(TRIM(reporting_manager)) = LOWER(TRIM((
                            SELECT name FROM portal_users WHERE TRIM(employee_id) = TRIM(?) LIMIT 1
                        )))
                        OR TRIM(ticket_created_employee_id) = TRIM(?)
                        OR TRIM(ticket_assign_to_id) = TRIM(?)
                    ) AND LOWER(TRIM(ticket_status)) NOT IN ('completed', 'closed', 'resolved')
                    """, recordId, auth.getName(), auth.getName(), auth.getName());
        } else {
            updated = jdbc.update("""
                    UPDATE helpdesk SET ticket_status = 'Closed'
                    WHERE id = ? AND (
                        TRIM(ticket_assign_to_id) = TRIM(?)
                        OR TRIM(ticket_created_employee_id) = TRIM(?)
                        OR (NULLIF(TRIM(ticket_assign_to_id), '') IS NULL
                            AND LOWER(TRIM(ticket_assign_to)) = LOWER(TRIM((
                                SELECT name FROM portal_users WHERE TRIM(employee_id) = TRIM(?) LIMIT 1
                            ))))
                      ) AND LOWER(TRIM(ticket_status)) NOT IN ('completed', 'closed', 'resolved')
                    """, recordId, auth.getName(), auth.getName(), auth.getName());
        }
        if (updated == 0) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This ticket is not yours to solve or is already solved.");
        return jdbc.queryForMap("SELECT id, ticket_number AS number, ticket_type AS type, ticket_priority AS priority, ticket_description AS description, ticket_created_employee_name AS createdBy, ticket_created_employee_id AS employeeId, ticket_assign_to AS assignTo, ticket_assign_to_id AS assigneeId, reporting_manager AS manager, hr_remarks AS hrRemarks, manager_remarks AS managerRemarks, employee_remarks AS employeeRemarks, resolver_remarks AS supportComments, ticket_status AS status, ticket_image AS image, created_at AS created, updated_at AS updated FROM helpdesk WHERE id = ?", recordId);
    }

    @DeleteMapping("/{module}/{recordId}")
    @Transactional
    public void deleteReleaseNote(@PathVariable String module, @PathVariable long recordId, Authentication auth) {
        if (!"release-notes".equals(module)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "This module does not support deletion.");
        requireReleaseNotesManager(auth);
        jdbc.update("DELETE FROM hrms_release_notes WHERE id=?", recordId);
    }

    private String required(Map<String, String> body, String key) {
        String value = body.get(key);
        if (value == null || value.isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, key + " is required.");
        return value.trim();
    }

    private void requireVersionTwo(String version) {
        if (version == null || !version.trim().matches("^2\\.0(?:\\.\\d+)*$")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "This is the GNSpider 2.0 release. Enter a 2.0 version in Release Notes.");
        }
    }

    private String blankToNull(String value) { return value == null || value.isBlank() ? null : value.trim(); }
    private String defaultValue(String value, String fallback) { return value == null || value.isBlank() ? fallback : value.trim(); }

    private boolean role(Authentication auth, String role) { return auth.getAuthorities().stream().anyMatch(item -> role.equals(item.getAuthority())); }
    private void requireHr(Authentication auth) { if (!role(auth, "ROLE_ADMIN") && !role(auth, "ROLE_HR")) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "HR or admin access is required."); }
    private void requireReleaseNotesCreator(Authentication auth) {
        if (auth == null || !(role(auth, "ROLE_ADMIN") || role(auth, "ROLE_HR") || role(auth, "ROLE_MANAGER") || role(auth, "ROLE_TEAM_MANAGER") || role(auth, "ROLE_EMPLOYEE")))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to create release notes.");
    }
    private void requireReleaseNotesManager(Authentication auth) {
        if (auth == null || !(role(auth, "ROLE_ADMIN") || role(auth, "ROLE_HR") || role(auth, "ROLE_MANAGER") || role(auth, "ROLE_TEAM_MANAGER")))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "HR, manager, or admin access is required.");
    }
}
