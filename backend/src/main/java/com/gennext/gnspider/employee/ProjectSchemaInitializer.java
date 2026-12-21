package com.gennext.gnspider.employee;

import java.sql.Statement;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.ConnectionCallback;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class ProjectSchemaInitializer implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(ProjectSchemaInitializer.class);
    private final JdbcTemplate jdbc;

    public ProjectSchemaInitializer(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void run(ApplicationArguments args) {
        widenProjectJsonColumn("milestones");
        widenProjectJsonColumn("risks");
        widenActivityManagerColumn();
    }

    /** Activities copy the project's managers, which can now be several names. */
    private void widenActivityManagerColumn() {
        Long length = jdbc.query("""
                SELECT CHARACTER_MAXIMUM_LENGTH FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'project_activities' AND column_name = 'project_manager'
                """, result -> result.next() ? result.getLong(1) : null);
        if (length != null && length < 255) {
            try {
                jdbc.execute((ConnectionCallback<Void>) connection -> {
                    try (Statement statement = connection.createStatement()) {
                        // Older rows hold 0000-00-00 dates, which strict mode refuses while MySQL copies the table.
                        statement.execute("SET @gn_sql_mode = @@SESSION.sql_mode, SESSION sql_mode = ''");
                        try {
                            statement.execute("ALTER TABLE project_activities MODIFY COLUMN project_manager VARCHAR(255) NOT NULL");
                        } finally {
                            statement.execute("SET SESSION sql_mode = @gn_sql_mode");
                        }
                    }
                    return null;
                });
            } catch (DataAccessException exception) {
                log.warn("project_activities.project_manager could not be widened: {}", exception.getMessage());
            }
        }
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
