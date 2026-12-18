USE gns_hrms;
START TRANSACTION;

-- Update the existing login row by Employee ID when it is already present.
UPDATE portal_users
SET password_hash = '$2a$10$trerCjBwR8CHT49NUvDzI.0uRVGgMZexT0SsccokXoWThSc9H4i9a',
    role = 'ADMIN'
WHERE LOWER(TRIM(employee_id)) = 'megalai';

-- The legacy admin is in `sin`; create one portal login row only when it does not exist.
INSERT INTO portal_users
    (employee_id, name, email, department, designation, location, password_hash, role)
SELECT 'Megalai', 'Megalai', 'megalai@gennextplm.com', '', '', '',
       '$2a$10$trerCjBwR8CHT49NUvDzI.0uRVGgMZexT0SsccokXoWThSc9H4i9a', 'ADMIN'
FROM DUAL
WHERE NOT EXISTS (
    SELECT 1 FROM portal_users WHERE LOWER(TRIM(employee_id)) = 'megalai'
);

COMMIT;
