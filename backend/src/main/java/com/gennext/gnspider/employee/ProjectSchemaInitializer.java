package com.gennext.gnspider.employee;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class ProjectSchemaInitializer implements ApplicationRunner {
    private final JdbcTemplate jdbc;

    public ProjectSchemaInitializer(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void run(ApplicationArguments args) {
        widenProjectJsonColumn("milestones");
        widenProjectJsonColumn("risks");
    }

    private void widenProjectJsonColumn(String column) {
        String dataType = jdbc.query("""
                SELECT DATA_TYPE FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'projects' AND column_name = ?
                """, result -> result.next() ? result.getString(1) : null, column);
        if (dataType != null && !dataType.equalsIgnoreCase("text")
                && !dataType.equalsIgnoreCase("mediumtext") && !dataType.equalsIgnoreCase("longtext")) {
            jdbc.execute("ALTER TABLE projects MODIFY COLUMN `" + column + "` MEDIUMTEXT NULL");
        }
    }
}
