package com.gennext.gnspider.attendance;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Keeps using the existing {@code attendance} table (no new table). Adds the nullable
 * columns the punch console needs: the check-in and check-out locations, the pending correction
 * request and the change log written by approvals and admin overrides. Old rows are left untouched.
 */
@Component
public class AttendanceSchemaInitializer implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(AttendanceSchemaInitializer.class);
    private final JdbcTemplate jdbc;

    public AttendanceSchemaInitializer(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            if (!tableExists()) return;
            ensureColumn("work_location", "ALTER TABLE attendance ADD COLUMN work_location VARCHAR(255) CHARACTER SET utf8mb4 NULL AFTER support_type");
            ensureColumn("correction_request", "ALTER TABLE attendance ADD COLUMN correction_request TEXT CHARACTER SET utf8mb4 NULL");
            ensureColumn("change_log", "ALTER TABLE attendance ADD COLUMN change_log TEXT CHARACTER SET utf8mb4 NULL");
            // Device position as "latitude,longitude,accuracy in metres"; empty when the browser gave none.
            ensureColumn("check_in_gps", "ALTER TABLE attendance ADD COLUMN check_in_gps VARCHAR(60) NULL");
            ensureColumn("check_out_location", "ALTER TABLE attendance ADD COLUMN check_out_location VARCHAR(255) CHARACTER SET utf8mb4 NULL");
            ensureColumn("check_out_gps", "ALTER TABLE attendance ADD COLUMN check_out_gps VARCHAR(60) NULL");
            // Readable address looked up from the device position at punch time, e.g. "HSR Layout, Bengaluru, Karnataka".
            ensureColumn("check_in_address", "ALTER TABLE attendance ADD COLUMN check_in_address VARCHAR(255) CHARACTER SET utf8mb4 NULL");
            ensureColumn("check_out_address", "ALTER TABLE attendance ADD COLUMN check_out_address VARCHAR(255) CHARACTER SET utf8mb4 NULL");
            ensureIndex("idx_attendance_employee_date", "employee_id, attendance_date, id");
            ensureIndex("idx_attendance_date", "attendance_date, id");
        } catch (RuntimeException exception) {
            log.warn("Attendance schema check skipped: {}", exception.getMessage());
        }
    }

    private boolean tableExists() {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'attendance'", Integer.class);
        return count != null && count > 0;
    }

    private void ensureColumn(String column, String ddl) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'attendance' AND column_name = ?
                """, Integer.class, column);
        if (count != null && count == 0) jdbc.execute(ddl);
    }

    private void ensureIndex(String index, String columns) {
        Integer count = jdbc.queryForObject("""
                SELECT COUNT(*) FROM information_schema.statistics
                WHERE table_schema = DATABASE() AND table_name = 'attendance' AND index_name = ?
                """, Integer.class, index);
        if (count != null && count == 0) jdbc.execute("CREATE INDEX `" + index + "` ON attendance (" + columns + ")");
    }
}
