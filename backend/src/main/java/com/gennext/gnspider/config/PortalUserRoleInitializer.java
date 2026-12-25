package com.gennext.gnspider.config;

import com.gennext.gnspider.employee.UserRole;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;

@Configuration
public class PortalUserRoleInitializer {
    private static final Logger log = LoggerFactory.getLogger(PortalUserRoleInitializer.class);

    @Bean
    @Order(3)
    CommandLineRunner initializePortalUserRoles(JdbcTemplate jdbc) {
        return args -> {
            jdbc.execute("""
                    CREATE TABLE IF NOT EXISTS portal_user_roles (
                        employee_id VARCHAR(32) NOT NULL,
                        role VARCHAR(32) NOT NULL,
                        PRIMARY KEY (employee_id, role),
                        CONSTRAINT fk_portal_user_roles_employee
                            FOREIGN KEY (employee_id) REFERENCES portal_users (employee_id)
                            ON DELETE CASCADE
                    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
                    """);
            jdbc.update("""
                    INSERT INTO portal_user_roles (employee_id, role)
                    SELECT p.employee_id, p.role FROM portal_users p
                    WHERE NOT EXISTS (
                        SELECT 1 FROM portal_user_roles r
                        WHERE r.employee_id = p.employee_id AND r.role = p.role
                    )
                    """);
            importAccountRoles(jdbc);
        };
    }

    private void importAccountRoles(JdbcTemplate jdbc) {
        List<String> columns = columns(jdbc, "portal_users");
        String employeeIdColumn = find(columns, "employee_id");
        String rolesColumn = find(columns, "roles");
        String additionalColumn = find(columns, "additional_role", "additional_roles");
        if (employeeIdColumn == null || (rolesColumn == null && additionalColumn == null)) return;

        List<String> selectedColumns = new ArrayList<>();
        selectedColumns.add("p.`" + employeeIdColumn + "` AS employeeId");
        if (rolesColumn != null) selectedColumns.add("p.`" + rolesColumn + "` AS accountRoles");
        if (additionalColumn != null) selectedColumns.add("p.`" + additionalColumn + "` AS additionalRole");
        int assigned = 0;
        for (Map<String, Object> row : jdbc.queryForList("SELECT " + String.join(", ", selectedColumns) + " FROM portal_users p")) {
            String employeeId = String.valueOf(row.get("employeeId"));
            List<UserRole> roles = new ArrayList<>();
            addAccountRoles(roles, row.get("accountRoles"));
            addAccountRoles(roles, row.get("additionalRole"));
            for (UserRole role : roles) {
                assigned += jdbc.update("""
                        INSERT INTO portal_user_roles (employee_id, role)
                        SELECT ?, ? WHERE NOT EXISTS (
                            SELECT 1 FROM portal_user_roles
                            WHERE employee_id = ? AND role = ?
                        )
                        """, employeeId, role.name(), employeeId, role.name());
            }
        }
        log.info("Synchronized {} account role assignment(s) from portal_users.", assigned);
    }

    private List<String> columns(JdbcTemplate jdbc, String table) {
        return jdbc.queryForList("SHOW COLUMNS FROM `" + table + "`").stream()
                .map(row -> row.get("Field"))
                .filter(value -> value != null)
                .map(Object::toString)
                .toList();
    }

    private String find(List<String> columns, String... candidates) {
        for (String candidate : candidates) {
            for (String column : columns) if (column.equalsIgnoreCase(candidate)) return column;
        }
        return null;
    }

    private void addAccountRoles(List<UserRole> roles, Object value) {
        if (value == null) return;
        for (String raw : value.toString().split("[,;|]")) {
            String normalized = raw.trim().replaceAll("^[\\[\\]\\\"']+|[\\[\\]\\\"']+$", "")
                    .toUpperCase(Locale.ROOT).replace(' ', '_').replace('-', '_');
            UserRole role = switch (normalized) {
                case "ADMIN", "ADMINISTRATOR" -> UserRole.ADMIN;
                case "HR", "HUMAN_RESOURCES", "HUMAN_RESOURCE" -> UserRole.HR;
                case "DELIVERY_MANAGER", "SALES_MANAGER" -> UserRole.MANAGER;
                case "MANAGER", "TEAM_MANAGER", "PEOPLE_MANAGER" -> UserRole.TEAM_MANAGER;
                case "PROJECT_MANAGER", "PROJECTMANAGER" -> UserRole.PROJECT_MANAGER;
                case "EMPLOYEE" -> UserRole.EMPLOYEE;
                default -> null;
            };
            if (role != null && !roles.contains(role)) roles.add(role);
        }
    }
}
