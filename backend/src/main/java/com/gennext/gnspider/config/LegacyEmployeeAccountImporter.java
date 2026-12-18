package com.gennext.gnspider.config;

import com.gennext.gnspider.employee.Employee;
import com.gennext.gnspider.employee.EmployeeRepository;
import com.gennext.gnspider.employee.UserRole;
import java.util.List;
import java.util.HashSet;
import java.util.Set;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;

@Configuration
public class LegacyEmployeeAccountImporter {
    private static final Logger log = LoggerFactory.getLogger(LegacyEmployeeAccountImporter.class);

    @Bean
    @Order(2)
    @ConditionalOnProperty(name = "app.import-legacy-employees.enabled", havingValue = "true", matchIfMissing = true)
    CommandLineRunner importLegacyEmployeeAccounts(JdbcTemplate jdbc, EmployeeRepository employees, PasswordEncoder encoder) {
        return args -> {
            List<LegacyAccount> accounts = jdbc.query("""
                    SELECT u.empid, u.name, u.email, u.password, u.role1,
                           d.department, d.designation, d.location
                    FROM ua u
                    LEFT JOIN (
                        SELECT TRIM(employee_id) AS employee_id,
                               MAX(department) AS department,
                               MAX(job_title) AS designation,
                               MAX(work_location) AS location
                        FROM employee_details
                        WHERE employee_id IS NOT NULL AND TRIM(employee_id) <> ''
                        GROUP BY TRIM(employee_id)
                    ) d ON d.employee_id = TRIM(u.empid)
                    ORDER BY u.empid
                    """, (result, row) -> new LegacyAccount(
                    result.getString("empid"), result.getString("name"), result.getString("email"),
                    result.getString("password"), result.getString("role1"), result.getString("department"),
                    result.getString("designation"), result.getString("location")));

            Set<String> existingIds = new HashSet<>();
            Set<String> existingEmails = new HashSet<>();
            employees.findAll().forEach(existing -> {
                existingIds.add(clean(existing.getEmployeeId()).toUpperCase(Locale.ROOT));
                existingEmails.add(clean(existing.getEmail()).toLowerCase(Locale.ROOT));
            });

            int imported = 0;
            for (LegacyAccount account : accounts) {
                String employeeId = clean(account.employeeId());
                String name = clean(account.name());
                String email = clean(account.email()).toLowerCase(Locale.ROOT);
                String password = account.password();
                UserRole role = mapRole(account.role());
                if (employeeId.isEmpty() || name.isEmpty() || email.isEmpty() || password == null || password.isBlank()
                        || role == null
                        || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72
                        || existingIds.contains(employeeId.toUpperCase(Locale.ROOT))
                        // The legacy source can contain multiple employee IDs with the same email,
                        // while portal_users enforces email uniqueness.
                        || existingEmails.contains(email)) {
                    continue;
                }

                String passwordHash = isBcrypt(password) ? password : encoder.encode(password);
                employees.save(new Employee(employeeId, name, email, passwordHash, role,
                        cleanNullable(account.department()), cleanNullable(account.designation()), cleanNullable(account.location())));
                existingIds.add(employeeId.toUpperCase(Locale.ROOT));
                existingEmails.add(email);
                imported++;
            }
            log.info("Imported {} legacy employee account(s) into portal_users.", imported);
        };
    }

    private static String clean(String value) {
        return value == null ? "" : value.trim();
    }

    private static String cleanNullable(String value) {
        String cleaned = clean(value);
        return cleaned.isEmpty() ? null : cleaned;
    }

    private static boolean isBcrypt(String value) {
        return value.startsWith("$2a$") || value.startsWith("$2b$") || value.startsWith("$2y$");
    }

    private static UserRole mapRole(String value) {
        if (value == null) return null;
        return switch (value.trim().toUpperCase(Locale.ROOT).replace(' ', '_').replace('-', '_')) {
            case "ADMIN", "ADMINISTRATOR" -> UserRole.ADMIN;
            case "HR", "HUMAN_RESOURCES", "HUMAN_RESOURCE" -> UserRole.HR;
            case "MANAGER", "DELIVERY_MANAGER", "SALES_MANAGER" -> UserRole.MANAGER;
            case "TEAM_MANAGER", "PEOPLE_MANAGER" -> UserRole.TEAM_MANAGER;
            case "PROJECT_MANAGER", "PROJECTMANAGER" -> UserRole.PROJECT_MANAGER;
            case "EMPLOYEE" -> UserRole.EMPLOYEE;
            default -> null;
        };
    }

    private record LegacyAccount(String employeeId, String name, String email, String password, String role,
            String department, String designation, String location) {}
}
