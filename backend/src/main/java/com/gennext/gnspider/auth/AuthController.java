package com.gennext.gnspider.auth;

import com.gennext.gnspider.auth.AuthDtos.LoginRequest;
import com.gennext.gnspider.auth.AuthDtos.MessageResponse;
import com.gennext.gnspider.auth.AuthDtos.PasswordResetRequest;
import com.gennext.gnspider.auth.AuthDtos.SwitchRoleRequest;
import com.gennext.gnspider.auth.AuthDtos.UserResponse;
import com.gennext.gnspider.employee.Employee;
import com.gennext.gnspider.employee.EmployeeRepository;
import com.gennext.gnspider.employee.UserRole;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import java.util.Locale;
import java.util.List;
import java.util.LinkedHashSet;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthenticationManager authenticationManager;
    private final EmployeeRepository employees;
    private final PasswordEncoder passwordEncoder;
    private final JdbcTemplate jdbc;

    public AuthController(AuthenticationManager authenticationManager, EmployeeRepository employees, PasswordEncoder passwordEncoder, JdbcTemplate jdbc) {
        this.authenticationManager = authenticationManager;
        this.employees = employees;
        this.passwordEncoder = passwordEncoder;
        this.jdbc = jdbc;
    }

    @PostMapping("/login")
    public UserResponse login(@Valid @RequestBody LoginRequest request, HttpServletRequest servletRequest) {
        Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.employeeId().trim(), request.password()));
        Employee employee = authenticatedEmployee(authentication);
        HttpSession session = servletRequest.getSession(true);
        servletRequest.changeSessionId();
        UserRole activeRole = loginRole(employee);
        if (activeRole != employee.getRole()) {
            PortalUserDetails principal = new PortalUserDetails(employee, activeRole);
            authentication = new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
        }
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        session.setAttribute("SPRING_SECURITY_CONTEXT", context);
        return response(employee, activeRole);
    }

    /**
     * An employee chosen as a project manager on a project starts in the Project Manager role,
     * so the Project Management menu shows straight away. They can still switch back to Employee.
     */
    private UserRole loginRole(Employee employee) {
        // Someone given the HR role starts in HR, so the HR modules show straight away; they can switch back to Employee.
        if (employee.getRole() == UserRole.EMPLOYEE && rolesFor(employee).contains(UserRole.HR)) return UserRole.HR;
        if (employee.getRole() != UserRole.EMPLOYEE || !rolesFor(employee).contains(UserRole.PROJECT_MANAGER)) {
            return employee.getRole();
        }
        String name = employee.getName() == null ? "" : employee.getName().trim();
        if (name.isEmpty()) return employee.getRole();
        Integer managed = jdbc.queryForObject("""
                SELECT COUNT(*) FROM projects
                WHERE FIND_IN_SET(LOWER(TRIM(?)), REPLACE(LOWER(TRIM(project_manager)), ', ', ',')) > 0
                """, Integer.class, name);
        return managed != null && managed > 0 ? UserRole.PROJECT_MANAGER : employee.getRole();
    }

    @GetMapping("/me")
    public UserResponse currentUser(Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in required.");
        }
        if (authentication.getPrincipal() instanceof PortalUserDetails principal) {
            return response(principal.employee(), principal.activeRole());
        }
        return employees.findById(authentication.getName()).map(employee -> response(employee, employee.getRole()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Account no longer exists."));
    }

    @PostMapping("/switch-role")
    public UserResponse switchRole(@Valid @RequestBody SwitchRoleRequest request, Authentication current,
            HttpServletRequest servletRequest) {
        Employee employee = employees.findById(current.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Account no longer exists."));
        List<UserRole> assignedRoles = rolesFor(employee);
        if (!assignedRoles.contains(request.role())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "That role is not assigned to this Employee ID.");
        }
        PortalUserDetails principal = new PortalUserDetails(employee, request.role());
        Authentication switched = new UsernamePasswordAuthenticationToken(principal, null, principal.getAuthorities());
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(switched);
        SecurityContextHolder.setContext(context);
        HttpSession session = servletRequest.getSession(true);
        session.setAttribute("SPRING_SECURITY_CONTEXT", context);
        return UserResponse.from(employee, request.role(), assignedRoles);
    }

    private Employee authenticatedEmployee(Authentication authentication) {
        if (authentication.getPrincipal() instanceof PortalUserDetails principal) return principal.employee();
        return employees.findById(authentication.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid employee ID or password."));
    }

    private UserResponse response(Employee employee, UserRole activeRole) {
        return UserResponse.from(employee, activeRole, rolesFor(employee));
    }

    private List<UserRole> rolesFor(Employee employee) {
        LinkedHashSet<UserRole> assigned = new LinkedHashSet<>();
        assigned.add(employee.getRole());
        jdbc.query("SELECT role FROM portal_user_roles WHERE employee_id = ? ORDER BY role", (rs) -> {
            try { assigned.add(UserRole.valueOf(rs.getString("role").trim().toUpperCase(Locale.ROOT))); }
            catch (IllegalArgumentException ignored) { /* Ignore unsupported legacy role values. */ }
        }, employee.getEmployeeId());
        return List.copyOf(assigned);
    }

    @PostMapping("/logout")
    public MessageResponse logout(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null) session.invalidate();
        SecurityContextHolder.clearContext();
        return new MessageResponse("Signed out.");
    }

    @PostMapping("/password-reset")
    @Transactional
    public MessageResponse resetPassword(@Valid @RequestBody PasswordResetRequest request) {
        String email = request.email().trim().toLowerCase(Locale.ROOT);
        if (!email.endsWith("@gennextplm.com")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Please use your GenNext email ID (@gennextplm.com).");
        }
        if (!request.newPassword().equals(request.confirmPassword())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The passwords do not match.");
        }
        Employee employee = employees.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "No employee account was found for this email."));
        employee.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        employees.save(employee);
        return new MessageResponse("Password updated successfully.");
    }
}
