
package com.gennext.gnspider.employee;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.Locale;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.jdbc.core.JdbcTemplate;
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
    @PostMapping
    public EmployeeResponse create(
            @Valid @RequestBody CreateEmployeeRequest request,
            Authentication authentication) {

        requireAdmin(authentication);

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

        UserRole role = request.role() == null ? UserRole.EMPLOYEE : request.role();

        Employee employee = employees.save(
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

        return EmployeeResponse.from(employee);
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
            @NotBlank @Email @Size(max = 190) String email,
            @NotBlank @Size(min = 8, max = 72) String password,
            @NotBlank @Size(max = 120) String department,
            @NotBlank @Size(max = 120) String designation,
            @NotBlank @Size(max = 120) String location,
            UserRole role
    ) {}

    // EMPLOYEE RESPONSE
    public record EmployeeResponse(
            String employeeId,
            String name,
            String email,
            UserRole role,
            String department,
            String designation,
            String location
    ) {
        static EmployeeResponse from(Employee employee) {
            return new EmployeeResponse(
                    employee.getEmployeeId(),
                    employee.getName(),
                    employee.getEmail(),
                    employee.getRole(),
                    employee.getDepartment(),
                    employee.getDesignation(),
                    employee.getLocation()
            );
        }
    }
}
