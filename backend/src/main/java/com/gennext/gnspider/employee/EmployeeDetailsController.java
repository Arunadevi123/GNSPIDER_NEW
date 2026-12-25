package com.gennext.gnspider.employee;

import com.gennext.gnspider.auth.CurrentUser;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@RestController
@RequestMapping("/api/employee-details")
public class EmployeeDetailsController {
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

    private static final String DETAIL_SELECT = """
            SELECT d.id AS id,
                   TRIM(CONCAT_WS(' ', NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                       NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined'))) AS name,
                   d.first_name AS firstName, d.last_name AS lastName,
                   d.employee_id AS employeeId, d.email_address AS email,
                   d.phone_number AS contact,
                   COALESCE(NULLIF(d.designation_name, ''), d.job_title) AS designation,
                   d.profile_image AS image, d.profile_image AS profileImage,
                   d.profile_doc AS profileDoc, d.dob AS dob, d.gender AS gender,
                   d.marital_status AS maritalStatus, d.nationality AS nationality,
                   d.emergency_contact_name AS emergencyContactName,
                   d.emergency_contact_number AS emergencyContactNumber,
                   d.home_address AS homeAddress, d.permanent_address AS permanentAddress,
                   d.job_title AS jobTitle, d.department AS department,
                   CAST(d.date_of_joining AS CHAR) AS dateOfJoining,
                   d.reporting_manager AS reportingManager, d.work_location AS workLocation,
                   d.business_travel AS businessTravel, d.employment_type AS employmentType,
                   d.bank_account_number AS bankAccountNumber, d.bank_name AS bankName,
                   d.bank_branch AS bankBranch, d.ifsc_code AS ifscCode,
                   d.salary_details AS salaryDetails, d.aadhar_number AS aadharNumber,
                   d.aadhar_file_path AS aadharFilePath, d.pan_number AS panNumber,
                   d.pan_file_path AS panFilePath, d.passport_number AS passportNumber,
                   d.passport_file_path AS passportFilePath, d.health_insurance AS healthInsurance,
                   d.emergency_medical AS emergencyMedical, d.retirement AS retirement,
                   d.stock_equity AS stockEquity, d.base_location AS baseLocation,
                   d.appraisal_cycle AS appraisalCycle, d.highest_degree AS highestDegree,
                   d.major_domain AS majorDomain,
                   d.collage_university_name AS collegeUniversityName,
                   d.year_of_passout AS yearOfPassout, d.percentage_cgpa AS percentageCgpa,
                   d.orgnization_name AS organizationName, d.designation_name AS designationName,
                   d.start_date AS startDate, d.end_date AS endDate, d.duration AS duration,
                   d.blood_group AS bloodGroup, d.existing_pf_number AS existingPfNumber,
                   d.total_experience AS totalExperience, d.earlier_orgnization AS earlierOrganization,
                   d.old_experience AS oldExperience, d.documents AS documents
            FROM employee_details d
            """;

    private static final String LIST_SELECT = """
            SELECT d.id AS id,
                   TRIM(CONCAT_WS(' ', NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                       NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined'))) AS name,
                   d.employee_id AS employeeId, d.email_address AS email,
                   d.phone_number AS contact,
                   d.department AS department,
                   COALESCE(NULLIF(d.designation_name, ''), d.job_title) AS designation,
                   d.profile_image AS image,
                   CAST(d.date_of_joining AS CHAR) AS dateOfJoining,
                   d.work_location AS workLocation
            FROM employee_details d
            JOIN (
                SELECT d0.id
                FROM employee_details d0
                WHERE NULLIF(TRIM(d0.employee_id), '') IS NULL
                   OR d0.id = (
                       SELECT candidate.id
                       FROM employee_details candidate
                       WHERE LOWER(TRIM(candidate.employee_id)) = LOWER(TRIM(d0.employee_id))
                       ORDER BY (
                           CASE WHEN COALESCE(NULLIF(TRIM(candidate.first_name), ''), NULLIF(TRIM(candidate.last_name), '')) IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN NULLIF(TRIM(candidate.email_address), '') IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN NULLIF(TRIM(candidate.phone_number), '') IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN NULLIF(TRIM(candidate.department), '') IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN COALESCE(NULLIF(TRIM(candidate.designation_name), ''), NULLIF(TRIM(candidate.job_title), '')) IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN candidate.date_of_joining IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN NULLIF(TRIM(candidate.work_location), '') IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN NULLIF(TRIM(candidate.base_location), '') IS NOT NULL THEN 1 ELSE 0 END
                       ) DESC, candidate.id DESC
                       LIMIT 1
                   )
            ) canonical ON canonical.id = d.id
            ORDER BY d.first_name, d.last_name, d.id
            """;

    private static final String DIRECTORY_SELECT = """
            SELECT d.id AS id,
                   TRIM(CONCAT_WS(' ', NULLIF(NULLIF(TRIM(d.first_name), ''), 'undefined'),
                       NULLIF(NULLIF(TRIM(d.last_name), ''), 'undefined'))) AS name,
                   d.employee_id AS employeeId, d.email_address AS email,
                   d.department AS department,
                   COALESCE(NULLIF(d.designation_name, ''), d.job_title) AS designation,
                   CAST(d.date_of_joining AS CHAR) AS dateOfJoining,
                   d.work_location AS workLocation,
                   d.base_location AS baseLocation
            FROM employee_details d
            JOIN (
                SELECT d0.id
                FROM employee_details d0
                WHERE NULLIF(TRIM(d0.employee_id), '') IS NULL
                   OR d0.id = (
                       SELECT candidate.id
                       FROM employee_details candidate
                       WHERE LOWER(TRIM(candidate.employee_id)) = LOWER(TRIM(d0.employee_id))
                       ORDER BY (
                           CASE WHEN COALESCE(NULLIF(TRIM(candidate.first_name), ''), NULLIF(TRIM(candidate.last_name), '')) IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN NULLIF(TRIM(candidate.email_address), '') IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN NULLIF(TRIM(candidate.phone_number), '') IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN NULLIF(TRIM(candidate.department), '') IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN COALESCE(NULLIF(TRIM(candidate.designation_name), ''), NULLIF(TRIM(candidate.job_title), '')) IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN candidate.date_of_joining IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN NULLIF(TRIM(candidate.work_location), '') IS NOT NULL THEN 1 ELSE 0 END +
                           CASE WHEN NULLIF(TRIM(candidate.base_location), '') IS NOT NULL THEN 1 ELSE 0 END
                       ) DESC, candidate.id DESC
                       LIMIT 1
                   )
            ) canonical ON canonical.id = d.id
            ORDER BY d.first_name, d.last_name, d.id
            """;

    private final JdbcTemplate jdbc;

    public EmployeeDetailsController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    public List<Map<String, Object>> list(Authentication authentication) {
        // HR sees every employee's details (view only), like admins.
        if (hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_HR")) return jdbc.queryForList(LIST_SELECT);
        String ownName = currentName(authentication);
        if (hasRole(authentication, "ROLE_EMPLOYEE")) {
            return jdbc.queryForList(LIST_SELECT.replace("ORDER BY d.first_name, d.last_name, d.id",
                    "WHERE TRIM(d.employee_id) = TRIM(?) ORDER BY d.first_name, d.last_name, d.id"), authentication.getName());
        }
        if (hasRole(authentication, "ROLE_MANAGER") || hasRole(authentication, "ROLE_TEAM_MANAGER")) {
            return jdbc.queryForList(LIST_SELECT.replace("ORDER BY d.first_name, d.last_name, d.id",
                    "WHERE LOWER(TRIM(d.reporting_manager)) = LOWER(TRIM(?)) ORDER BY d.first_name, d.last_name, d.id"), ownName);
        }
        if (hasRole(authentication, "ROLE_PROJECT_MANAGER")) {
            return jdbc.queryForList(LIST_SELECT.replace("ORDER BY d.first_name, d.last_name, d.id",
                    "WHERE EXISTS (SELECT 1 FROM projects p WHERE FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(p.project_manager)), ', ', ',')) > 0 AND (TRIM(p.employee_id) = TRIM(d.employee_id) OR (NULLIF(TRIM(p.employee_id), '') IS NULL AND LOWER(TRIM(p.employee_name)) = LOWER(TRIM(CONCAT_WS(' ', d.first_name, d.last_name)))))) ORDER BY d.first_name, d.last_name, d.id"), ownName);
        }
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to view employee profiles.");
    }

    @GetMapping("/directory")
    public List<Map<String, Object>> directory(Authentication authentication) {
        // Only administrators and HR are told who has resigned.
        if (hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_HR")) return withWorkStatus(jdbc.queryForList(DIRECTORY_SELECT));
        if (hasRole(authentication, "ROLE_EMPLOYEE")
                || hasRole(authentication, "ROLE_MANAGER") || hasRole(authentication, "ROLE_TEAM_MANAGER")) {
            return jdbc.queryForList(DIRECTORY_SELECT);
        }
        String ownName = currentName(authentication);
        if (hasRole(authentication, "ROLE_MANAGER") || hasRole(authentication, "ROLE_TEAM_MANAGER")) {
            return jdbc.queryForList(DIRECTORY_SELECT.replace("ORDER BY d.first_name, d.last_name, d.id",
                    "WHERE LOWER(TRIM(d.reporting_manager)) = LOWER(TRIM(?)) ORDER BY d.first_name, d.last_name, d.id"), ownName);
        }
        if (hasRole(authentication, "ROLE_PROJECT_MANAGER")) {
            return jdbc.queryForList(DIRECTORY_SELECT.replace("ORDER BY d.first_name, d.last_name, d.id",
                    "WHERE EXISTS (SELECT 1 FROM projects p WHERE FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(p.project_manager)), ', ', ',')) > 0 AND (TRIM(p.employee_id) = TRIM(d.employee_id) OR (NULLIF(TRIM(p.employee_id), '') IS NULL AND LOWER(TRIM(p.employee_name)) = LOWER(TRIM(CONCAT_WS(' ', d.first_name, d.last_name)))))) ORDER BY d.first_name, d.last_name, d.id"), ownName);
        }
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to view the employee directory.");
    }

    /** Records that an employee resigned. They count as working until their last working day is over. */
    @PutMapping("/by-employee/{employeeId}/exit")
    public Map<String, Object> markResigned(@PathVariable String employeeId, @RequestBody ExitRequest body,
            Authentication authentication) {
        requireAdmin(authentication);
        Integer found = jdbc.queryForObject("SELECT COUNT(*) FROM employee_details WHERE TRIM(employee_id) = TRIM(?)",
                Integer.class, employeeId);
        if (found == null || found == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Employee not found.");
        LocalDate lastDay;
        try {
            lastDay = LocalDate.parse(body.lastWorkingDay() == null ? "" : body.lastWorkingDay().trim());
        } catch (DateTimeParseException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid last working day.");
        }
        jdbc.update("""
                INSERT INTO employee_exits (employee_id, last_working_day, updated_by) VALUES (?, ?, ?)
                ON DUPLICATE KEY UPDATE last_working_day = VALUES(last_working_day), updated_by = VALUES(updated_by)
                """, employeeId.trim(), lastDay.toString(), authentication.getName());
        return Map.of("status", workStatus(lastDay), "lastWorkingDay", lastDay.toString());
    }

    /** Undoes a resignation, for a mistake or someone who came back. */
    @DeleteMapping("/by-employee/{employeeId}/exit")
    public void markWorking(@PathVariable String employeeId, Authentication authentication) {
        requireAdmin(authentication);
        jdbc.update("DELETE FROM employee_exits WHERE employee_id = ?", employeeId.trim());
    }

    @GetMapping("/{recordId}")
    public Map<String, Object> details(@PathVariable int recordId, Authentication authentication) {
        List<Map<String, Object>> result = jdbc.queryForList(DETAIL_SELECT + " WHERE d.id = ?", recordId);
        return authorizedProfileRead(result, authentication);
    }

    @GetMapping("/by-employee/{employeeId}")
    public Map<String, Object> detailsByEmployee(@PathVariable String employeeId, Authentication authentication) {
        List<Map<String, Object>> result = jdbc.queryForList(DETAIL_SELECT
                + " WHERE TRIM(d.employee_id) = TRIM(?) ORDER BY d.id DESC LIMIT 1", employeeId);
        return authorizedProfileRead(result, authentication);
    }

    @PutMapping("/{recordId}")
    public Map<String, Object> update(@PathVariable int recordId, @RequestBody Map<String, Object> changes,
            Authentication authentication) {
        boolean employee = authentication.getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals("ROLE_EMPLOYEE") || authority.getAuthority().equals("ROLE_HR"));
        if (employee) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN,
                    "Employees must submit profile changes for HR approval.");
        }
        List<Map<String, Object>> current = jdbc.queryForList(DETAIL_SELECT + " WHERE d.id = ?", recordId);
        authorizedDetails(current, authentication);

        List<Map.Entry<String, Object>> acceptedChanges = changes.entrySet().stream()
                .filter(entry -> EDITABLE_COLUMNS.containsKey(entry.getKey()))
                .toList();
        if (!acceptedChanges.isEmpty()) {
            String assignments = String.join(", ", acceptedChanges.stream()
                    .map(entry -> EDITABLE_COLUMNS.get(entry.getKey()) + " = ?")
                    .toList());
            Object[] parameters = new Object[acceptedChanges.size() + 1];
            for (int index = 0; index < acceptedChanges.size(); index++) {
                Map.Entry<String, Object> entry = acceptedChanges.get(index);
                parameters[index] = normalizeValue(entry.getKey(), entry.getValue());
            }
            parameters[parameters.length - 1] = recordId;
            jdbc.update("UPDATE employee_details SET " + assignments + " WHERE id = ?", parameters);
        }

        return authorizedDetails(jdbc.queryForList(DETAIL_SELECT + " WHERE d.id = ?", recordId), authentication);
    }

    public record ExitRequest(String lastWorkingDay) {}

    private List<Map<String, Object>> withWorkStatus(List<Map<String, Object>> rows) {
        Map<String, LocalDate> exits = new HashMap<>();
        jdbc.query("SELECT employee_id, DATE_FORMAT(last_working_day, '%Y-%m-%d') AS last_day FROM employee_exits", rs -> {
            exits.put(rs.getString("employee_id").trim().toLowerCase(Locale.ROOT), LocalDate.parse(rs.getString("last_day")));
        });
        rows.forEach(row -> {
            Object id = row.get("employeeId");
            LocalDate lastDay = id == null ? null : exits.get(id.toString().trim().toLowerCase(Locale.ROOT));
            row.put("status", workStatus(lastDay));
            row.put("lastWorkingDay", lastDay == null ? null : lastDay.toString());
        });
        return rows;
    }

    private static String workStatus(LocalDate lastDay) {
        return lastDay != null && lastDay.isBefore(LocalDate.now(ZoneId.of("Asia/Kolkata"))) ? "Resigned" : "Working";
    }

    private void requireAdmin(Authentication authentication) {
        if (!hasRole(authentication, "ROLE_ADMIN")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only administrators can change who has resigned.");
        }
    }

    private Object normalizeValue(String field, Object value) {
        if (value == null) return null;
        String text = value.toString().trim();
        if (field.equals("dateOfJoining") && (text.isEmpty() || text.equals("0000-00-00"))) return null;
        return text.equalsIgnoreCase("undefined") ? "" : text;
    }

    private Map<String, Object> authorizedDetails(List<Map<String, Object>> result, Authentication authentication) {
        if (result.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Employee details not found.");
        }

        Map<String, Object> employee = result.get(0);
        boolean admin = hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_HR");
        boolean self = employee.get("employeeId") != null
                && employee.get("employeeId").toString().equalsIgnoreCase(authentication.getName());
        boolean manager = (hasRole(authentication, "ROLE_MANAGER") || hasRole(authentication, "ROLE_TEAM_MANAGER"))
                && samePerson(employee.get("reportingManager"), currentName(authentication));
        boolean projectManager = hasRole(authentication, "ROLE_PROJECT_MANAGER")
                && isAssignedProjectMember(employee, currentName(authentication));
        if (!admin && !self && !manager && !projectManager) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You can only view your own full employee details.");
        }
        return employee;
    }

    private Map<String, Object> authorizedProfileRead(List<Map<String, Object>> result, Authentication authentication) {
        if (result.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Employee details not found.");
        }
        if (hasRole(authentication, "ROLE_MANAGER") || hasRole(authentication, "ROLE_TEAM_MANAGER")) {
            return result.get(0);
        }
        return authorizedDetails(result, authentication);
    }

    private boolean isAssignedProjectMember(Map<String, Object> employee, String managerName) {
        return !jdbc.queryForList("""
                SELECT 1 FROM projects p
                WHERE FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(p.project_manager)), ', ', ',')) > 0
                  AND (TRIM(p.employee_id) = TRIM(?) OR
                       (NULLIF(TRIM(p.employee_id), '') IS NULL AND LOWER(TRIM(p.employee_name)) = LOWER(TRIM(?))))
                LIMIT 1
                """, Integer.class, managerName, employee.get("employeeId"), employee.get("name")).isEmpty();
    }

    private String currentName(Authentication authentication) {
        String sessionName = CurrentUser.name(authentication);
        if (sessionName != null) return sessionName;
        return jdbc.query("SELECT name FROM portal_users WHERE employee_id = ?", rs ->
                rs.next() ? rs.getString("name") : authentication.getName(), authentication.getName());
    }

    private boolean hasRole(Authentication authentication, String role) {
        return authentication != null && authentication.getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals(role));
    }

    private boolean samePerson(Object first, String second) {
        return first != null && second != null && first.toString().trim().equalsIgnoreCase(second.trim());
    }
}
