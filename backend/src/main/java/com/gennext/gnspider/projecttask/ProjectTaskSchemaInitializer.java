package com.gennext.gnspider.projecttask;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Creates the tables behind Project Management Tasks: assigned tasks, their daily entries and the files on those entries. */
@Component
public class ProjectTaskSchemaInitializer implements ApplicationRunner {
    private final JdbcTemplate jdbc;

    public ProjectTaskSchemaInitializer(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public void run(ApplicationArguments args) {
        // One row per employee, so every employee has their own status and entries.
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS project_tasks (
                    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    project_ref INT NOT NULL,
                    project_code VARCHAR(50) NULL,
                    project_name VARCHAR(255) NULL,
                    task_name VARCHAR(255) NOT NULL,
                    description VARCHAR(2000) NULL,
                    employee_id VARCHAR(32) NOT NULL,
                    employee_name VARCHAR(120) NOT NULL,
                    project_manager VARCHAR(255) NULL,
                    assigned_by VARCHAR(32) NOT NULL,
                    priority VARCHAR(20) NOT NULL DEFAULT 'Medium',
                    start_date DATE NOT NULL,
                    due_date DATE NOT NULL,
                    status VARCHAR(20) NOT NULL DEFAULT 'Assigned',
                    completed_on DATE NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    KEY idx_project_tasks_employee (employee_id),
                    KEY idx_project_tasks_project (project_ref)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
                """);
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS project_task_logs (
                    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    task_id BIGINT NOT NULL,
                    log_date DATE NOT NULL,
                    entry_type VARCHAR(10) NOT NULL DEFAULT 'WORK',
                    hours DECIMAL(4,2) NOT NULL DEFAULT 0,
                    summary VARCHAR(1000) NOT NULL,
                    support_type VARCHAR(100) NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    UNIQUE KEY uk_project_task_logs_day (task_id, log_date),
                    CONSTRAINT fk_project_task_logs_task FOREIGN KEY (task_id) REFERENCES project_tasks (id)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
                """);
        jdbc.execute("""
                CREATE TABLE IF NOT EXISTS project_task_files (
                    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                    log_id BIGINT NOT NULL,
                    file_name VARCHAR(255) NOT NULL,
                    file_size INT NOT NULL,
                    file_data LONGBLOB NOT NULL,
                    uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    CONSTRAINT fk_project_task_files_log FOREIGN KEY (log_id) REFERENCES project_task_logs (id) ON DELETE CASCADE
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci
                """);
        // Why the project manager sent a task back instead of approving it.
        Integer reviewNote = jdbc.queryForObject("""
                SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'project_tasks' AND column_name = 'review_note'
                """, Integer.class);
        if (reviewNote == null || reviewNote == 0) {
            jdbc.execute("ALTER TABLE project_tasks ADD COLUMN review_note VARCHAR(500) NULL");
        }
        // Whether the task belongs to a milestone or to the project as a whole, and which milestone.
        addColumn("activity_type", "VARCHAR(20) NULL");
        addColumn("milestone", "VARCHAR(255) NULL");
        // When the employee said it was finished, and when the project manager closed it.
        addColumn("finished_at", "TIMESTAMP NULL");
        // Activity ID like the execution plan's (PROJECT-M1-001) and the deliverable the task produces.
        addColumn("activity_code", "VARCHAR(80) NULL");
        addColumn("deliverable", "VARCHAR(500) NULL");
        addColumn("resource_loading", "VARCHAR(10) NULL");
        addColumn("closed_at", "TIMESTAMP NULL");
        addColumn("closed_by", "VARCHAR(120) NULL");
        // Completion sign-off: the project manager sends a finished task to the delivery manager, who approves it
        // or says it is not completed (with a note).
        addColumn("dm_status", "VARCHAR(20) NULL");
        addColumn("dm_request_note", "VARCHAR(500) NULL");
        addColumn("dm_requested_by", "VARCHAR(120) NULL");
        addColumn("dm_requested_at", "TIMESTAMP NULL");
        addColumn("dm_note", "VARCHAR(500) NULL");
        addColumn("dm_reviewed_by", "VARCHAR(120) NULL");
        addColumn("dm_reviewed_at", "TIMESTAMP NULL");
        // Every daily update is reviewed by the employee's reporting manager. Older entries stay unreviewed (NULL).
        addColumn("project_task_logs", "review_status", "VARCHAR(20) NULL");
        addColumn("project_task_logs", "review_note", "VARCHAR(500) NULL");
        addColumn("project_task_logs", "reviewed_by", "VARCHAR(120) NULL");
        addColumn("project_task_logs", "reviewed_at", "TIMESTAMP NULL");
    }

    private void addColumn(String column, String definition) {
        addColumn("project_tasks", column, definition);
    }

    private void addColumn(String table, String column, String definition) {
        Integer exists = jdbc.queryForObject("""
                SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?
                """, Integer.class, table, column);
        if (exists == null || exists == 0) jdbc.execute("ALTER TABLE " + table + " ADD COLUMN " + column + " " + definition);
    }
}
