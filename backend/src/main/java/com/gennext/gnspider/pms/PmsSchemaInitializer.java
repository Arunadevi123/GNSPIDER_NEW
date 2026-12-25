package com.gennext.gnspider.pms;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Adds what the new PMS page needs to the old portal's tables, without changing existing columns or data.
 * performance_ratings had no way to tell cycles or employees apart; these nullable columns add that.
 */
@Component
public class PmsSchemaInitializer implements ApplicationRunner {
    private static final Logger log = LoggerFactory.getLogger(PmsSchemaInitializer.class);
    private final JdbcTemplate jdbc;

    public PmsSchemaInitializer(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            if (!tableExists("performance_ratings")) return;
            ensureColumn("performance_ratings", "employee_id", "VARCHAR(32) NULL");
            ensureColumn("performance_ratings", "assessment_year", "VARCHAR(20) NULL");
            ensureColumn("performance_ratings", "appraisal_cycle", "VARCHAR(20) NULL");
            ensureColumn("performance_ratings", "status", "VARCHAR(20) NULL");
            ensureColumn("performance_ratings", "self_review", "TEXT CHARACTER SET utf8mb4 NULL");
            ensureColumn("performance_ratings", "updated_at", "DATETIME NULL");
            ensureColumn("performance_ratings", "manager_scores", "TEXT NULL");
            ensureColumn("performance_ratings", "reviewed_by", "VARCHAR(32) NULL");
            ensureColumn("performance_ratings", "reviewed_at", "DATETIME NULL");
            if (tableExists("pmstable")) {
                ensureColumn("pmstable", "phone", "VARCHAR(40) NULL");
                ensureColumn("pmstable", "department", "VARCHAR(120) NULL");
                ensureColumn("pmstable", "gennext_experience", "VARCHAR(40) NULL");
                ensureColumn("pmstable", "overall_experience", "VARCHAR(40) NULL");
                ensureColumn("pmstable", "notified_at", "DATETIME NULL");
                ensureColumn("pmstable", "notified_by", "VARCHAR(32) NULL");
            }
        } catch (RuntimeException exception) {
            log.warn("PMS schema check skipped: {}", exception.getMessage());
        }
    }

    private boolean tableExists(String table) {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?", Integer.class, table);
        return count != null && count > 0;
    }

    private void ensureColumn(String table, String column, String definition) {
        Integer count = jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?",
                Integer.class, table, column);
        if (count == null || count == 0) jdbc.execute("ALTER TABLE " + table + " ADD COLUMN " + column + " " + definition);
    }
}
