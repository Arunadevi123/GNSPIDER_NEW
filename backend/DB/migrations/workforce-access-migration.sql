-- Run once after the role migration. Leave requests did not previously store employee IDs,
-- so backfill only rows whose employee name maps to exactly one existing profile.
USE gns_hrms;

ALTER TABLE apply_leave ADD COLUMN employee_id VARCHAR(50) NULL;

UPDATE apply_leave l
JOIN (
    SELECT LOWER(TRIM(CONCAT_WS(' ', first_name, last_name))) AS normalized_name,
           MIN(TRIM(employee_id)) AS employee_id
    FROM employee_details
    WHERE employee_id IS NOT NULL AND TRIM(employee_id) <> ''
    GROUP BY LOWER(TRIM(CONCAT_WS(' ', first_name, last_name)))
    HAVING COUNT(DISTINCT TRIM(employee_id)) = 1
) d ON LOWER(TRIM(l.employee_name)) = d.normalized_name
SET l.employee_id = d.employee_id
WHERE l.employee_id IS NULL;

-- Review unresolved names; they remain inaccessible to self/team queries until corrected.
SELECT id, employee_name, date FROM apply_leave
WHERE employee_id IS NULL;
