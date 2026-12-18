USE gns_hrms;

CREATE TABLE IF NOT EXISTS monthly_timesheets (
  id BIGINT NOT NULL AUTO_INCREMENT,
  report_month CHAR(7) NOT NULL,
  generated_by VARCHAR(50) NOT NULL,
  generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_monthly_timesheets_month (report_month)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS monthly_timesheet_entries (
  id BIGINT NOT NULL AUTO_INCREMENT,
  timesheet_id BIGINT NOT NULL,
  dsr_id INT NOT NULL,
  report_date DATE DEFAULT NULL,
  employee_id VARCHAR(20) DEFAULT NULL,
  employee_name VARCHAR(100) DEFAULT NULL,
  project VARCHAR(100) DEFAULT NULL,
  project_task VARCHAR(100) DEFAULT NULL,
  project_task_summary VARCHAR(1000) DEFAULT NULL,
  work_hours DECIMAL(8,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (id),
  UNIQUE KEY uq_monthly_timesheet_entries_dsr (dsr_id),
  KEY idx_monthly_timesheet_entries_sheet (timesheet_id),
  CONSTRAINT fk_monthly_timesheet_entries_sheet
    FOREIGN KEY (timesheet_id) REFERENCES monthly_timesheets (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
