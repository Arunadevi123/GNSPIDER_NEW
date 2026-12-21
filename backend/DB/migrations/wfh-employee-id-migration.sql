-- Run once against the HRMS database before starting the WFH API changes.
ALTER TABLE wfh ADD COLUMN employee_id VARCHAR(50) NULL AFTER id;

-- Backfill legacy rows so employees see only their own WFH requests.
UPDATE wfh w
JOIN (
    SELECT TRIM(employee_id) AS employee_id,
           LOWER(TRIM(CONCAT_WS(' ', NULLIF(TRIM(first_name), ''), NULLIF(TRIM(last_name), '')))) AS full_name
    FROM employee_details
    WHERE employee_id IS NOT NULL AND TRIM(employee_id) <> ''
) d ON LOWER(TRIM(w.employee_name)) = d.full_name
SET w.employee_id = d.employee_id
WHERE w.employee_id IS NULL OR TRIM(w.employee_id) = '';

CREATE INDEX idx_wfh_employee_id ON wfh (employee_id);

-- Normalize imported keys once so scoped API reads can use plain indexed equality.
UPDATE employee_details SET employee_id = TRIM(employee_id)
WHERE employee_id IS NOT NULL AND employee_id <> TRIM(employee_id);
UPDATE apply_leave SET employee_id = TRIM(employee_id)
WHERE employee_id IS NOT NULL AND employee_id <> TRIM(employee_id);
UPDATE leaves SET employee_id = TRIM(employee_id)
WHERE employee_id IS NOT NULL AND employee_id <> TRIM(employee_id);
UPDATE daily_status_report SET employee_id = TRIM(employee_id)
WHERE employee_id IS NOT NULL AND employee_id <> TRIM(employee_id);
UPDATE attendance SET employee_id = TRIM(employee_id)
WHERE employee_id IS NOT NULL AND employee_id <> TRIM(employee_id);
UPDATE attendance_tracker SET employee_id = TRIM(employee_id)
WHERE employee_id IS NOT NULL AND employee_id <> TRIM(employee_id);

CREATE INDEX idx_employee_details_employee_id ON employee_details (employee_id);
CREATE INDEX idx_apply_leave_employee_date ON apply_leave (employee_id, date);
CREATE INDEX idx_apply_leave_date ON apply_leave (date);
CREATE INDEX idx_leaves_employee_id ON leaves (employee_id);
CREATE INDEX idx_dsr_employee_date ON daily_status_report (employee_id, date);
CREATE INDEX idx_dsr_date ON daily_status_report (date);
CREATE INDEX idx_attendance_employee_date ON attendance (employee_id, attendance_date);
CREATE INDEX idx_attendance_date ON attendance (attendance_date);
CREATE INDEX idx_attendance_tracker_employee_date ON attendance_tracker (employee_id, date);
CREATE INDEX idx_attendance_tracker_date ON attendance_tracker (date);
