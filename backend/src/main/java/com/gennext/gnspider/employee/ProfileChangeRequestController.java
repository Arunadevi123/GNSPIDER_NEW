package com.gennext.gnspider.employee;

import com.gennext.gnspider.auth.CurrentUser;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/employee-profile-change-requests")
public class ProfileChangeRequestController {
    private static final Map<String, String> EDITABLE_COLUMNS = Map.ofEntries(
            Map.entry("firstName", "first_name"), Map.entry("lastName", "last_name"),
            Map.entry("dob", "dob"), Map.entry("gender", "gender"),
            Map.entry("maritalStatus", "marital_status"), Map.entry("nationality", "nationality"),
            Map.entry("email", "email_address"), Map.entry("contact", "phone_number"),
            Map.entry("emergencyContactName", "emergency_contact_name"),
            Map.entry("emergencyContactNumber", "emergency_contact_number"),
            Map.entry("homeAddress", "home_address"), Map.entry("permanentAddress", "permanent_address"),
            Map.entry("jobTitle", "job_title"), Map.entry("department", "department"),
            Map.entry("dateOfJoining", "date_of_joining"), Map.entry("reportingManager", "reporting_manager"),
            Map.entry("workLocation", "work_location"), Map.entry("businessTravel", "business_travel"),
            Map.entry("employmentType", "employment_type"), Map.entry("bankAccountNumber", "bank_account_number"),
            Map.entry("bankName", "bank_name"), Map.entry("bankBranch", "bank_branch"),
            Map.entry("ifscCode", "ifsc_code"), Map.entry("salaryDetails", "salary_details"),
            Map.entry("aadharNumber", "aadhar_number"), Map.entry("aadharFilePath", "aadhar_file_path"),
            Map.entry("panNumber", "pan_number"), Map.entry("panFilePath", "pan_file_path"),
            Map.entry("passportNumber", "passport_number"), Map.entry("passportFilePath", "passport_file_path"),
            Map.entry("healthInsurance", "health_insurance"), Map.entry("emergencyMedical", "emergency_medical"),
            Map.entry("retirement", "retirement"), Map.entry("stockEquity", "stock_equity"),
            Map.entry("baseLocation", "base_location"), Map.entry("appraisalCycle", "appraisal_cycle"),
            Map.entry("highestDegree", "highest_degree"), Map.entry("majorDomain", "major_domain"),
            Map.entry("collegeUniversityName", "collage_university_name"),
            Map.entry("yearOfPassout", "year_of_passout"), Map.entry("percentageCgpa", "percentage_cgpa"),
            Map.entry("organizationName", "orgnization_name"), Map.entry("designationName", "designation_name"),
            Map.entry("startDate", "start_date"), Map.entry("endDate", "end_date"),
            Map.entry("duration", "duration"), Map.entry("profileImage", "profile_image"),
            Map.entry("profileDoc", "profile_doc"), Map.entry("bloodGroup", "blood_group"),
            Map.entry("existingPfNumber", "existing_pf_number"), Map.entry("totalExperience", "total_experience"),
            Map.entry("earlierOrganization", "earlier_orgnization"), Map.entry("oldExperience", "old_experience"),
            Map.entry("documents", "documents"));
    private static final Set<String> EMPLOYEE_EDITABLE = EDITABLE_COLUMNS.keySet();

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    public ProfileChangeRequestController(JdbcTemplate jdbc, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS employee_profile_change_requests (
                    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    employee_id VARCHAR(64) NOT NULL,
                    employee_name VARCHAR(255) NOT NULL,
                    changes_json LONGTEXT NOT NULL,
                    status VARCHAR(16) NOT NULL DEFAULT 'PENDING',
                    submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    reviewed_at TIMESTAMP NULL,
                    reviewer_id VARCHAR(64) NULL,
                    reviewer_name VARCHAR(255) NULL,
                    review_comment TEXT NULL,
                    INDEX idx_profile_change_status (status),
                    INDEX idx_profile_change_employee (employee_id)
                )
                """);
    }

    @PostMapping
    public Map<String, Object> submit(@RequestBody Map<String, Object> body, Authentication authentication) {
        requireRole(authentication, "ROLE_EMPLOYEE");
        Object raw = body.get("changes");
        if (!(raw instanceof Map<?, ?> incoming)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Profile changes are required.");
        }
        Map<String, String> changes = new LinkedHashMap<>();
        incoming.forEach((key, value) -> {
            if (key != null && EMPLOYEE_EDITABLE.contains(key.toString())) {
                changes.put(key.toString(), normalize(value));
            }
        });
        if (changes.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "No editable profile changes were provided.");
        }
        Integer pending = jdbc.queryForObject(
                "SELECT COUNT(*) FROM employee_profile_change_requests WHERE employee_id = ? AND status = 'PENDING'",
                Integer.class, authentication.getName());
        if (pending != null && pending > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You already have a profile change request awaiting HR approval.");
        }
        Map<String, Object> employee = jdbc.queryForMap("""
                SELECT TRIM(CONCAT_WS(' ', NULLIF(TRIM(first_name), ''), NULLIF(TRIM(last_name), ''))) AS employeeName
                FROM employee_details WHERE TRIM(employee_id) = TRIM(?) ORDER BY id DESC LIMIT 1
                """, authentication.getName());
        String employeeName = String.valueOf(employee.getOrDefault("employeeName", authentication.getName()));
        try {
            Map<String, Object> requestData = new LinkedHashMap<>();
            requestData.put("changes", changes);
            requestData.put("currentValues", getCurrentValues(authentication.getName(), changes.keySet()));
            jdbc.update("INSERT INTO employee_profile_change_requests (employee_id, employee_name, changes_json) VALUES (?, ?, ?)",
                    authentication.getName(), employeeName, mapper.writeValueAsString(requestData));
        } catch (Exception error) {
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Unable to submit profile change request.");
        }
        Long id = jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
        return getById(id);
    }

    @GetMapping("/mine")
    public List<Map<String, Object>> mine(Authentication authentication) {
        requireRole(authentication, "ROLE_EMPLOYEE");
        return jdbc.queryForList("""
                SELECT id, employee_id AS employeeId, employee_name AS employeeName, changes_json AS changesJson,
                       status, DATE_FORMAT(submitted_at, '%Y-%m-%dT%H:%i:%s') AS submittedAt,
                       DATE_FORMAT(reviewed_at, '%Y-%m-%dT%H:%i:%s') AS reviewedAt,
                       reviewer_name AS reviewerName, review_comment AS reviewComment
                FROM employee_profile_change_requests WHERE employee_id = ? ORDER BY id DESC
                """, authentication.getName()).stream().map(this::decodeRequestData).toList();
    }

    @GetMapping
    public List<Map<String, Object>> pending(Authentication authentication) {
        if (hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_HR")) return jdbc.queryForList("""
                SELECT id, employee_id AS employeeId, employee_name AS employeeName, changes_json AS changesJson,
                       status, DATE_FORMAT(submitted_at, '%Y-%m-%dT%H:%i:%s') AS submittedAt,
                       DATE_FORMAT(reviewed_at, '%Y-%m-%dT%H:%i:%s') AS reviewedAt,
                       reviewer_name AS reviewerName, review_comment AS reviewComment
                FROM employee_profile_change_requests WHERE status = 'PENDING' ORDER BY submitted_at, id
                """).stream().map(this::decodeRequestData).toList();
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only HR or admins can review profile changes.");
    }

    @PutMapping("/{requestId}")
    @Transactional
    public Map<String, Object> review(@PathVariable long requestId, @RequestBody Map<String, String> body,
            Authentication authentication) {
        boolean admin = hasRole(authentication, "ROLE_ADMIN");
        boolean hr = hasRole(authentication, "ROLE_HR");
        if (!admin && !hr) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only HR or admins can review profile changes.");
        String decision = body.getOrDefault("status", "").trim().toUpperCase();
        if (!decision.equals("APPROVED") && !decision.equals("REJECTED")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose approve or reject.");
        }
        Map<String, Object> request = getById(requestId);
        if (!"PENDING".equals(request.get("status"))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This profile change request has already been reviewed.");
        }
        if (decision.equals("APPROVED")) applyChanges(String.valueOf(request.get("employeeId")),
                castChanges(request.get("changes")));
        String reviewerName = currentName(authentication);
        jdbc.update("""
                UPDATE employee_profile_change_requests
                SET status = ?, reviewed_at = CURRENT_TIMESTAMP, reviewer_id = ?, reviewer_name = ?, review_comment = ?
                WHERE id = ? AND status = 'PENDING'
                """, decision, authentication.getName(), reviewerName, body.getOrDefault("reviewComment", ""), requestId);
        return getById(requestId);
    }

    private void applyChanges(String employeeId, Map<String, String> changes) {
        List<Map.Entry<String, String>> accepted = changes.entrySet().stream()
                .filter(entry -> EDITABLE_COLUMNS.containsKey(entry.getKey())).toList();
        if (accepted.isEmpty()) return;
        Integer recordId = jdbc.query("""
                SELECT id FROM employee_details WHERE TRIM(employee_id) = TRIM(?) ORDER BY id DESC LIMIT 1
                """, rs -> rs.next() ? rs.getInt(1) : null, employeeId);
        if (recordId == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Employee profile no longer exists.");
        String assignments = String.join(", ", accepted.stream()
                .map(entry -> EDITABLE_COLUMNS.get(entry.getKey()) + " = ?").toList());
        Object[] params = new Object[accepted.size() + 1];
        for (int i = 0; i < accepted.size(); i++) params[i] = accepted.get(i).getValue();
        params[params.length - 1] = recordId;
        jdbc.update("UPDATE employee_details SET " + assignments + " WHERE id = ?", params);
    }

    private Map<String, Object> getById(Long id) {
        return jdbc.query("""
                SELECT id, employee_id AS employeeId, employee_name AS employeeName, changes_json AS changesJson,
                       status, DATE_FORMAT(submitted_at, '%Y-%m-%dT%H:%i:%s') AS submittedAt,
                       DATE_FORMAT(reviewed_at, '%Y-%m-%dT%H:%i:%s') AS reviewedAt,
                       reviewer_name AS reviewerName, review_comment AS reviewComment
                FROM employee_profile_change_requests WHERE id = ?
                """, rs -> {
                    if (!rs.next()) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Request not found.");
                    Map<String, Object> result = new LinkedHashMap<>();
                    result.put("id", rs.getLong("id"));
                    result.put("employeeId", rs.getString("employeeId"));
                    result.put("employeeName", rs.getString("employeeName"));
                    result.put("status", rs.getString("status"));
                    result.put("submittedAt", rs.getString("submittedAt"));
                    result.put("reviewedAt", rs.getString("reviewedAt"));
                    result.put("reviewerName", rs.getString("reviewerName"));
                    result.put("reviewComment", rs.getString("reviewComment"));
                    Map<String, Object> requestData = readRequestData(rs.getString("changesJson"));
                    result.put("changes", requestData.get("changes"));
                    result.put("currentValues", requestData.get("currentValues"));
                    return result;
                }, id);
    }

    private Map<String, Object> decodeRequestData(Map<String, Object> row) {
        Map<String, Object> requestData = readRequestData(String.valueOf(row.remove("changesJson")));
        row.put("changes", requestData.get("changes"));
        row.put("currentValues", requestData.get("currentValues"));
        return row;
    }

    private Map<String, Object> readRequestData(String json) {
        try {
            Map<String, Object> raw = mapper.readValue(json, new TypeReference<>() {});
            Object changes = raw.get("changes");
            if (changes instanceof Map<?, ?>) {
                return Map.of("changes", stringMap(changes), "currentValues", stringMap(raw.get("currentValues")));
            }
            // Requests created before current values were stored contain a flat changes map.
            return Map.of("changes", stringMap(raw), "currentValues", Map.of());
        }
        catch (Exception error) { throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Invalid profile change data."); }
    }

    private Map<String, String> stringMap(Object value) {
        if (!(value instanceof Map<?, ?> map)) return Map.of();
        Map<String, String> result = new LinkedHashMap<>();
        map.forEach((key, item) -> {
            if (key != null) result.put(key.toString(), item == null ? "" : item.toString());
        });
        return result;
    }

    private Map<String, String> getCurrentValues(String employeeId, Set<String> keys) {
        List<String> fields = keys.stream().filter(EDITABLE_COLUMNS::containsKey).toList();
        if (fields.isEmpty()) return Map.of();
        String selection = String.join(", ", fields.stream()
                .map(key -> EDITABLE_COLUMNS.get(key) + " AS `" + key + "`").toList());
        return jdbc.query("SELECT " + selection + " FROM employee_details WHERE TRIM(employee_id) = TRIM(?) ORDER BY id DESC LIMIT 1",
                rs -> {
                    Map<String, String> values = new LinkedHashMap<>();
                    if (rs.next()) {
                        for (String key : fields) {
                            Object value = rs.getObject(key);
                            values.put(key, value == null ? "" : value.toString());
                        }
                    }
                    return values;
                }, employeeId);
    }

    @SuppressWarnings("unchecked")
    private Map<String, String> castChanges(Object value) {
        return value instanceof Map<?, ?> ? (Map<String, String>) value : Map.of();
    }

    private String normalize(Object value) {
        if (value == null) return "";
        String text = value.toString().trim();
        return text.equalsIgnoreCase("undefined") ? "" : text;
    }

    private void requireRole(Authentication authentication, String role) {
        if (authentication == null || authentication.getAuthorities().stream()
                .noneMatch(authority -> authority.getAuthority().equals(role))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to access profile change requests.");
        }
    }

    private boolean hasRole(Authentication authentication, String role) {
        return authentication != null && authentication.getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals(role));
    }

    private String currentName(Authentication authentication) {
        String sessionName = CurrentUser.name(authentication);
        if (sessionName != null) return sessionName;
        return jdbc.query("SELECT name FROM portal_users WHERE employee_id = ?", rs ->
                rs.next() ? rs.getString("name") : authentication.getName(), authentication.getName());
    }

    private boolean isDirectReport(String employeeId, String managerName) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM employee_details
                WHERE TRIM(employee_id) = TRIM(?)
                  AND LOWER(TRIM(reporting_manager)) = LOWER(TRIM(?))
                """, Integer.class, employeeId, managerName);
        return count != null && count > 0;
    }
}
