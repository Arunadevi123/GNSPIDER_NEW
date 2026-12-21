package com.gennext.gnspider.employee;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Creates the table of resigned employees. Someone without a row here is still working. */
@Component
public class EmployeeExitSchemaInitializer implements ApplicationRunner {
    private final JdbcTemplate jdbc;

    public EmployeeExitSchemaInitializer(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void run(ApplicationArguments args) {
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS employee_exits (
                    employee_id VARCHAR(32) NOT NULL PRIMARY KEY,
                    last_working_day DATE NOT NULL,
                    updated_by VARCHAR(32) NOT NULL,
                    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
                """);
    }
}
