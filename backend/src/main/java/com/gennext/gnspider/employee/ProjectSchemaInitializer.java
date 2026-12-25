package com.gennext.gnspider.employee;

import java.sql.Statement;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
        ensureProjectColumns();
        relaxLegacyRequiredColumns();
        widenProjectJsonColumn("milestones");
        widenProjectJsonColumn("risks");
        widenActivityManagerColumn();
        grantProjectManagerRoles();
    }

    /** People already named as managers on existing projects get the PROJECT_MANAGER role too. */
    private void grantProjectManagerRoles() {
        try {
            List<String> values = jdbc.queryForList(
                    "SELECT DISTINCT project_manager FROM projects WHERE NULLIF(TRIM(project_manager), '') IS NOT NULL", String.class);
            Set<String> names = new HashSet<>();
            for (String value : values) names.addAll(ProjectAccessController.managerNames(value));
            int granted = 0;
            for (String name : names) {
                granted += jdbc.update("""
                        INSERT INTO portal_user_roles (employee_id, role)
                        SELECT u.employee_id, 'PROJECT_MANAGER' FROM portal_users u
                        WHERE LOWER(TRIM(u.name)) = LOWER(TRIM(?))
                          AND NOT EXISTS (SELECT 1 FROM portal_user_roles r
                                          WHERE r.employee_id = u.employee_id AND UPPER(TRIM(r.role)) = 'PROJECT_MANAGER')
                        """, name);
            }
            log.info("Granted PROJECT_MANAGER to {} project manager account(s).", granted);
        } catch (DataAccessException exception) {
            log.warn("Project manager roles could not be synchronized: {}", exception.getMessage());
        }
    }

    /** Columns the Add Project form writes; older databases may not have all of them. */
    private void ensureProjectColumns() {
        Map<String, String> columns = new LinkedHashMap<>();
        columns.put("project_type", "VARCHAR(100) NULL");
        columns.put("project_id", "VARCHAR(100) NULL");
        columns.put("order_id", "VARCHAR(100) NULL");
        columns.put("project_name", "VARCHAR(255) NULL");
        columns.put("project_scope", "VARCHAR(255) NULL");
        columns.put("project_location", "VARCHAR(100) NULL");
        columns.put("project_start_date", "DATE NULL");
        columns.put("project_end_date", "DATE NULL");
        columns.put("project_manager", "VARCHAR(255) NULL");
        columns.put("engagement_type", "VARCHAR(100) NULL");
        columns.put("customer_name", "VARCHAR(255) NULL");
        columns.put("contact_person", "VARCHAR(255) NULL");
        columns.put("phone_number", "VARCHAR(50) NULL");
        columns.put("email_address", "VARCHAR(255) NULL");
        columns.put("milestones", "MEDIUMTEXT NULL");
        columns.put("risks", "MEDIUMTEXT NULL");
        columns.put("project_status", "VARCHAR(50) NULL");
        columns.put("wfh_eligible", "VARCHAR(10) NULL");
        columns.put("created_by", "VARCHAR(64) NULL");
        columns.put("closed_on", "DATE NULL");
        // Older projects keep milestone numbers and dates as comma-separated text in these.
        columns.put("milestone_number", "VARCHAR(255) NULL");
        columns.put("milestones_start_date", "VARCHAR(255) NULL");
        columns.put("milestones_end_date", "VARCHAR(255) NULL");
        Set<String> existing = new HashSet<>(jdbc.queryForList("""
                SELECT LOWER(column_name) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'projects'
                """, String.class));
        if (existing.isEmpty()) return;
        columns.forEach((column, definition) -> {
            if (existing.contains(column)) return;
            try {
                jdbc.execute("ALTER TABLE projects ADD COLUMN `" + column + "` " + definition);
                log.info("Added missing column projects.{}", column);
            } catch (DataAccessException exception) {
                log.warn("projects.{} could not be added: {}", column, exception.getMessage());
            }
        });
    }

    /**
     * The legacy projects table has columns (employee_id, employee_name, counts...) that are NOT NULL
     * without a default. The Add Project form does not fill them, so MySQL/TiDB refuses the insert.
     * Make those columns nullable so a new project can always be saved.
     */
    private void relaxLegacyRequiredColumns() {
        List<Map<String, Object>> required = jdbc.queryForList("""
                SELECT column_name AS name, column_type AS type FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'projects'
                  AND is_nullable = 'NO' AND column_default IS NULL
                  AND column_key <> 'PRI' AND extra NOT LIKE '%auto_increment%'
                """);
        for (Map<String, Object> column : required) {
            String name = String.valueOf(column.get("name"));
            String type = String.valueOf(column.get("type"));
            try {
                jdbc.execute((ConnectionCallback<Void>) connection -> {
                    try (Statement statement = connection.createStatement()) {
                        statement.execute("SET @gn_sql_mode = @@SESSION.sql_mode, SESSION sql_mode = ''");
                        try {
                            statement.execute("ALTER TABLE projects MODIFY COLUMN `" + name + "` " + type + " NULL");
                        } finally {
                            statement.execute("SET SESSION sql_mode = @gn_sql_mode");
                        }
                    }
                    return null;
                });
                log.info("projects.{} is now nullable so new projects can be saved", name);
            } catch (DataAccessException exception) {
                log.warn("projects.{} could not be made nullable: {}", name, exception.getMessage());
            }
        }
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
