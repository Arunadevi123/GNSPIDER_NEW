-- Run once against the configured gns_hrms database before deploying the four-role build.
-- portal_users is keyed by existing employee ID; employee/profile rows are not copied.
USE gns_hrms;

ALTER TABLE portal_users MODIFY role VARCHAR(32) NOT NULL;

UPDATE portal_users
SET role = CASE UPPER(REPLACE(REPLACE(TRIM(role), ' ', '_'), '-', '_'))
    WHEN 'SALES_MANAGER' THEN 'MANAGER'
    WHEN 'DELIVERY_MANAGER' THEN 'MANAGER'
    WHEN 'PROJECTMANAGER' THEN 'PROJECT_MANAGER'
    WHEN 'PROJECT_MANAGER' THEN 'PROJECT_MANAGER'
    WHEN 'ADMINISTRATOR' THEN 'ADMIN'
    ELSE UPPER(REPLACE(REPLACE(TRIM(role), ' ', '_'), '-', '_'))
END
WHERE UPPER(REPLACE(REPLACE(TRIM(role), ' ', '_'), '-', '_')) IN (
    'ADMIN', 'ADMINISTRATOR', 'MANAGER', 'SALES_MANAGER', 'DELIVERY_MANAGER',
    'EMPLOYEE', 'PROJECTMANAGER', 'PROJECT_MANAGER'
);

-- Existing login records keep their employee IDs; use the legacy account role as the source of truth.
UPDATE portal_users p
JOIN ua u ON TRIM(u.empid) = TRIM(p.employee_id)
SET p.role = CASE UPPER(REPLACE(REPLACE(TRIM(u.role1), ' ', '_'), '-', '_'))
    WHEN 'ADMIN' THEN 'ADMIN'
    WHEN 'ADMINISTRATOR' THEN 'ADMIN'
    WHEN 'MANAGER' THEN 'MANAGER'
    WHEN 'SALES_MANAGER' THEN 'MANAGER'
    WHEN 'DELIVERY_MANAGER' THEN 'MANAGER'
    WHEN 'PROJECTMANAGER' THEN 'PROJECT_MANAGER'
    WHEN 'PROJECT_MANAGER' THEN 'PROJECT_MANAGER'
    WHEN 'EMPLOYEE' THEN 'EMPLOYEE'
    ELSE p.role
END
WHERE UPPER(REPLACE(REPLACE(TRIM(u.role1), ' ', '_'), '-', '_')) IN (
    'ADMIN', 'ADMINISTRATOR', 'MANAGER', 'SALES_MANAGER', 'DELIVERY_MANAGER',
    'PROJECTMANAGER', 'PROJECT_MANAGER', 'EMPLOYEE'
);

-- Resolve any unsupported values before starting the updated application.
SELECT employee_id, role FROM portal_users
WHERE role NOT IN ('ADMIN', 'MANAGER', 'PROJECT_MANAGER', 'EMPLOYEE');
