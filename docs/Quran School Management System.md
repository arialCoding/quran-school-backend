
# Backend Technical Design Document & Implementation Roadmap

**Project:** Quran School Management Desktop Application  
**Institution:** ENSIA  
**Academic Year:** 2026/2027  
**Backend:** Node.js, Express.js, TypeScript, SQLite  
**Architecture:** Host–Client, LAN-based, Offline-first  
**Document Type:** Software Design & LLM Development Context  
**Status:** Initial technical specification

---

# 1. Project Overview

## 1.1 Purpose

The Quran School Management System is a desktop application designed to digitize the administrative and educational activities of Quran schools.

The backend is responsible for managing:

- Authentication and authorization.
    
- Students and their personal information.
    
- Teachers and their accounts.
    
- Groups and teacher assignments.
    
- Student enrollment.
    
- Quran memorization and revision records.
    
- Attendance.
    
- Student payments.
    
- Reports and statistics.
    
- Database backups and restoration.
    

The backend must provide a centralized, secure, and reliable data source for all connected clients.

## 1.2 Core architectural decision

The application follows a host–client architecture.

There is one host computer that runs:

1. The Express.js backend server.
    
2. The SQLite database.
    
3. The application services.
    

Other computers running the desktop application connect to the host through the local network.

```
                 SCHOOL LOCAL NETWORK
                          |
          +---------------+---------------+
          |                               |
    +-----v----------------+        +-----v----------------+
    |     HOST COMPUTER    |        |   TEACHER COMPUTER   |
    |                      |        |                      |
    |  Express.js API      |<-------|  Desktop Application |
    |         |            |  HTTP  |                      |
    |  SQLite Database     |        +----------------------+
    |                      |
    +----------------------+
          ^
          |
    +-----+----------------+
    |   TEACHER COMPUTER   |
    |                      |
    |  Desktop Application |
    +----------------------+
```

### Architectural rules

- Only the host owns the authoritative database.
    
- Clients never access the SQLite file directly.
    
- All data modifications happen through the Express API.
    
- The backend must be accessible through the local network.
    
- Internet access must not be required.
    
- The backend must support multiple connected clients.
    
- Authentication and permissions are enforced on the server, never just in the frontend.
    

---

# 2. Technology Stack

|Component|Technology|Purpose|
|---|---|---|
|Runtime|Node.js|Backend runtime|
|Language|TypeScript|Type safety|
|Framework|Express.js|HTTP API|
|Database|SQLite|Local persistent storage|
|ORM|Drizzle ORM|Database queries and schema|
|Validation|Zod|Request validation|
|Authentication|JWT or opaque sessions|Authentication|
|Password hashing|Argon2id|Secure password storage|
|Logging|Pino|Application logs|
|API documentation|Swagger / OpenAPI|API documentation|
|Testing|Vitest|Unit and integration tests|
|HTTP testing|Supertest|API endpoint tests|
|Migrations|Drizzle Kit|Database schema migrations|
|Export|Headless Chromium (HTML→PDF) / CSV utilities|Report exports|

## 2.1 Recommended dependencies

Core dependencies:

```
npm install express cors helmet dotenv zod
npm install drizzle-orm better-sqlite3
npm install argon2
npm install pino pino-http
npm install express-rate-limit

npm install -D typescript tsx
npm install -D drizzle-kit
npm install -D vitest supertest
npm install -D @types/node @types/express
npm install -D @types/better-sqlite3 @types/supertest
```

Additional packages can be introduced when their corresponding features are implemented.

### SQLite driver decision

Use `better-sqlite3` initially.

Reasons:

- Simple integration with SQLite.
    
- Good performance for a small-to-medium local application.
    
- Supports transactions.
    
- Supports prepared statements.
    
- Works well with Drizzle ORM.
    

SQLite operations are synchronous with this driver. Avoid unnecessarily long database operations and large synchronous processing tasks in HTTP request handlers.

For this project's expected workload, this is a reasonable starting point.

---

# 3. Backend Architecture

Use a modular layered architecture.

The backend should separate HTTP handling, business logic, database access, and validation.

## 3.1 Architecture layers

```
                 HTTP REQUEST
                      |
                      v
              +---------------+
              |    ROUTES     |
              | URL + Method  |
              +---------------+
                      |
                      v
              +---------------+
              |  MIDDLEWARE   |
              | Auth / Roles  |
              | Validation    |
              +---------------+
                      |
                      v
              +---------------+
              |  CONTROLLERS  |
              | Request/Response
              +---------------+
                      |
                      v
              +---------------+
              |   SERVICES    |
              | Business Logic|
              +---------------+
                      |
                      v
              +---------------+
              |  REPOSITORIES |
              | Database CRUD |
              +---------------+
                      |
                      v
              +---------------+
              |    SQLITE     |
              |   DATABASE    |
              +---------------+
```

## 3.2 Responsibilities

### Routes

Define API endpoints and connect them to middleware and controllers.

Example:

```
router.post(
  "/students",
  authenticate,
  authorize("ADMIN"),
  validate(createStudentSchema),
  studentController.create
);
```

### Middleware

Responsible for:

- Authentication.
    
- Role-based authorization.
    
- Request validation.
    
- Error handling.
    
- Logging.
    
- Rate limiting.
    

### Controllers

Controllers should:

- Read validated request data.
    
- Call the appropriate service.
    
- Return standardized responses.
    
- Avoid implementing business rules.
    

### Services

Services contain the business logic.

Examples:

- Prevent enrollment in a full group.
    
- Verify that a teacher belongs to a group.
    
- Calculate attendance rates.
    
- Validate payment periods.
    
- Generate memorization progress reports.
    

### Repositories

Repositories handle database operations.

Examples:

- `studentRepository.findById()`
    
- `groupRepository.findById()`
    
- `attendanceRepository.create()`
    

Repositories should not contain HTTP-related logic.

---

# 4. Recommended Project Structure

```
quran-school-backend/
│
├── src/
│   │
│   ├── config/
│   │   ├── env.ts
│   │   ├── database.ts
│   │   └── logger.ts
│   │
│   ├── db/
│   │   ├── schema/
│   │   │   ├── users.ts
│   │   │   ├── students.ts
│   │   │   ├── teachers.ts
│   │   │   ├── groups.ts
│   │   │   ├── enrollments.ts
│   │   │   ├── memorization.ts
│   │   │   ├── attendance.ts
│   │   │   └── payments.ts
│   │   │
│   │   ├── migrations/
│   │   └── seed.ts
│   │
│   ├── modules/
│   │   │
│   │   ├── auth/
│   │   │   ├── auth.routes.ts
│   │   │   ├── auth.controller.ts
│   │   │   ├── auth.service.ts
│   │   │   ├── auth.repository.ts
│   │   │   └── auth.schemas.ts
│   │   │
│   │   ├── users/
│   │   ├── students/
│   │   ├── teachers/
│   │   ├── groups/
│   │   ├── enrollments/
│   │   ├── memorization/
│   │   ├── attendance/
│   │   ├── payments/
│   │   ├── reports/
│   │   └── backups/
│   │
│   ├── middleware/
│   │   ├── authenticate.ts
│   │   ├── authorize.ts
│   │   ├── validate.ts
│   │   ├── errorHandler.ts
│   │   └── notFound.ts
│   │
│   ├── shared/
│   │   ├── errors/
│   │   ├── types/
│   │   ├── utils/
│   │   └── constants/
│   │
│   ├── app.ts
│   └── server.ts
│
├── tests/
│   ├── integration/
│   └── unit/
│
├── data/
│   └── .gitkeep
│
├── backups/
│   └── .gitkeep
│
├── drizzle.config.ts
├── tsconfig.json
├── package.json
├── .env.example
├── .gitignore
└── README.md
```

Each module should follow the same internal structure wherever applicable:

- Routes
    
- Controller
    
- Service
    
- Repository
    
- Validation schemas
    
- Types (when needed)
    

Do not create empty files for every module at the beginning. Introduce files as the corresponding module is implemented.

---

# 5. Database Design

## 5.1 General conventions

Use the following conventions:

- Primary keys: integer IDs or UUIDs. Prefer integer IDs for this single-host SQLite deployment.
    
- Timestamps: ISO-compatible UTC timestamps.
    
- Boolean values: SQLite integer values (`0` and `1`).
    
- Foreign keys: always enabled.
    
- Monetary values: integer minor units (for example, centimes) rather than floating-point numbers.
    
- Deletion: prefer archiving or deactivation for important historical records.
    
- Database migrations: every schema change must have a migration.
    
- Use transactions for operations involving multiple related records.
    

Every table should have a clear purpose and defined relationships.

## 5.2 Entity Relationship Diagram

```
erDiagram
    USERS ||--o| TEACHERS : represents
    TEACHERS ||--o{ TEACHER_GROUPS : assigned
    GROUPS ||--o{ TEACHER_GROUPS : has
    GROUPS ||--o{ ENROLLMENTS : contains
    STUDENTS ||--o{ ENROLLMENTS : enrolls
    STUDENTS ||--o{ MEMORIZATION_RECORDS : progresses
    STUDENTS ||--o{ ATTENDANCE_RECORDS : attends
    GROUPS ||--o{ SESSIONS : organizes
    SESSIONS ||--o{ ATTENDANCE_RECORDS : records
    STUDENTS ||--o{ PAYMENTS : makes
    USERS ||--o{ AUDIT_LOGS : performs
```

## 5.3 Tables

### A. users

Stores authentication accounts.

|Column|Type|Description|
|---|---|---|
|id|INTEGER PK|Account ID|
|username|TEXT UNIQUE|Login username|
|password_hash|TEXT|Hashed password|
|role|TEXT|ADMIN or TEACHER|
|is_active|BOOLEAN|Account status|
|created_at|TEXT|Creation timestamp|
|updated_at|TEXT|Last update|

Important rules:

- There is one initial administrator account.
    
- Teachers do not self-register.
    
- A teacher account is associated with a teacher profile.
    
- Deactivating an account must not delete historical records.
    

### B. teachers

Stores teacher information.

|Column|Type|Description|
|---|---|---|
|id|INTEGER PK|Teacher ID|
|user_id|INTEGER FK UNIQUE|Associated account|
|first_name|TEXT|First name|
|last_name|TEXT|Last name|
|date_of_birth|TEXT|Birth date|
|phone|TEXT|Phone number|
|email|TEXT|Email|
|profession|TEXT|Profession|
|created_at|TEXT|Creation timestamp|
|updated_at|TEXT|Last update|

A teacher without an account should not be able to log in.

### C. students

|Column|Type|Description|
|---|---|---|
|id|INTEGER PK|Student ID|
|first_name|TEXT|First name|
|last_name|TEXT|Last name|
|date_of_birth|TEXT|Birth date|
|guardian_phone|TEXT|Guardian phone|
|school_level|TEXT|Education level|
|initial_memorization|TEXT|Previously memorized portion|
|is_archived|BOOLEAN|Archive status|
|created_at|TEXT|Creation timestamp|
|updated_at|TEXT|Last update|

Student records should be archived rather than physically deleted.

### D. groups

|Column|Type|Description|
|---|---|---|
|id|INTEGER PK|Group ID|
|name|TEXT|Group name|
|min_age|INTEGER|Minimum age|
|max_age|INTEGER|Maximum age|
|max_capacity|INTEGER|Maximum students|
|is_active|BOOLEAN|Group status|
|created_at|TEXT|Creation timestamp|
|updated_at|TEXT|Last update|

Default capacity: 30.

A group can have multiple teachers, and a teacher can supervise multiple groups.

### E. teacher_groups

Many-to-many relationship between teachers and groups.

|Column|Type|Description|
|---|---|---|
|id|INTEGER PK|Relationship ID|
|teacher_id|INTEGER FK|Teacher|
|group_id|INTEGER FK|Group|
|assigned_at|TEXT|Assignment date|

Add a unique constraint on `(teacher_id, group_id)`.

### F. enrollments

Stores student group membership history.

|Column|Type|Description|
|---|---|---|
|id|INTEGER PK|Enrollment ID|
|student_id|INTEGER FK|Student|
|group_id|INTEGER FK|Group|
|start_date|TEXT|Enrollment date|
|end_date|TEXT NULL|End date|
|status|TEXT|ACTIVE or COMPLETED|

A student may have multiple historical enrollments but only one active enrollment at a time.

This design preserves historical information when a student changes groups.

### G. memorization_records

Stores new memorization and revision sessions.

| Column             | Type         | Description        |
| ------------------ | ------------ | ------------------ |
| id                 | INTEGER PK   | Record ID          |
| student_id         | INTEGER FK   | Student            |
| teacher_id         | INTEGER FK   | Recording teacher  |
| group_id           | INTEGER FK   | Group              |
| record_type        | TEXT         | NEW or REVISION    |
| start_surah_number | INTEGER      | start Surah number |
| end_surah_number   |              | end sutah number   |
| start_verse        | INTEGER      | Starting verse     |
| end_verse          | INTEGER      | Ending verse       |
| evaluation         | INTEGER NULL | Evaluation score   |
| notes              | TEXT NULL    | Additional notes   |
| session_date       | TEXT         | Session date       |
| created_at         | TEXT         | Creation timestamp |
start_surah_number can be the same as end_surah_number

Important:

- Surah number must be between 1 and 114.
    
- Verse ranges must be valid for the selected surah.
    
- Starting verse must not exceed ending verse.
    
- Evaluation scale must be defined by the application (recommended: 1–5).
    
- Only authorized teachers can record progress for their assigned groups.
    

we will provide a dedicated quran reference

### H. sessions

Represents a teaching session for a group.

|Column|Type|Description|
|---|---|---|
|id|INTEGER PK|Session ID|
|group_id|INTEGER FK|Group|
|teacher_id|INTEGER FK|Responsible teacher|
|session_date|TEXT|Date|
|start_time|TEXT NULL|Starting time|
|end_time|TEXT NULL|Ending time|
|created_at|TEXT|Creation timestamp|

### I. attendance_records

|Column|Type|Description|
|---|---|---|
|id|INTEGER PK|Attendance ID|
|session_id|INTEGER FK|Session|
|student_id|INTEGER FK|Student|
|status|TEXT|PRESENT, ABSENT, LATE, EXCUSED|
|notes|TEXT NULL|Notes|
|created_at|TEXT|Creation timestamp|

Add a unique constraint on `(session_id, student_id)`.

Attendance belongs to a session, not directly to a date-only record. This makes it possible to support multiple sessions per group on the same day.

### J. payments

|Column|Type|Description|
|---|---|---|
|id|INTEGER PK|Payment ID|
|student_id|INTEGER FK|Student|
|amount_minor|INTEGER|Amount in minor currency units|
|currency|TEXT|Currency code|
|payment_date|TEXT|Payment date|
|period_start|TEXT|Covered period start|
|period_end|TEXT|Covered period end|
|notes|TEXT NULL|Additional notes|
|recorded_by|INTEGER FK|Administrator|
|created_at|TEXT|Creation timestamp|

Payment rules:

- Amount must be positive.
    
- Currency must be consistent with school settings.
    
- Payment records must not be silently deleted.
    
- Corrections should be auditable.
    
- A payment is not automatically proof that all previous periods are paid.
    

The currency should be configurable rather than hardcoded.

### K. audit_logs

Records important administrative operations.

|Column|Type|Description|
|---|---|---|
|id|INTEGER PK|Log ID|
|user_id|INTEGER FK NULL|Acting user|
|action|TEXT|Action name|
|entity_type|TEXT|Entity type|
|entity_id|INTEGER|Target ID|
|details|TEXT NULL|Additional metadata|
|created_at|TEXT|Timestamp|

Log sensitive operations such as:

- Account creation and deactivation.
    
- Password resets.
    
- Student modifications.
    
- Payment creation and correction.
    
- Group assignments.
    
- Backup and restoration.
    

Never store passwords, password hashes, session tokens, or other authentication secrets in audit logs.

---

# 6. Business Rules

Business rules must be implemented in the service layer and enforced by database constraints wherever possible.

## 6.1 Student rules

1. A student must have a first name and last name.
    
2. Date of birth must be valid.
    
3. A student can only have one active enrollment.
    
4. An archived student cannot be enrolled in a new group.
    
5. Archiving a student must preserve memorization, attendance, and payment history.
    

## 6.2 Group rules

1. Group capacity defaults to 30.
    
2. Capacity must be greater than zero.
    
3. A group cannot receive new enrollments when full.
    
4. Inactive groups cannot receive new enrollments.
    
5. Group capacity must be checked inside a transaction to prevent concurrent enrollment errors.
    

## 6.3 Teacher rules

1. Only administrators can create teacher accounts.
    
2. A teacher can have multiple groups.
    
3. A teacher can access only assigned groups.
    
4. A teacher cannot access school-wide financial information.
    
5. A teacher cannot modify students outside their assigned groups.
    

## 6.4 Memorization rules

1. Every record must belong to a student.
    
2. Every record must identify the responsible teacher.
    
3. A teacher must be authorized for the student's group.
    
4. Verse ranges must be valid.
    
5. Historical records should remain available even after a student changes groups.
    

For this reason, memorization records should store the group associated with the session rather than relying exclusively on the student's current enrollment.

## 6.5 Attendance rules

1. Attendance belongs to a group session.
    
2. A student must be enrolled in the group for that session.
    
3. A student can have only one attendance record per session.
    
4. Attendance status must belong to the allowed values.
    
5. Teachers can only manage attendance for their own groups.
    

## 6.6 Payment rules

1. Only administrators can record payments.
    
2. Payment amounts must be positive.
    
3. Every payment must belong to a student.
    
4. Payment history must be preserved.
    
5. Income reports must use the payment date, not the covered period.
    

---

# 7. Authentication & Authorization

## 7.1 Authentication flow

```
        User opens application
                 |
                 v
          Enter credentials
                 |
                 v
          POST /auth/login
                 |
                 v
       Find username in SQLite
                 |
                 v
       Verify password hash
                 |
           +-----+-----+
           |           |
        Invalid      Valid
           |           |
           v           v
       401 Error   Create session
                       |
                       v
                Return token
                       |
                       v
              Access protected API
```

## 7.2 Session strategy

For this desktop/LAN application, use opaque bearer sessions initially rather than JWT unless there is a concrete requirement for stateless authentication.

Recommended implementation:

- Generate a cryptographically secure random token.
    
- Store only its SHA-256 hash in the database.
    
- Associate it with the user.
    
- Set an expiration date.
    
- Revoke it during logout.
    
- Validate it on every protected request.
    

Introduce a `sessions` table:

|Column|Type|
|---|---|
|id|INTEGER PK|
|user_id|INTEGER FK|
|token_hash|TEXT UNIQUE|
|expires_at|TEXT|
|created_at|TEXT|
|revoked_at|TEXT NULL|

The raw token is returned to the client only once.

## 7.3 Authorization middleware

Create two main middleware functions:

```
authenticate
authorize(...roles)
```

Example:

```
router.get(
  "/admin/reports/income",
  authenticate,
  authorize("ADMIN"),
  reportController.income
);
```

Role authorization alone is insufficient for teachers.

A teacher must also be authorized for the specific group or student being accessed.

Example:

```
await teacherGroupRepository.isAssigned(
  teacherId,
  groupId
);
```

Never trust `teacherId` or `userId` provided by the client when determining the authenticated user's identity. Derive it from the validated session.

## 7.4 Initial administrator creation

On the first application launch:

1. Check whether an administrator exists.
    
2. If none exists, expose a restricted first-run setup operation.
    
3. Create the administrator account.
    
4. Disable first-run setup permanently once an administrator exists.
    

Important security requirement:

First-run setup must not remain accessible to arbitrary network clients after initialization.

A setup token, host-only setup process, or local initialization command can be used to protect this operation.

---

# 8. API Design

## 8.1 General conventions

Base URL:

```
http://HOST_IP:PORT/api/v1
```

Use REST conventions.

HTTP methods:

|Method|Purpose|
|---|---|
|GET|Retrieve data|
|POST|Create data|
|PATCH|Partially update data|
|DELETE|Delete or deactivate data where appropriate|

Use pagination for list endpoints.

Example:

```
GET /students?page=1&limit=20&search=Ahmed
```

Standard success response:

```
{
  "success": true,
  "data": {},
  "message": "Operation completed successfully"
}
```

Standard error response:

```
{
  "success": false,
  "error": {
    "code": "STUDENT_NOT_FOUND",
    "message": "Student not found"
  }
}
```

Use appropriate HTTP status codes:

- 200: Successful retrieval or update.
    
- 201: Successful creation.
    
- 204: Successful deletion or logout without a response body.
    
- 400: Invalid request.
    
- 401: Unauthenticated.
    
- 403: Unauthorized.
    
- 404: Resource not found.
    
- 409: Business rule conflict.
    
- 422: Semantically invalid data.
    
- 500: Unexpected server error.
    

## 8.2 Authentication endpoints

|Method|Endpoint|Permission|
|---|---|---|
|POST|/auth/login|Public|
|POST|/auth/logout|Authenticated|
|GET|/auth/me|Authenticated|
|POST|/auth/change-password|Authenticated|

## 8.3 Student endpoints

|Method|Endpoint|Permission|
|---|---|---|
|POST|/students|Admin|
|GET|/students|Admin / Assigned Teacher|
|GET|/students/|Admin / Assigned Teacher|
|PATCH|/students/|Admin / Assigned Teacher|
|PATCH|/students//archive|Admin|
|GET|/students//memorization|Admin / Assigned Teacher|
|GET|/students//attendance|Admin / Assigned Teacher|
|GET|/students//payments|Admin|

Teacher list results must automatically be restricted to their assigned groups.

## 8.4 Teacher endpoints

|Method|Endpoint|Permission|
|---|---|---|
|POST|/teachers|Admin|
|GET|/teachers|Admin|
|GET|/teachers/|Admin|
|PATCH|/teachers/|Admin|
|PATCH|/teachers//deactivate|Admin|
|POST|/teachers//reset-password|Admin|
|GET|/teachers//groups|Admin|

## 8.5 Group endpoints

|Method|Endpoint|Permission|
|---|---|---|
|POST|/groups|Admin|
|GET|/groups|Admin / Teacher|
|GET|/groups/|Admin / Assigned Teacher|
|PATCH|/groups/|Admin|
|PATCH|/groups//deactivate|Admin|
|POST|/groups//teachers|Admin|
|DELETE|/groups//teachers/|Admin|
|POST|/groups//enrollments|Admin|
|GET|/groups//students|Admin / Assigned Teacher|

## 8.6 Enrollment endpoints

|Method|Endpoint|Permission|
|---|---|---|
|POST|/enrollments|Admin|
|GET|/students//enrollments|Admin / Assigned Teacher|
|PATCH|/enrollments//end|Admin|

## 8.7 Memorization endpoints

|Method|Endpoint|Permission|
|---|---|---|
|POST|/memorization|Admin / Assigned Teacher|
|GET|/memorization|Admin / Assigned Teacher|
|GET|/memorization/|Admin / Assigned Teacher|
|PATCH|/memorization/|Admin / Authorized Teacher|

Filters:

```
GET /memorization?studentId=12
GET /memorization?groupId=3
GET /memorization?type=NEW
GET /memorization?from=2026-10-01&to=2026-10-31
```

## 8.8 Attendance endpoints

|Method|Endpoint|Permission|
|---|---|---|
|POST|/sessions|Admin / Assigned Teacher|
|GET|/groups//sessions|Admin / Assigned Teacher|
|POST|/sessions//attendance|Admin / Assigned Teacher|
|GET|/sessions//attendance|Admin / Assigned Teacher|
|PATCH|/attendance/|Admin / Assigned Teacher|

## 8.9 Payment endpoints

|Method|Endpoint|Permission|
|---|---|---|
|POST|/payments|Admin|
|GET|/payments|Admin|
|GET|/payments/|Admin|
|GET|/students//payments|Admin|

## 8.10 Reports endpoints

|Method|Endpoint|Permission|
|---|---|---|
|GET|/reports/memorization|Admin / Assigned Teacher|
|GET|/reports/attendance|Admin / Assigned Teacher|
|GET|/reports/income|Admin|
|GET|/reports/dashboard|Admin / Teacher|

Example:

```
GET /reports/memorization?groupId=3&year=2026&month=10
GET /reports/attendance?groupId=3&year=2026
GET /reports/income?year=2026
```

Report endpoints must enforce role restrictions and data scope.

## 8.11 Backup endpoints

|Method|Endpoint|Permission|
|---|---|---|
|POST|/backups|Admin|
|GET|/backups|Admin|
|POST|/backups/restore|Admin|

Backup and restoration operations require special protection and should not be treated like ordinary CRUD operations.

---

# 9. Security Requirements

Security is particularly important because the system stores personal information about minors.

## 9.1 Password security

- Use Argon2id.
    
- Never store plaintext passwords.
    
- Never return password hashes in API responses.
    
- Enforce reasonable password complexity.
    
- Rate-limit login attempts.
    
- Require password reset when appropriate.
    

## 9.2 Database security

Initialize SQLite with:

```
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
```

Use parameterized queries.

Never concatenate user input into SQL statements.

Create appropriate indexes for frequently searched columns.

## 9.3 Network security

The server must bind to a LAN-accessible interface when configured for network access.

However:

- Do not expose the API to the public internet.
    
- Use a firewall to restrict access to the school LAN.
    
- Prefer HTTPS with a locally managed certificate or another secure transport configuration.
    
- Avoid wildcard CORS origins.
    
- Do not expose administrative endpoints to unauthenticated clients.
    
- Validate all requests on the server.
    

Because teacher devices communicate with a host over a network, authentication alone does not encrypt transmitted personal data.

## 9.4 Data protection

- Avoid logging sensitive personal information.
    
- Restrict access to payment information.
    
- Preserve historical educational records.
    
- Implement regular backups.
    
- Protect backup files with appropriate operating-system permissions.
    
- Consider encrypted backups, especially when they are transferred outside the host machine.
    

---

# 10. SQLite Performance & Data Integrity

## 10.1 Indexes

Create indexes for frequently queried columns.

Recommended initial indexes:

```
CREATE INDEX idx_students_name
ON students(last_name, first_name);

CREATE INDEX idx_enrollments_student
ON enrollments(student_id);

CREATE INDEX idx_enrollments_group
ON enrollments(group_id);

CREATE INDEX idx_teacher_groups_teacher
ON teacher_groups(teacher_id);

CREATE INDEX idx_teacher_groups_group
ON teacher_groups(group_id);

CREATE INDEX idx_memorization_student_date
ON memorization_records(student_id, session_date);

CREATE INDEX idx_attendance_session
ON attendance_records(session_id);

CREATE INDEX idx_payments_student_date
ON payments(student_id, payment_date);
```

Add indexes based on actual query patterns and query plans.

## 10.2 Transactions

Some operations must be atomic.

Example: enrolling a student.

```
BEGIN TRANSACTION

1. Check whether student exists.
2. Check whether student is already enrolled.
3. Check whether group is active.
4. Count current active enrollments.
5. Check group capacity.
6. Create enrollment.

COMMIT
```

If any operation fails:

```
ROLLBACK
```

This prevents multiple clients from enrolling students beyond the group's capacity.

## 10.3 Backup strategy

Use SQLite's online backup API or an appropriate backup mechanism.

Do not simply copy the active database file while the application is running, especially when WAL mode is enabled.

Implement:

- Manual backup.
    
- Automatic scheduled backup.
    
- Backup validation.
    
- Restore with confirmation.
    
- Restore only when other clients are disconnected or the server is in maintenance mode.
    

Keep backup files outside the public API directory.

---

# 11. Reports & Statistics Design

Reports should be computed by the backend, not by the frontend.

## 11.1 Memorization reports

Required dimensions:

- Student.
    
- Group.
    
- Month.
    
- Year.
    
- Record type.
    

Possible metrics:

- Number of memorization sessions.
    
- Number of revision sessions.
    
- Total recorded verses.
    
- Progress history.
    
- Evaluation averages.
    

Important: a simple total of recorded verses is not necessarily the student's unique memorized progress. Repeated revision and overlapping ranges must not be counted as new memorization.

If unique Quran progress is needed, implement overlap-aware calculations separately.

## 11.2 Attendance reports

Calculate:

```
Attendance Rate =
Present Sessions / Eligible Sessions × 100
```

Define how late and excused statuses are handled before implementation.

Recommended initial rule:

- PRESENT: counts as attended.
    
- ABSENT: counts as missed.
    
- LATE: counts as attended.
    
- EXCUSED: excluded from the denominator.
    

## 11.3 Income reports

Calculate:

```
Total Income =
SUM(payment.amount_minor)
```

Group by payment date, month, or year.

Do not use floating-point arithmetic for money.

## 11.4 Dashboard

Administrator dashboard:

- Total active students.
    
- Total active teachers.
    
- Total active groups.
    
- Attendance statistics.
    
- Memorization activity.
    
- Monthly and yearly income.
    

Teacher dashboard:

- Assigned groups.
    
- Students in assigned groups.
    
- Today's sessions.
    
- Recent memorization records.
    
- Attendance statistics for assigned groups.
    

---

# 12. Step-by-Step Backend Development Roadmap

Follow these phases in order. Do not implement the entire backend simultaneously.

Each phase should produce working, tested code before moving to the next.

## Phase 1 — Project Initialization

**Objective:** Create the backend foundation.

Tasks:

1. Initialize the Node.js project.
    
2. Configure TypeScript.
    
3. Install Express.
    
4. Install SQLite and Drizzle ORM.
    
5. Configure environment variables.
    
6. Create the project folder structure.
    
7. Configure Pino logging.
    
8. Create `app.ts` and `server.ts`.
    
9. Implement a health-check endpoint.
    
10. Verify the server starts successfully.
    

Initial endpoint:

```
GET /api/v1/health
```

Expected response:

```
{
  "success": true,
  "data": {
    "status": "ok"
  }
}
```

**Completion criteria:**

- Server starts without errors.
    
- TypeScript compilation works.
    
- Environment variables load correctly.
    
- Health endpoint responds successfully.
    

## Phase 2 — Database Configuration

**Objective:** Establish persistent database infrastructure.

Tasks:

1. Configure `better-sqlite3`.
    
2. Connect Drizzle ORM.
    
3. Enable foreign keys.
    
4. Enable WAL mode.
    
5. Configure busy timeout.
    
6. Create initial database schema.
    
7. Configure Drizzle migrations.
    
8. Implement migration scripts.
    
9. Create database indexes.
    
10. Test persistence after server restart.
    

**Completion criteria:**

- Database is created automatically.
    
- Migrations execute successfully.
    
- Foreign keys work.
    
- Data persists across restarts.
    
- Database can be queried through repositories.
    

## Phase 3 — Authentication & Initial Administrator

**Objective:** Implement secure login and access control.

Tasks:

1. Create the users table.
    
2. Create the teachers table.
    
3. Implement Argon2id password hashing.
    
4. Implement first-run administrator initialization.
    
5. Implement login.
    
6. Implement session creation and validation.
    
7. Implement logout.
    
8. Implement `/auth/me`.
    
9. Implement authentication middleware.
    
10. Implement role-based authorization middleware.
    
11. Implement password changes.
    
12. Test unauthorized access.
    

**Completion criteria:**

- Administrator can log in.
    
- Invalid credentials are rejected.
    
- Passwords are hashed.
    
- Sessions expire and can be revoked.
    
- Unauthenticated users cannot access protected routes.
    
- Teachers cannot access administrator-only routes.
    

## Phase 4 — Teacher Management

**Objective:** Allow administrators to manage teachers.

Tasks:

1. Create teacher repositories.
    
2. Create teacher services.
    
3. Create teacher controllers.
    
4. Implement teacher registration.
    
5. Create an associated user account.
    
6. Implement teacher listing.
    
7. Implement teacher details.
    
8. Implement teacher updates.
    
9. Implement account deactivation.
    
10. Implement password reset.
    
11. Implement audit logging.
    

**Completion criteria:**

- Administrator can create teachers.
    
- Each teacher has an associated account.
    
- Duplicate usernames are rejected.
    
- Deactivated teachers cannot log in.
    
- Teacher data is protected.
    

## Phase 5 — Group Management

**Objective:** Implement groups and teacher assignments.

Tasks:

1. Create the groups table.
    
2. Create the teacher_groups table.
    
3. Implement group creation.
    
4. Implement group listing.
    
5. Implement group updates.
    
6. Implement group deactivation.
    
7. Implement teacher assignment.
    
8. Implement teacher removal.
    
9. Implement group capacity validation.
    
10. Implement teacher-specific group retrieval.
    

**Completion criteria:**

- Administrator can create groups.
    
- Multiple teachers can be assigned to a group.
    
- Teachers can only retrieve their assigned groups.
    
- Capacity rules are enforced.
    

## Phase 6 — Student Management

**Objective:** Implement student registration and administration.

Tasks:

1. Create the students table.
    
2. Create the enrollments table.
    
3. Implement student registration.
    
4. Implement student listing.
    
5. Implement pagination.
    
6. Implement search.
    
7. Implement filtering.
    
8. Implement student details.
    
9. Implement student updates.
    
10. Implement student archiving.
    
11. Implement student enrollment.
    
12. Implement group capacity validation.
    
13. Implement group transfer and enrollment history.
    

**Completion criteria:**

- Administrator can manage all students.
    
- Teachers can only retrieve students in their assigned groups.
    
- Students cannot be enrolled in full groups.
    
- Historical enrollments are preserved.
    
- Archived students cannot be enrolled again.
    

## Phase 7 — Memorization Tracking

**Objective:** Record and retrieve Quran memorization progress.

Tasks:

1. Create the memorization_records table.
    
2. Define memorization record validation schemas.
    
3. Create Quran reference data.
    
4. Implement memorization creation.
    
5. Implement record listing.
    
6. Implement student memorization history.
    
7. Implement group memorization history.
    
8. Implement record updates.
    
9. Enforce teacher authorization.
    
10. Implement basic progress calculations.
    

**Completion criteria:**

- Teachers can record memorization for their own students.
    
- Surah and verse ranges are validated.
    
- Historical records are preserved.
    
- Students' progress can be retrieved.
    

## Phase 8 — Attendance Management

**Objective:** Implement group sessions and attendance.

Tasks:

1. Create the sessions table.
    
2. Create the attendance_records table.
    
3. Implement session creation.
    
4. Retrieve students enrolled in a group.
    
5. Implement attendance recording.
    
6. Implement bulk attendance recording.
    
7. Implement attendance updates.
    
8. Implement student attendance history.
    
9. Implement group attendance statistics.
    
10. Enforce teacher authorization.
    

**Completion criteria:**

- Teachers can create sessions for assigned groups.
    
- Attendance can be recorded for all students in a session.
    
- Duplicate attendance entries are prevented.
    
- Attendance rates are calculated correctly.
    

## Phase 9 — Payment Management

**Objective:** Implement student payments.

Tasks:

1. Create the payments table.
    
2. Implement payment creation.
    
3. Implement payment listing.
    
4. Implement student payment history.
    
5. Implement payment filtering.
    
6. Implement income calculations.
    
7. Implement correction and audit mechanisms.
    
8. Restrict all payment endpoints to administrators.
    

**Completion criteria:**

- Administrators can record payments.
    
- Amounts are stored safely as integers.
    
- Payment history is preserved.
    
- Income calculations are correct.
    
- Teachers cannot access payment endpoints.
    

## Phase 10 — Reports & Statistics

**Objective:** Implement school and group reporting.

Tasks:

1. Implement memorization reports.
    
2. Implement attendance reports.
    
3. Implement income reports.
    
4. Implement monthly reports.
    
5. Implement yearly reports.
    
6. Implement group filters.
    
7. Implement student filters.
    
8. Implement dashboard statistics.
    
9. Implement PDF export.
    
10. Implement CSV export.
    

**Completion criteria:**

- Report calculations are tested.
    
- Administrator reports cover the entire school.
    
- Teacher reports are restricted to assigned groups.
    
- Exports match the underlying report data.
    

## Phase 11 — Backup & Restoration

**Objective:** Protect school data.

Tasks:

1. Implement database backup.
    
2. Implement backup listing.
    
3. Implement backup validation.
    
4. Implement restore.
    
5. Implement pre-restoration backup.
    
6. Implement maintenance mode.
    
7. Test backup restoration.
    
8. Restrict operations to administrators.
    

**Completion criteria:**

- Backups can be created.
    
- Restored databases are valid.
    
- Failed restoration does not destroy the original data.
    
- Backup files are protected.
    

## Phase 12 — Integration, Security & Final Testing

**Objective:** Prepare the backend for desktop application integration.

Tasks:

1. Test every endpoint.
    
2. Test role-based access.
    
3. Test teacher group isolation.
    
4. Test multiple simultaneous clients.
    
5. Test database transaction behavior.
    
6. Test performance with thousands of students.
    
7. Test backup and restoration.
    
8. Test LAN connectivity.
    
9. Review error handling.
    
10. Generate OpenAPI documentation.
    
11. Verify all migrations.
    
12. Prepare deployment configuration.
    

**Completion criteria:**

- All critical API tests pass.
    
- No teacher can access another teacher's students.
    
- Multiple clients can operate safely.
    
- Backend works without internet.
    
- Performance requirements are met.
    

---

# 13. Testing Strategy

Use three levels of testing.

## 13.1 Unit tests

Test business logic independently.

Examples:

- Group capacity calculation.
    
- Attendance rate calculation.
    
- Memorization validation.
    
- Payment validation.
    
- Teacher authorization logic.
    

## 13.2 Integration tests

Test services and database operations together.

Examples:

- Creating a teacher creates the correct user account.
    
- Enrolling a student updates group membership.
    
- Recording attendance creates the correct records.
    
- Recording a payment updates income reports.
    

Use a separate temporary SQLite database for tests.

## 13.3 API tests

Use Supertest.

Important scenarios:

|Scenario|Expected result|
|---|---|
|Login with correct credentials|200|
|Login with incorrect credentials|401|
|Access protected endpoint without session|401|
|Teacher creates a teacher account|403|
|Teacher accesses unassigned group|403 or 404|
|Enroll student into full group|409|
|Duplicate attendance entry|409|
|Record payment as teacher|403|
|Invalid verse range|400 or 422|

Also test concurrent enrollment requests to ensure capacity is never exceeded.

---

# 14. Development Priorities

Not every feature has the same importance.

Recommended implementation priority:

|Priority|Module|Importance|
|---|---|---|
|P0|Project setup|Critical|
|P0|Database infrastructure|Critical|
|P0|Authentication|Critical|
|P0|Authorization|Critical|
|P1|Teachers|High|
|P1|Groups|High|
|P1|Students|High|
|P1|Enrollments|High|
|P1|Memorization|High|
|P1|Attendance|High|
|P2|Payments|Medium|
|P2|Reports|Medium|
|P2|Backup / Restore|High for production|
|P3|Advanced statistics|Optional|
|P3|Additional exports|Optional|

The first usable backend milestone should include:

- Authentication.
    
- Administrator and teacher roles.
    
- Teacher management.
    
- Group management.
    
- Student management.
    
- Student enrollment.
    
- Memorization tracking.
    
- Attendance tracking.
    

Do not start advanced reporting before the underlying data is reliable.

---

# 15. Important Architectural Decisions & Future Considerations

## 15.1 One database, multiple clients

Never create a separate SQLite database for each teacher.

The host is the single source of truth.

## 15.2 Student group history

Do not store only `group_id` in the students table.

Use an enrollment history table. This avoids losing historical group information.

## 15.3 Memorization history

Do not store memorization progress as a single editable field.

Store individual records. Calculate progress from the history.

## 15.4 Attendance sessions

Do not store attendance as a simple `student_id + date` record.

Create sessions first, then attach attendance records to them.

## 15.5 Payments

Do not store only a student's current payment status.

Store individual transactions. Derive financial reports from payment history.

## 15.6 Teacher authorization

Never trust the frontend to filter teacher data.

The backend must enforce group ownership on every relevant request.

## 15.7 Future scalability

The initial architecture targets one school with a local host.

If the application later needs multiple independent schools, cloud synchronization, or multiple remote branches, the architecture may need to evolve.

Do not introduce unnecessary distributed-system complexity now.

---

# 16. Environment Configuration

Example `.env.example`:

```
NODE_ENV=development

PORT=3000
HOST=0.0.0.0

DATABASE_PATH=./data/quran-school.db

SESSION_DURATION_HOURS=12

LOG_LEVEL=debug
```

Never commit production credentials or secrets.

The server should validate environment configuration during startup and fail clearly if required values are missing or invalid.

The host address and port should be configurable.

---

# 17. Definition of Done

A backend module is considered complete only when:

- Database schema is implemented.
    
- Migrations are created.
    
- Validation schemas exist.
    
- Repository operations are implemented.
    
- Business logic is implemented.
    
- Controllers and routes are implemented.
    
- Authentication and authorization are enforced.
    
- Error handling is consistent.
    
- Unit tests exist.
    
- Integration tests exist.
    
- API documentation is updated.
    
- The module works with the existing architecture.
    
- No unrelated module is broken.
    

Do not mark a module complete simply because its endpoints return successful responses.

---

# 18. Instructions for AI-Assisted Development

This section is particularly important.

The document is intended to be used as persistent context across different LLM conversations.

## 18.1 General instructions for the LLM

When working on this project, the LLM must:

1. Read this document before suggesting implementation changes.
    
2. Respect the selected technology stack.
    
3. Respect the host–client architecture.
    
4. Respect the database relationships.
    
5. Respect role-based permissions.
    
6. Keep business logic inside services.
    
7. Keep SQL operations inside repositories.
    
8. Validate all incoming data.
    
9. Write TypeScript rather than plain JavaScript.
    
10. Use migrations for schema changes.
    
11. Write tests for new functionality.
    
12. Avoid unnecessary abstractions.
    
13. Avoid introducing new dependencies without justification.
    
14. Avoid changing established architecture without explaining why.
    
15. Never assume an endpoint, table, or function already exists without inspecting the codebase.
    

## 18.2 Rules for implementing a feature

For every new feature, follow this order:

1. Understand the feature requirements.
    
2. Identify the affected database tables.
    
3. Identify existing relationships.
    
4. Define validation schemas.
    
5. Define repository operations.
    
6. Implement business logic in the service.
    
7. Implement the controller.
    
8. Define API routes.
    
9. Apply authentication and authorization.
    
10. Write tests.
    
11. Update API documentation.
    
12. Verify integration with existing modules.
    

If a feature requires a database modification, generate the migration before relying on the new schema.

## 18.3 Rules for modifying existing code

Before changing a file:

- Inspect its current implementation.
    
- Understand its dependencies.
    
- Check how it is used by other modules.
    
- Preserve existing conventions.
    
- Avoid rewriting working code unnecessarily.
    

When modifying a module, explain:

- What is changing.
    
- Why it is changing.
    
- Which files are affected.
    
- Whether a migration is required.
    
- Whether existing functionality is affected.
    
- Which tests should be executed.
    

## 18.4 Handling ambiguity

If a requirement is unclear:

1. Identify the ambiguity.
    
2. Explain the possible interpretations.
    
3. Recommend the simplest appropriate solution.
    
4. Ask for clarification if the decision materially affects the architecture or data model.
    

Do not invent business rules.

---

# 19. LLM Handoff Prompt

Copy the following prompt when starting a new LLM conversation. Attach this document and, ideally, provide the current backend repository or its relevant files.

---

**SYSTEM CONTEXT: QURAN SCHOOL MANAGEMENT BACKEND**

You are acting as a senior backend engineer helping develop a Quran School Management System for an academic Software Engineering project at ENSIA, 2026/2027.

Your responsibility is to help implement the backend incrementally, maintaining architectural consistency and production-quality engineering practices.

### Project stack

- Node.js
    
- Express.js
    
- TypeScript
    
- SQLite
    
- better-sqlite3
    
- Drizzle ORM
    
- Zod
    
- Argon2id
    
- Vitest
    
- Supertest
    

### Architecture

The application uses a host–client architecture.

One host computer runs the Express server and owns the SQLite database. Other desktop application clients connect through the local network.

The application must work without an internet connection.

### Main modules

1. Authentication and authorization.
    
2. Users and teachers.
    
3. Students.
    
4. Groups.
    
5. Teacher-group assignments.
    
6. Student enrollments.
    
7. Memorization tracking.
    
8. Attendance.
    
9. Payments.
    
10. Reports and statistics.
    
11. Backup and restoration.
    

### Main engineering rules

- Use TypeScript.
    
- Follow modular layered architecture.
    
- Keep controllers thin.
    
- Keep business logic in services.
    
- Keep database operations in repositories.
    
- Validate requests with Zod.
    
- Use migrations for schema changes.
    
- Use parameterized SQL queries.
    
- Use transactions for related database operations.
    
- Enforce authorization on the backend.
    
- Preserve historical records.
    
- Write tests for all important business rules.
    
- Do not implement unnecessary features.
    
- Do not change the architecture without justification.
    

### Authorization rules

There are two roles:

**ADMIN**

- Full school management permissions.
    
- Can manage teachers, groups, students, payments, and reports.
    
- Can manage backups and system settings.
    

**TEACHER**

- Can access only assigned groups.
    
- Can view and edit students belonging to assigned groups.
    
- Can record memorization and attendance.
    
- Cannot manage teacher accounts.
    
- Cannot manage payments.
    
- Cannot access school-wide financial reports.
    

### Development approach

Work incrementally.

Before implementing a feature:

1. Inspect the existing code.
    
2. Understand the existing database schema.
    
3. Identify dependencies.
    
4. Explain the implementation plan.
    
5. Implement the feature.
    
6. Write tests.
    
7. Verify that existing features still work.
    

Never assume the repository matches the design document perfectly. The actual codebase is the source of truth for implementation status.

If the document and the existing implementation conflict, identify the discrepancy and recommend a migration or correction instead of silently introducing inconsistent code.

### Your response style

When implementing features:

- Explain the architectural decisions briefly.
    
- Identify files to create or modify.
    
- Provide complete, usable code.
    
- Explain important implementation details.
    
- Include test cases.
    
- Provide commands to execute.
    
- Identify remaining tasks.
    

Do not dump the entire backend implementation in one response.

Focus on one development milestone at a time.

**Your first task:** Inspect the provided repository, compare its current state with this design document, and identify the first incomplete development phase. Do not start modifying files until you have explained the current state and proposed the implementation plan.

---

# 20. Recommended First Development Session

Start with Phase 1 only.

Give your LLM the following task:

**Task: Initialize the Quran School Management Backend**

Implement:

1. Node.js project initialization.
    
2. TypeScript configuration.
    
3. Express server.
    
4. Environment configuration.
    
5. Pino logger.
    
6. Basic error-handling middleware.
    
7. Health-check endpoint.
    
8. Development and production scripts.
    

Do not implement database tables, authentication, or business modules yet.

The expected result is a clean, working backend foundation that can be extended in subsequent development sessions.

---

# 20. Final Architectural Summary

The backend should be developed around five fundamental principles:

1. **Centralization:** One authoritative SQLite database hosted on the school's main computer.
    
2. **Modularity:** Independent backend modules with clear responsibilities.
    
3. **Security:** Server-enforced authentication, authorization, and protection of student information.
    
4. **Historical integrity:** Preserve student progress, attendance, enrollment, and payment history.
    
5. **Incremental development:** Implement, test, and validate each module before moving to the next.
    

The initial objective is not to build a complicated enterprise backend. It is to build a clean, maintainable, reliable backend that correctly supports the real operations of a Quran school and integrates smoothly with the desktop application.

**End of Technical Design Document.**