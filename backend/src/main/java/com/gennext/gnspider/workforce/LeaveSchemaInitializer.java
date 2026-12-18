package com.gennext.gnspider.workforce;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class LeaveSchemaInitializer implements ApplicationRunner {
    private final JdbcTemplate jdbc;

    public LeaveSchemaInitializer(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void run(ApplicationArguments args) {
        ensureColumn("apply_leave", "employee_id", "ALTER TABLE apply_leave ADD COLUMN employee_id VARCHAR(200) NULL AFTER employee_name");
        ensureColumn("wfh", "employee_id", "ALTER TABLE wfh ADD COLUMN employee_id VARCHAR(50) NULL AFTER id");

        ensureIndex("apply_leave", "idx_apply_leave_employee_date", "employee_id, date, id");
        ensureIndex("apply_leave", "idx_apply_leave_date_id", "date, id");
        ensureIndex("wfh", "idx_wfh_employee_start", "employee_id, wfh_start_date, id");
        ensureIndex("wfh", "idx_wfh_start_id", "wfh_start_date, id");
        ensureIndex("daily_status_report", "idx_dsr_employee_date", "employee_id, date, id");
        ensureIndex("daily_status_report", "idx_dsr_manager_date", "reporting_manager, date, id");
        ensureIndex("employee_details", "idx_employee_details_id_manager", "employee_id, reporting_manager");
        ensureIndex("leaves", "idx_leaves_employee", "employee_id");

        if (tableExists("employee_details")) {
            backfillEmployeeIds("apply_leave", "employee_name");
            backfillEmployeeIds("wfh", "employee_name");
        }
    }

    private void ensureColumn(String table, String column, String ddl) {
        Integer exists = jdbc.queryForObject("""
                SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?
                """, Integer.class, table, column);
        if (exists != null && exists == 0) jdbc.execute(ddl);
    }

    private void ensureIndex(String table, String index, String columns) {
        Integer exists = jdbc.queryForObject("""
                SELECT COUNT(*) FROM information_schema.statistics
                WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?
                """, Integer.class, table, index);
        if (exists != null && exists == 0) {
            jdbc.execute("CREATE INDEX `" + index + "` ON `" + table + "` (" + columns + ")");
        }
    }

    private boolean tableExists(String table) {
        Integer exists = jdbc.queryForObject("""
                SELECT COUNT(*) FROM information_schema.tables
                WHERE table_schema = DATABASE() AND table_name = ?
                """, Integer.class, table);
        return exists != null && exists > 0;
    }

    private void backfillEmployeeIds(String table, String nameColumn) {
        Integer missing = jdbc.queryForObject(
                "SELECT COUNT(*) FROM `" + table + "` WHERE employee_id IS NULL OR TRIM(employee_id) = ''",
                Integer.class);
        if (missing == null || missing == 0) return;

        jdbc.update("""
                UPDATE `%s` r
                JOIN (
                    SELECT LOWER(TRIM(CONCAT_WS(' ', NULLIF(TRIM(first_name), ''), NULLIF(TRIM(last_name), '')))) AS normalized_name,
                           MIN(TRIM(employee_id)) AS employee_id
                    FROM employee_details
                    WHERE employee_id IS NOT NULL AND TRIM(employee_id) <> ''
                    GROUP BY LOWER(TRIM(CONCAT_WS(' ', NULLIF(TRIM(first_name), ''), NULLIF(TRIM(last_name), ''))))
                    HAVING COUNT(DISTINCT TRIM(employee_id)) = 1
                ) d ON LOWER(TRIM(r.`%s`)) = d.normalized_name
                SET r.employee_id = d.employee_id
                WHERE (r.employee_id IS NULL OR TRIM(r.employee_id) = '')
                  AND r.`%s` IS NOT NULL AND TRIM(r.`%s`) <> ''
                """.formatted(table, nameColumn, nameColumn, nameColumn));
    }
}
