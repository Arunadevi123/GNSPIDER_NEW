-- Run once against the gns_hrms database to enable account role switching.
-- The portal_users.role column remains the default role; this table stores
-- any additional roles assigned to the same Employee ID.
USE gns_hrms;

CREATE TABLE IF NOT EXISTS portal_user_roles (
    employee_id VARCHAR(32) NOT NULL,
    role VARCHAR(32) NOT NULL,
    PRIMARY KEY (employee_id, role),
    CONSTRAINT fk_portal_user_roles_employee
        FOREIGN KEY (employee_id) REFERENCES portal_users (employee_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Seed each account's current role as an assigned role. Additional roles can
-- then be added with another row for that employee_id.
INSERT IGNORE INTO portal_user_roles (employee_id, role)
SELECT employee_id, role FROM portal_users;
