
package com.gennext.gnspider.employee;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.EnumSet;
import java.util.Locale;
import java.util.Objects;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/employees")
public class EmployeeController {

    private final EmployeeRepository employees;
    private final PasswordEncoder passwordEncoder;
    private final JdbcTemplate jdbc;

    public EmployeeController(EmployeeRepository employees,
                              PasswordEncoder passwordEncoder,
                              JdbcTemplate jdbc) {
        this.employees = employees;
        this.passwordEncoder = passwordEncoder;
        this.jdbc = jdbc;
    }

    // CREATE EMPLOYEE
    // One transaction: the login, roles, profile and leave balance are all saved, or none of them.
    @PostMapping
    @Transactional
    public EmployeeResponse create(
            @Valid @RequestBody CreateEmployeeRequest request,
            Authentication authentication) {

        // Admins and HR add new employees; HR cannot create administrators.
        boolean hr = authentication != null && authentication.getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals("ROLE_HR"));
        if (!hr) requireAdmin(authentication);
        // An employee can hold several roles; they sign in with the highest and switch to the others.
        List<UserRole> roles = requestedRoles(request);
        if (hr && roles.contains(UserRole.ADMIN)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "HR cannot create administrator accounts.");
        }

        String employeeId = request.employeeId().trim();
        String email = request.email().trim().toLowerCase(Locale.ROOT);

        if (employees.existsById(employeeId)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "That employee ID is already in use."
            );
        }

        if (employees.findByEmailIgnoreCase(email).isPresent()) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "That email address is already in use."
            );
        }

        UserRole role = roles.get(0);
        LocalDate joiningDate = joiningDate(request.dateOfJoining());
        String reportingManager = blankToNull(request.reportingManager());

        // Flushed at once: the role rows below reference this account row.
        Employee employee = employees.saveAndFlush(
                new Employee(
                        employeeId,
                        request.name().trim(),
                        email,
                        passwordEncoder.encode(request.password()),
                        role,
                        request.department().trim(),
                        request.designation().trim(),
                        request.location().trim()
                )
        );
        // The role counts at once (e.g. a new project manager shows in the Add Project list), not after a restart.
        for (UserRole assigned : roles) {
            jdbc.update("INSERT INTO portal_user_roles (employee_id, role) SELECT ?, ? WHERE NOT EXISTS ("
                    + "SELECT 1 FROM portal_user_roles WHERE employee_id = ? AND role = ?)",
                    employeeId, assigned.name(), employeeId, assigned.name());
        }

        // Also keep every role on the account row itself, in the portal_users.roles SET column.
        jdbc.update("UPDATE portal_users SET roles = ? WHERE employee_id = ?", accountRolesValue(roles), employeeId);

        createProfile(employeeId, request, email, joiningDate, reportingManager);
        createLeaveBalance(employeeId, request.name().trim());
        createEmployeeRecord(employeeId, request, email, reportingManager, roles);

        return EmployeeResponse.from(employee, roles);
    }

    /**
     * The directory, profiles, attendance, leave, PMS and team views read employee_details,
     * so a new employee needs a row there to show up in them. A row HR already added for this ID is kept;
     * only its empty fields are filled in.
     */
    private void createProfile(String employeeId, CreateEmployeeRequest request, String email,
                               LocalDate joiningDate, String reportingManager) {
        String name = request.name().trim();
        String department = request.department().trim();
        String designation = request.designation().trim();
        String location = request.location().trim();
        int updated = jdbc.update("""
                UPDATE employee_details SET
                    first_name = COALESCE(NULLIF(TRIM(first_name), ''), ?),
                    email_address = COALESCE(NULLIF(TRIM(email_address), ''), ?),
                    department = COALESCE(NULLIF(TRIM(department), ''), ?),
                    job_title = COALESCE(NULLIF(TRIM(job_title), ''), ?),
                    base_location = COALESCE(NULLIF(TRIM(base_location), ''), ?),
                    reporting_manager = COALESCE(NULLIF(TRIM(reporting_manager), ''), ?),
                    date_of_joining = COALESCE(date_of_joining, ?)
                WHERE TRIM(employee_id) = ?
                """, name, email, department, designation, location, reportingManager, joiningDate, employeeId);
        if (updated > 0) return;
        // Existing records keep the full name in first_name and leave last_name empty.
        jdbc.update("""
                INSERT INTO employee_details (employee_id, first_name, last_name, email_address, department,
                    job_title, base_location, reporting_manager, date_of_joining)
                VALUES (?, ?, '', ?, ?, ?, ?, ?, ?)
                """, employeeId, name, email, department, designation, location, reportingManager, joiningDate);
    }

    /**
     * The employees table holds one row per person, like employee_details; keep it complete as well.
     * Its role column gets the same value as portal_users.roles (e.g. "HR,EMPLOYEE").
     * An existing row for this ID is kept; only its empty fields are filled in.
     */
    private void createEmployeeRecord(String employeeId, CreateEmployeeRequest request, String email,
                                      String reportingManager, List<UserRole> roles) {
        String name = request.name().trim();
        String department = request.department().trim();
        String designation = request.designation().trim();
        String role = accountRolesValue(roles);
        int updated = jdbc.update("""
                UPDATE employees SET
                    first_name = COALESCE(NULLIF(TRIM(first_name), ''), ?),
                    email = COALESCE(NULLIF(TRIM(email), ''), ?),
                    role = COALESCE(NULLIF(TRIM(role), ''), ?),
                    report_manager_name = COALESCE(NULLIF(TRIM(report_manager_name), ''), ?),
                    designation_name = COALESCE(NULLIF(TRIM(designation_name), ''), ?),
                    department_name = COALESCE(NULLIF(TRIM(department_name), ''), ?)
                WHERE TRIM(employee_id) = ?
                """, name, email, role, reportingManager, designation, department, employeeId);
        if (updated > 0) return;
        // Stage and currentctc are NOT NULL with no default; existing rows hold '' until PMS fills them.
        jdbc.update("""
                INSERT INTO employees (employee_id, first_name, email, role, report_manager_name,
                    designation_name, department_name, Stage, currentctc)
                VALUES (?, ?, ?, ?, ?, ?, ?, '', '')
                """, employeeId, name, email, role, reportingManager, designation, department);
    }

    /** Leave balances start at 0; HR credits leave from the Credit Leaves page, which updates this row. */
    private void createLeaveBalance(String employeeId, String name) {
        jdbc.update("""
                INSERT INTO leaves (employee_id, employee_name, casual_leave, sick_leave, total)
                SELECT ?, ?, '0', '0', '0' WHERE NOT EXISTS (
                    SELECT 1 FROM leaves WHERE TRIM(employee_id) = ?)
                """, employeeId, name, employeeId);
    }

    private static LocalDate joiningDate(String value) {
        if (value == null || value.isBlank()) return LocalDate.now(ZoneId.of("Asia/Kolkata"));
        try {
            return LocalDate.parse(value.trim());
        } catch (DateTimeParseException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid date of joining.");
        }
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    /**
     * portal_users.roles uses the HR names: Delivery Manager is DELIVERY_MANAGER and Manager (TEAM_MANAGER) is MANAGER.
     * PortalUserRoleInitializer reads them back the same way.
     */
    private static String accountRolesValue(List<UserRole> roles) {
        return roles.stream().map(role -> switch (role) {
            case MANAGER -> "DELIVERY_MANAGER";
            case TEAM_MANAGER -> "MANAGER";
            default -> role.name();
        }).distinct().collect(java.util.stream.Collectors.joining(","));
    }

    /** Selected roles without duplicates, highest first (enum order: ADMIN, HR, ... EMPLOYEE); EMPLOYEE when none. */
    private static List<UserRole> requestedRoles(CreateEmployeeRequest request) {
        EnumSet<UserRole> roles = EnumSet.noneOf(UserRole.class);
        if (request.roles() != null) request.roles().stream().filter(Objects::nonNull).forEach(roles::add);
        if (request.role() != null) roles.add(request.role());
        if (roles.isEmpty()) roles.add(UserRole.EMPLOYEE);
        return List.copyOf(roles);
    }

    // GET ALL EMPLOYEES
    @GetMapping
    public List<Map<String, Object>> list(Authentication authentication) {
        String query = """
                SELECT id, first_name, last_name, dob, gender, marital_status, nationality,
                       email_address, phone_number, emergency_contact_name, emergency_contact_number,
                       home_address, permanent_address, job_title, department,
                       CAST(date_of_joining AS CHAR) AS date_of_joining,
                       employee_id, reporting_manager, work_location, business_travel,
                       bank_account_number, bank_name, bank_branch, ifsc_code, employment_type,
                       salary_details, aadhar_number, aadhar_file_path, pan_number, pan_file_path,
                       passport_number, passport_file_path, health_insurance, emergency_medical,
                       retirement, stock_equity, base_location, appraisal_cycle, highest_degree,
                       major_domain, collage_university_name, year_of_passout, percentage_cgpa,
                       orgnization_name, designation_name, start_date, end_date, duration,
                       profile_image, profile_doc, blood_group, existing_pf_number,
                       total_experience, earlier_orgnization, old_experience, documents
                FROM employee_details
                """;
        if (hasRole(authentication, "ROLE_ADMIN")) return jdbc.queryForList(query);
        if (hasRole(authentication, "ROLE_MANAGER") || hasRole(authentication, "ROLE_TEAM_MANAGER")) {
            String managerName = jdbc.query("SELECT name FROM portal_users WHERE employee_id = ?", rs ->
                    rs.next() ? rs.getString("name") : authentication.getName(), authentication.getName());
            return jdbc.queryForList(query + " WHERE LOWER(TRIM(reporting_manager)) = LOWER(TRIM(?))", managerName);
        }
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Only admins and managers can access the employee directory.");
    }

    // GET EMPLOYEE BY EMPLOYEE ID
    @GetMapping("/{employeeId}")
    public EmployeeResponse getEmployeeById(
            @PathVariable String employeeId,
            Authentication authentication) {

        requireAdmin(authentication);

        Employee employee = employees.findById(employeeId.trim())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Employee not found with ID: " + employeeId
                ));

        return EmployeeResponse.from(employee);
    }

    // ADMIN AUTHORIZATION
    private void requireAdmin(Authentication authentication) {

        if (authentication == null ||
                authentication.getAuthorities().stream()
                        .noneMatch(authority ->
                                authority.getAuthority().equals("ROLE_ADMIN"))) {

            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Only administrators can manage employees."
            );
        }
    }

    private boolean hasRole(Authentication authentication, String role) {
        return authentication != null && authentication.getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals(role));
    }

    // CREATE EMPLOYEE REQUEST
    public record CreateEmployeeRequest(
            @NotBlank @Size(max = 32) String employeeId,
            @NotBlank @Size(max = 120) String name,
            // Sizes match the employee_details columns the profile is copied into.
            @NotBlank @Email @Size(max = 50) String email,
            @NotBlank @Size(min = 8, max = 72) String password,
            @NotBlank @Size(max = 50) String department,
            @NotBlank @Size(max = 50) String designation,
            @NotBlank @Size(max = 100) String location,
            UserRole role,
            List<UserRole> roles,
            @Size(max = 50) String reportingManager,
            String dateOfJoining
    ) {}

    // EMPLOYEE RESPONSE
    public record EmployeeResponse(
            String employeeId,
            String name,
            String email,
            UserRole role,
            List<UserRole> roles,
            String department,
            String designation,
            String location
    ) {
        static EmployeeResponse from(Employee employee) {
            return from(employee, List.of(employee.getRole()));
        }

        static EmployeeResponse from(Employee employee, List<UserRole> roles) {
            return new EmployeeResponse(
                    employee.getEmployeeId(),
                    employee.getName(),
                    employee.getEmail(),
                    employee.getRole(),
                    roles,
                    employee.getDepartment(),
                    employee.getDesignation(),
                    employee.getLocation()
            );
        }
    }
}
