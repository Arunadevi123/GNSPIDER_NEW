# GNSpider Spring Boot API

This Java 21 / Spring Boot 3.5 service provides session-based authentication and password reset endpoints for the React app. MySQL stores employee accounts; passwords are stored as BCrypt hashes.

## Run locally

From the repository root, start MySQL with Docker Compose:

```powershell
docker compose up -d mysql
```

Then start the backend:

```powershell
cd backend
mvn spring-boot:run
```

Start the frontend in another terminal:

```powershell
cd frontend
npm run dev
```

The Vite development server proxies `/api` requests to `http://localhost:8081`.

## User provisioning

The backend does not create a demo or administrator account at startup. Provision portal accounts through your approved account setup process.

## Use an existing MySQL database

The backend uses the `gns_hrms` schema by default and stores portal login accounts in `portal_users`, separate from the legacy HRMS `employees` table. Run this once in MySQL Workbench or the MySQL CLI:

```sql
CREATE DATABASE IF NOT EXISTS gns_hrms;
USE gns_hrms;

CREATE TABLE IF NOT EXISTS portal_users (
    employee_id VARCHAR(32) NOT NULL,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(190) NOT NULL,
    department VARCHAR(120),
    designation VARCHAR(120),
    location VARCHAR(120),
    password_hash VARCHAR(100) NOT NULL,
    role VARCHAR(32) NOT NULL,
    PRIMARY KEY (employee_id),
    UNIQUE KEY uk_portal_users_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

If the database has legacy role names, run `DB/migrations/role-based-login-migration.sql` once before deploying. This normalizes authentication roles without copying employee/profile records.

Run `DB/migrations/workforce-access-migration.sql` once as well before using the workforce endpoints. It adds an employee ID to legacy leave requests and backfills only unambiguous employee-name matches. Unmatched records remain unavailable to employee and manager queries until their IDs are corrected.

Then start the backend with your local MySQL credentials in PowerShell:

```powershell
$env:DB_URL = 'jdbc:mysql://localhost:3306/gns_hrms?useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC'
$env:DB_USERNAME = 'root'
$env:DB_PASSWORD = '<your MySQL password>'
mvn spring-boot:run
```

Login accepts only Employee ID and password. The server loads the account role after authenticating the credentials.

Accounts can have additional active roles assigned to the same Employee ID. The backend creates `portal_user_roles` at startup, seeds each account's existing `portal_users.role`, and synchronizes supported values from `portal_users.roles` and `portal_users.additional_role` when those columns exist. Add another supported role directly with:

```sql
INSERT IGNORE INTO portal_user_roles (employee_id, role)
VALUES ('GNS-E-0277', 'EMPLOYEE');
```

Supported role values are `ADMIN`, `HR`, `MANAGER`, `TEAM_MANAGER`, `PROJECT_MANAGER`, and `EMPLOYEE`. The account menu shows a role selector only when more than one role is assigned. Switching roles updates the authenticated session and its permissions.

At startup, the backend imports recognized accounts from the legacy `ua` table into `portal_users` only when their employee ID and email are not already present. Passwords are BCrypt-hashed, and legacy role names are mapped to the supported roles. Existing employee/profile rows are left unchanged.

## API

- `POST /api/auth/login` accepts `{ "employeeId", "password" }`, verifies BCrypt credentials, loads the role from the account row, and creates an HTTP-only session cookie.
- `GET /api/auth/me` — returns the signed-in user's profile.
- `POST /api/auth/logout` — invalidates the session.
- `POST /api/auth/password-reset` — `{ "email", "newPassword", "confirmPassword" }`.

Employee details are scoped by role: employees can see their own profile, managers can see direct reports, project managers can see assigned project team members, and admins can see all profiles. Team relations use existing `employee_details.reporting_manager` and `projects` assignments.

Supported roles are `ADMIN`, `HR`, `MANAGER`, `PROJECT_MANAGER`, and `EMPLOYEE`. Only admins and HR can review and approve employee profile change requests. Frontend route guards control navigation while backend authorization remains the API security boundary.

Role-scoped workforce endpoints are available under `/api/workforce`: `GET /attendance`, `GET /attendance-tracker`, `GET /dsr`, `POST /dsr`, `GET /leave-requests`, `POST /leave-requests`, `GET /leave-balances`, and `PUT /leave-requests/{id}/decision`. Employees are scoped to their own ID, managers to direct reports, and project managers to assigned project members. Admins can review all records; managers can decide leave requests for direct reports.

The browser session expires after 30 minutes. Configure database settings with `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD`. Configure the allowed browser origin with `FRONTEND_ORIGIN`.

## Password reset deployment note

The current screen lets a user set a new password after entering their company email. This matches the requested prototype flow, but an email address alone does not prove account ownership. Before production, add a short-lived, single-use reset token delivered to that mailbox (or another verified identity flow), plus rate limiting and audit logging. Do not expose this direct reset endpoint to a public production deployment as-is.

The default `ddl-auto: update` and development database credentials are for local development. Use managed schema migrations and secret-backed production configuration before deployment.
