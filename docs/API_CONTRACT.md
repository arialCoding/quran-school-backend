# Quran School Management System
# API Contract — Frontend & Backend

**Project:** Quran School Management Desktop Application  
**Institution:** ENSIA  
**Academic Year:** 2026/2027  
**API Version:** v1  
**Backend:** Express.js + TypeScript + SQLite  
**Frontend:** React + JavaScript  
**Status:** Initial contract — subject to agreed revisions

---

# 1. General API Conventions

## 1.1 Base URL

The API uses the following base URL:

```text
http://HOST_IP:3000/api/v1
```

For local development:

```text
http://localhost:3000/api/v1
```

The host IP and port must be configurable on the frontend because teacher computers connect to the host through the local network.

## 1.2 Request format

- All request and response bodies use JSON.
- All property names use `camelCase`.
- All IDs are integers.
- Dates use ISO 8601 formats.
- Boolean values use `true` and `false`.
- Empty optional values use `null`.
- All protected endpoints require authentication.

Headers:

```http
Content-Type: application/json
Authorization: Bearer <session_token>
```

## 1.3 Standard success response

Single resource:

```json
{
  "success": true,
  "data": {
    "id": 1
  },
  "message": "Operation completed successfully"
}
```

List response:

```json
{
  "success": true,
  "data": {
    "items": [],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 100,
      "totalPages": 5
    }
  }
}
```

The `message` field is optional.

## 1.4 Standard error response

```json
{
  "success": false,
  "error": {
    "code": "STUDENT_NOT_FOUND",
    "message": "Student not found",
    "details": null
  }
}
```

`details` can contain validation errors:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request data",
    "details": {
      "firstName": "First name is required"
    }
  }
}
```

## 1.5 HTTP status codes

| Code | Meaning |
|---|---|
| 200 | Successful operation |
| 201 | Resource created |
| 204 | Successful operation, no response body |
| 400 | Invalid request |
| 401 | Authentication required or invalid session |
| 403 | Insufficient permissions |
| 404 | Resource not found |
| 409 | Business rule conflict |
| 422 | Invalid data or business validation |
| 500 | Internal server error |

---

# 2. Common Data Types

Both teams must use these conventions.

| Field | Type | Example |
|---|---|---|
| id | Number | 12 |
| firstName | String | "Ahmed" |
| lastName | String | "Benali" |
| dateOfBirth | String | "2012-05-15" |
| createdAt | String | "2026-11-06T10:30:00.000Z" |
| isActive | Boolean | true |
| isArchived | Boolean | false |

### Enumerations

**User roles**

```text
ADMIN
TEACHER
```

**Memorization types**

```text
NEW
REVISION
```

**Attendance statuses**

```text
PRESENT
ABSENT
LATE
EXCUSED
```

**Enrollment statuses**

```text
ACTIVE
COMPLETED
```

**Currency**

Use ISO 4217 currency codes, such as:

```text
DZD
```

Money is represented as integer minor units.

Example: `150000` represents 1,500.00 DZD.

---

# 3. Authentication

All authentication operations are handled through `/auth`.

## 3.1 Login

`POST /auth/login`

**Permission:** Public

Request:

```json
{
  "username": "admin",
  "password": "password123"
}
```

Response — 200:

```json
{
  "success": true,
  "data": {
    "token": "session_token_here",
    "expiresAt": "2026-11-07T10:30:00.000Z",
    "user": {
      "id": 1,
      "username": "admin",
      "role": "ADMIN",
      "teacherId": null
    }
  }
}
```

For a teacher, `teacherId` contains the associated teacher profile ID.

## 3.2 Logout

`POST /auth/logout`

**Permission:** Authenticated

Response: 204, no body.

## 3.3 Current user

`GET /auth/me`

**Permission:** Authenticated

Response:

```json
{
  "success": true,
  "data": {
    "id": 2,
    "username": "teacher01",
    "role": "TEACHER",
    "teacherId": 5
  }
}
```

## 3.4 Change password

`POST /auth/change-password`

**Permission:** Authenticated

Request:

```json
{
  "currentPassword": "oldPassword",
  "newPassword": "newPassword123"
}
```

Response: 200.

## 3.5 First-run setup status

`GET /setup/status`

**Permission:** Public

Tells the client whether the application still needs its first-run setup (no administrator exists yet).

Response — 200:

```json
{
  "success": true,
  "data": { "needsSetup": true }
}
```

## 3.6 First-run setup

`POST /setup`

**Permission:** Public — **only while no administrator exists**. Once setup succeeds (or an admin is created with `npm run admin:create`) this endpoint permanently returns `409 SETUP_ALREADY_COMPLETED`.

Creates the supervisor (ADMIN) account and the school profile in a single transaction. The client then logs in with `POST /auth/login`.

Request:

```json
{
  "admin": {
    "username": "supervisor",
    "password": "Super1234"
  },
  "school": {
    "name": "مدرسة النور لتحفيظ القرآن",
    "directorName": "أحمد بن علي",
    "phone": "+213 555 12 34 56",
    "address": "الجزائر العاصمة"
  }
}
```

- `admin.username`: 3–32 characters, letters, digits, `.`, `_`, `-`.
- `admin.password`: at least 8 characters, with at least one letter and one digit.
- `school.name` is required; `directorName`, `phone`, `address` are optional (empty → `null`).

Response — 201:

```json
{
  "success": true,
  "data": {
    "user": { "id": 1, "username": "supervisor", "role": "ADMIN" },
    "school": {
      "name": "مدرسة النور لتحفيظ القرآن",
      "directorName": "أحمد بن علي",
      "phone": "+213 555 12 34 56",
      "address": "الجزائر العاصمة",
      "updatedAt": "2026-12-01T20:00:00.000Z"
    }
  },
  "message": "Setup completed successfully"
}
```

Errors: `400 VALIDATION_ERROR`, `409 SETUP_ALREADY_COMPLETED`.

## 3.7 School information

`GET /school`

**Permission:** Authenticated

Returns the school profile entered during first-run setup (same `school` object as above). `404 SCHOOL_NOT_FOUND` if the installation was initialized without setup (CLI admin script).

`PATCH /school`

**Permission:** ADMIN

Updates the school profile and returns the updated object. Fields are optional, but at least one must be supplied. Empty optional values become `null`. If the profile does not exist (for example, a CLI-created admin), `name` is required and the request creates it. Changes are audit-logged.

Request example:

```json
{
  "name": "مدرسة النور",
  "directorName": "أحمد بن علي",
  "phone": "+213 555 12 34 56",
  "address": "الجزائر العاصمة"
}
```

---

# 4. Students

Base endpoint: `/students`

## 4.1 Student object

```json
{
  "id": 1,
  "firstName": "Ahmed",
  "lastName": "Benali",
  "dateOfBirth": "2012-05-15",
  "guardianPhone": "0550123456",
  "schoolLevel": "Middle School",
  "initialMemorization": "Juz Amma",
  "isArchived": false,
  "currentGroup": {
    "id": 3,
    "name": "Group A",
    "enrollmentId": 7,
    "startDate": "2026-09-01"
  },
  "createdAt": "2026-11-01T10:00:00.000Z",
  "updatedAt": "2026-11-01T10:00:00.000Z"
}
```

## 4.2 Create student

`POST /students`

**Permission:** ADMIN

Request:

```json
{
  "firstName": "Ahmed",
  "lastName": "Benali",
  "dateOfBirth": "2012-05-15",
  "guardianPhone": "0550123456",
  "schoolLevel": "Middle School",
  "initialMemorization": "Juz Amma"
}
```

Response: 201 with the created student.

## 4.3 Get students

`GET /students`

**Permission:** ADMIN / TEACHER

Query parameters:

| Parameter | Type | Description |
|---|---|---|
| page | Number | Page number |
| limit | Number | Results per page |
| search | String | Search by student name |
| groupId | Number | Filter by group |
| isArchived | Boolean | Filter archived students |

Example:

```text
GET /students?page=1&limit=20&search=Ahmed&groupId=2
```

Teachers automatically receive only students belonging to their assigned groups.
Each student includes `currentGroup` (or `null`) with the active group and enrollment start date.

## 4.3a Student overview

`GET /students/overview`

**Permission:** ADMIN / TEACHER

Uses the same filters and pagination as `GET /students`, plus optional `date` (`YYYY-MM-DD`, defaults to today). Returns paginated student items with `memorizationProgress` (all-time summary or `null`) and `todayAttendance` (attendance records for `date`) embedded in each item. Teacher data remains restricted to currently assigned groups. This avoids per-student follow-up requests on the roster page.

## 4.3b Student selector options

`GET /students/options`

**Permission:** ADMIN / TEACHER

Returns `{ "items": [{ "id": 1, "firstName": "Ahmed", "lastName": "Benali" }] }` without pagination. Supports optional `search`, `groupId`, and `isArchived` (defaults to `false`). Teacher results are limited to students in their assigned groups.

## 4.4 Get student details

`GET /students/:id`

**Permission:** ADMIN / TEACHER (assigned group only)

Response: 200 with the student object.

## 4.5 Update student

`PATCH /students/:id`

**Permission:** ADMIN / TEACHER (assigned group only)

Request:

```json
{
  "guardianPhone": "0660123456",
  "schoolLevel": "High School"
}
```

Only supplied fields are modified.

## 4.6 Archive student

`PATCH /students/:id/archive`

**Permission:** ADMIN

Response:

```json
{
  "success": true,
  "data": {
    "id": 1,
    "isArchived": true
  }
}
```

---

# 5. Teachers

Base endpoint: `/teachers`

## 5.1 Teacher object

```json
{
  "id": 1,
  "userId": 5,
  "firstName": "Mohamed",
  "lastName": "Kaci",
  "dateOfBirth": "1995-04-12",
  "phone": "0550123456",
  "email": "teacher@example.com",
  "profession": "Teacher",
  "isActive": true,
  "groups": [
    {
      "id": 1,
      "name": "Group A"
    }
  ]
}
```

## 5.2 Create teacher

`POST /teachers`

**Permission:** ADMIN

Request:

```json
{
  "username": "teacher01",
  "password": "temporaryPassword123",
  "firstName": "Mohamed",
  "lastName": "Kaci",
  "dateOfBirth": "1995-04-12",
  "phone": "0550123456",
  "email": "teacher@example.com",
  "profession": "Teacher"
}
```

The backend creates both the teacher profile and user account.

Response: 201 with the teacher object. Never return the password or password hash.

## 5.3 List teachers

`GET /teachers`

**Permission:** ADMIN

Supports pagination and search.
Each teacher in the paginated response includes a `groups` array with the groups currently assigned to them.

## 5.4 Get teacher

`GET /teachers/:id`

**Permission:** ADMIN

## 5.5 Update teacher

`PATCH /teachers/:id`

**Permission:** ADMIN

## 5.6 Deactivate teacher

`PATCH /teachers/:id/deactivate`

**Permission:** ADMIN

## 5.7 Reset teacher password

`POST /teachers/:id/reset-password`

**Permission:** ADMIN

Request:

```json
{
  "newPassword": "newTemporaryPassword123"
}
```

---

# 6. Groups

Base endpoint: `/groups`

## 6.1 Group object

```json
{
  "id": 1,
  "name": "Group A",
  "minAge": 8,
  "maxAge": 12,
  "maxCapacity": 30,
  "currentCapacity": 18,
  "isActive": true,
  "teachers": [
    {
      "id": 1,
      "firstName": "Mohamed",
      "lastName": "Kaci"
    }
  ]
}
```

## 6.2 Create group

`POST /groups`

**Permission:** ADMIN

Request:

```json
{
  "name": "Group A",
  "minAge": 8,
  "maxAge": 12,
  "maxCapacity": 30
}
```

## 6.3 List groups

`GET /groups`

**Permission:** ADMIN / TEACHER

Teachers only receive their assigned groups.
Each group in the paginated response includes a `teachers` array with the teachers currently assigned to it.
`currentCapacity` is the count of active enrollments and is included in list and single-group responses.

## 6.4 Get group

`GET /groups/:id`

**Permission:** ADMIN / Assigned Teacher

## 6.5 Update group

`PATCH /groups/:id`

**Permission:** ADMIN

## 6.6 Deactivate group

`PATCH /groups/:id/deactivate`

**Permission:** ADMIN

## 6.7 Assign teacher

`POST /groups/:id/teachers`

**Permission:** ADMIN

Request:

```json
{
  "teacherId": 5
}
```

## 6.8 Remove teacher

`DELETE /groups/:id/teachers/:teacherId`

**Permission:** ADMIN

## 6.9 Get group students

`GET /groups/:id/students`

**Permission:** ADMIN / Assigned Teacher

Returns a paginated list of currently enrolled students.

---

# 7. Student Enrollments

Base endpoint: `/enrollments`

An enrollment represents a student's membership in a group during a specific period.

## 7.1 Enrollment object

```json
{
  "id": 1,
  "studentId": 12,
  "groupId": 3,
  "startDate": "2026-09-01",
  "endDate": null,
  "status": "ACTIVE"
}
```

## 7.2 Enroll student

`POST /enrollments`

**Permission:** ADMIN

Request:

```json
{
  "studentId": 12,
  "groupId": 3,
  "startDate": "2026-09-01"
}
```

Possible errors:

- `409 GROUP_CAPACITY_REACHED`
- `409 STUDENT_ALREADY_ENROLLED`
- `404 STUDENT_NOT_FOUND`
- `404 GROUP_NOT_FOUND`

## 7.3 Get student enrollment history

`GET /students/:id/enrollments`

**Permission:** ADMIN / Assigned Teacher

## 7.4 End enrollment

`PATCH /enrollments/:id/end`

**Permission:** ADMIN

Request:

```json
{
  "endDate": "2026-11-30"
}
```

Ending an enrollment must preserve historical records.

---
# 8. Memorization

Base endpoint: `/memorization`

## 8.1 Memorization record object

```json
{
  "id": 1,
  "studentId": 12,
  "teacherId": 5,
  "groupId": 3,
  "type": "NEW",
  "startSurahNumber": 2,
  "startVerse": 1,
  "endSurahNumber": 2,
  "endVerse": 10,
  "evaluation": 4,
  "notes": "Good memorization",
  "sessionDate": "2026-11-06",
  "createdAt": "2026-11-06T10:30:00.000Z"
}
```

`teacherId` may be `null` for admin-created records without teacher attribution.

## 8.2 Create memorization record

`POST /memorization`

**Permission:** ADMIN / Assigned Teacher

Request:

```json
{
  "studentId": 12,
  "groupId": 3,
  "type": "NEW",
  "startSurahNumber": 2,
  "startVerse": 1,
  "endSurahNumber": 2,
  "endVerse": 10,
  "evaluation": 4,
  "notes": "Good memorization",
  "sessionDate": "2026-11-06",
  "teacherId": 5
}
```

- `teacherId` is optional and only used by admins. For teachers it is derived from the session and any supplied value is ignored.
- The student must be actively enrolled in `groupId`.
- `type` is `NEW` or `REVISION`.
- `evaluation` is optional, integer 1–5.
- `sessionDate` is `YYYY-MM-DD` and must not be in the future.
- `startSurahNumber <= endSurahNumber`.
- When the surahs are the same, `startVerse <= endVerse`.
- Verse numbers must exist in the referenced surahs.

Response: 201 with the created record.

## 8.3 List memorization records

`GET /memorization`

**Permission:** ADMIN / TEACHER

Query parameters:

- `studentId`
- `groupId`
- `type`
- `from`
- `to`
- `page`
- `limit`

Teachers only receive records belonging to groups they are currently assigned to.

List response shape (consistent with the implemented list endpoints):

```json
{
  "success": true,
  "data": {
    "items": [],
    "page": 1,
    "limit": 20,
    "total": 0,
    "totalPages": 0
  }
}
```

## 8.4 Get memorization record

`GET /memorization/:id`

**Permission:** ADMIN / Authorized Teacher

## 8.5 Update memorization record

`PATCH /memorization/:id`

**Permission:** ADMIN / Authorized Teacher

Request: any subset of:

```json
{
  "type": "REVISION",
  "startSurahNumber": 2,
  "startVerse": 255,
  "endSurahNumber": 3,
  "endVerse": 5,
  "evaluation": 5,
  "notes": null,
  "sessionDate": "2026-11-07"
}
```

`studentId`, `groupId`, and `teacherId` are immutable through this endpoint.

## 8.6 Student memorization history

`GET /students/:id/memorization`

**Permission:** ADMIN / Assigned Teacher

Supports `type`, `from`, `to`, `page`, `limit`.

## 8.7 Group memorization history

`GET /groups/:id/memorization`

**Permission:** ADMIN / Assigned Teacher

Supports `studentId`, `type`, `from`, `to`, `page`, `limit`.

## 8.8 Memorization progress

`GET /students/:id/memorization/progress`  
`GET /groups/:id/memorization/progress`

**Permission:** ADMIN / Assigned Teacher

Query parameters: `from`, `to` (optional).

Student response:

```json
{
  "success": true,
  "data": {
    "studentId": 12,
    "from": "2026-01-01",
    "to": "2026-11-30",
    "newSessions": 10,
    "revisionSessions": 5,
    "totalSessions": 15,
    "totalRecordedVerses": 120,
    "averageEvaluation": 4.2
  }
}
```

Group response adds `"groupId"` and `"studentCount"`.

`totalRecordedVerses` is recorded activity, not unique memorized verses. Unique/overlap-aware progress is not part of Phase 7.

# 9. Attendance & Sessions
## 9.1 Create session

`POST /sessions`

**Permission:** ADMIN / Assigned Teacher

Request (teacher):

{
  "groupId": 3,
  "sessionDate": "2026-11-06",
  "startTime": "09:00",
  "endTime": "10:30"
}

Request (admin with optional teacher attribution):

{
  "groupId": 3,
  "teacherId": 5,
  "sessionDate": "2026-11-06",
  "startTime": "09:00",
  "endTime": "10:30"
}

Rules:

- `sessionDate` is `YYYY-MM-DD` and must not be in the future.
- `startTime` and `endTime` are optional, but must be supplied together.
- Time format is `HH:MM` in 24-hour format.
- When supplied, `startTime` must be before `endTime`.
- For teachers, `teacherId` is derived from the session and any supplied value is ignored.
- For admins, `teacherId` is optional. When supplied, the teacher must be assigned to the group.
- Multiple sessions may exist for the same group and date.

Response: 201 with the session object.

## 9.2 List group sessions

`GET /groups/:id/sessions`

**Permission:** ADMIN / Assigned Teacher

Query parameters: `from`, `to`, `page`, `limit`.

Response uses the standard paginated list shape.

## 9.2a Group attendance day bundle

`GET /groups/:id/attendance/day?date=YYYY-MM-DD`

**Permission:** ADMIN / Assigned Teacher

Returns one group-day object containing all students with an enrollment covering that date, all sessions for that date, and their attendance records. The response is `{ groupId, date, students, sessions }`; each session has a `records` array. Historical enrollment dates are included, and teacher group access is enforced. This avoids separate roster, sessions, and per-session attendance requests.

## 9.3 Session object

{
  "id": 10,
  "groupId": 3,
  "teacherId": 5,
  "sessionDate": "2026-11-06",
  "startTime": "09:00",
  "endTime": "10:30"
}

`teacherId` may be `null` for admin-created sessions.

## 9.4 Record attendance

`POST /sessions/:id/attendance`

**Permission:** ADMIN / Assigned Teacher

Request:

{
  "records": [
    { "studentId": 12, "status": "PRESENT" },
    { "studentId": 13, "status": "ABSENT" },
    { "studentId": 14, "status": "LATE", "notes": "Arrived late" }
  ]
}

Rules:

- `records` must contain between 1 and 500 entries.
- Duplicate `studentId` values in one request are rejected with 400.
- Every student must have an enrollment in the session's group covering the session date.
- If any student already has attendance for the session, the entire request is rejected with 409 `ATTENDANCE_ALREADY_RECORDED`; no records are created.
- Possible errors:
  - `404 STUDENT_NOT_FOUND`
  - `409 STUDENT_NOT_IN_GROUP`
  - `409 ATTENDANCE_ALREADY_RECORDED`

Response: 201.

{
  "success": true,
  "data": {
    "items": [
      {
        "id": 1,
        "studentId": 12,
        "studentName": "Ahmed Benali",
        "status": "PRESENT",
        "notes": null
      }
    ]
  },
  "message": "Attendance recorded successfully"
}

## 9.5 Get session attendance

`GET /sessions/:id/attendance`

**Permission:** ADMIN / Assigned Teacher

Response:

{
  "success": true,
  "data": {
    "items": [
      {
        "id": 1,
        "studentId": 12,
        "studentName": "Ahmed Benali",
        "status": "PRESENT",
        "notes": null
      }
    ]
  }
}

## 9.6 Update attendance

`PATCH /attendance/:id`

**Permission:** ADMIN / Assigned Teacher

Request (at least one field):

{
  "status": "EXCUSED",
  "notes": "Medical reason"
}

## 9.7 Student attendance history

`GET /students/:id/attendance`

**Permission:** ADMIN / Assigned Teacher

Query parameters: `groupId`, `from`, `to`, `page`, `limit`.

Response uses the standard paginated list shape. Each item:

{
  "id": 1,
  "sessionId": 10,
  "groupId": 3,
  "groupName": "Group A",
  "sessionDate": "2026-11-06",
  "startTime": "09:00",
  "endTime": "10:30",
  "status": "PRESENT",
  "notes": null
}

Teachers only receive attendance belonging to groups they are assigned to.

## 9.8 Group attendance statistics

`GET /groups/:id/attendance/stats`

**Permission:** ADMIN / Assigned Teacher

Query parameters: `from`, `to` (optional).

Response:

{
  "success": true,
  "data": {
    "groupId": 3,
    "from": null,
    "to": null,
    "totalSessions": 20,
    "totalRecords": 300,
    "present": 250,
    "absent": 30,
    "late": 15,
    "excused": 5,
    "attended": 265,
    "eligible": 295,
    "attendanceRate": 89.83
  }
}

Rules:

- `PRESENT` and `LATE` count as attended.
- `ABSENT` counts as missed.
- `EXCUSED` is excluded from the denominator.
- `attendanceRate = attended / eligible × 100`, rounded to two decimals.
- `totalSessions` is the number of distinct sessions with at least one attendance record.
- `totalRecords` is the number of attendance records.

## 9.8a Bulk attendance statistics

`GET /attendance/stats?from=YYYY-MM-DD&to=YYYY-MM-DD&groupIds=1,2`

**Permission:** ADMIN / TEACHER

Returns `{ from, to, items }` with one statistics item per group and date containing attendance counts, totals, and `attendanceRate`. `groupIds` is optional: admins default to active groups and teachers to their assigned groups. Explicit IDs outside a teacher's assigned groups are rejected. This endpoint supports dashboard and weekly chart aggregation with one request.
---

# 10. Payments

Base endpoint: `/payments`

All payment operations are administrator-only.

## 10.1 Payment object

```json
{
  "id": 1,
  "studentId": 12,
  "amountMinor": 150000,
  "currency": "DZD",
  "paymentDate": "2026-11-01",
  "periodStart": "2026-11-01",
  "periodEnd": "2026-11-30",
  "notes": null,
  "student": { "id": 12, "firstName": "Ahmed", "lastName": "Benali" },
  "recordedBy": 1,
  "createdAt": "2026-11-01T10:00:00.000Z"
}
```

## 10.2 Create payment

`POST /payments`

**Permission:** ADMIN

Request:

```json
{
  "studentId": 12,
  "amountMinor": 150000,
  "currency": "DZD",
  "paymentDate": "2026-11-01",
  "periodStart": "2026-11-01",
  "periodEnd": "2026-11-30",
  "notes": null
}
```

## 10.3 List payments

`GET /payments`

**Permission:** ADMIN

Query parameters:

- `studentId`
- `from`
- `to`
- `page`
- `limit`

## 10.4 Get payment

`GET /payments/:id`

**Permission:** ADMIN

## 10.5 Get student payment history

`GET /students/:id/payments`

**Permission:** ADMIN

Payment history should not be physically deleted through the normal API.

Corrections must be handled through an auditable process.

---

# 11. Reports & Statistics

Base endpoint: `/reports`

## 11.1 Dashboard

`GET /reports/dashboard`

**Permission:** ADMIN / TEACHER

Administrator response:

```json
{
  "success": true,
  "data": {
    "totalStudents": 150,
    "totalTeachers": 8,
    "totalGroups": 10,
    "monthlyIncomeMinor": 2500000,
    "attendanceRate": 92.5,
    "memorizationSessionsThisMonth": 320
  }
}
```

Teacher responses contain only statistics for their assigned groups. Financial metrics must be omitted.

Dashboard metrics are calculated for the current calendar month. Teacher responses omit `totalTeachers` and `monthlyIncomeMinor`, and all returned metrics are scoped to the teacher's assigned groups.

## 11.2 Memorization report

`GET /reports/memorization`

**Permission:** ADMIN / TEACHER

Query parameters:

- `studentId`
- `groupId`
- `month`
- `year`

Response:

```json
{
  "success": true,
  "data": {
    "totalNewSessions": 40,
    "totalRevisionSessions": 25,
    "totalRecordedVerses": 320,
    "period": {
      "month": 11,
      "year": 2026
    }
  }
}
```

`totalRecordedVerses` represents recorded activity, not necessarily unique memorized verses.

When `month` and/or `year` are omitted, the backend uses the current month/year. Teacher results are restricted to the teacher's assigned groups.

## 11.3 Attendance report

`GET /reports/attendance`

**Permission:** ADMIN / TEACHER

Query parameters:

- `groupId`
- `studentId`
- `month`
- `year`

Response:

```json
{
  "success": true,
  "data": {
    "totalSessions": 20,
    "present": 17,
    "absent": 2,
    "late": 1,
    "excused": 0,
    "attendanceRate": 90
  }
}
```

The attendance rate excludes excused sessions from the denominator.

When `month` and/or `year` are omitted, the backend uses the current month/year. Teacher results are restricted to the teacher's assigned groups.

## 11.4 Income report

`GET /reports/income`

**Permission:** ADMIN

Query parameters:

- `year`
- `month`

Response:

```json
{
  "success": true,
  "data": {
    "year": 2026,
    "totalIncomeMinor": 25000000,
    "currency": "DZD",
    "monthlyBreakdown": [
      {
        "month": 1,
        "amountMinor": 2000000
      },
      {
        "month": 2,
        "amountMinor": 2200000
      }
    ]
  }
}
```

`year` defaults to the current year. When `month` is omitted, the report covers the whole year; when supplied, it covers that month. `monthlyBreakdown` contains only months that have payments. Income is grouped by `paymentDate`, not by the covered period.

## 11.5 Export reports

Report exports can be exposed through:

```text
GET /reports/memorization/export?format=pdf
GET /reports/attendance/export?format=csv
GET /reports/income/export?format=pdf
```

All three report exports accept `format=pdf` or `format=csv`; `format` defaults to `pdf`. The export query parameters match the corresponding report endpoint.

**Permission:** Same as the corresponding report.

These endpoints return files rather than JSON. The backend must set the correct `Content-Type` and `Content-Disposition` headers.

Export titles, labels, table headings, and download filenames are Arabic. PDF files embed an Arabic- and Latin-capable font, preserve right-to-left Arabic reading order, and support mixed Arabic/English text; CSV files are UTF-8 encoded with a byte-order mark for spreadsheet compatibility.

Each export starts with the report totals and filter information, followed by tables:

- Memorization: per-student totals and a session-detail table.
- Attendance: per-student attendance totals and rates.
- Income: monthly breakdown and per-student payment totals.

The same filters and teacher scoping rules apply to exports as to the corresponding JSON report, so exported totals always match the report response.

---

# 12. Backups

Base endpoint: `/backups`

**Permission:** ADMIN

| Method | Endpoint | Description |
|---|---|---|
| POST | /backups | Create backup |
| GET | /backups | List backups |
| POST | /backups/restore | Restore backup |

Restoration requires confirmation and should put the server into maintenance mode.

Backup file paths must never be directly exposed to teacher clients.

---

# 13. Important Frontend Integration Rules

1. Never assume an operation succeeded until the API confirms it.
2. Handle all HTTP error responses.
3. Display validation errors returned by the backend.
4. Use loading states for asynchronous operations.
5. Use pagination for large datasets.
6. Do not calculate financial totals using incomplete frontend datasets.
7. Do not rely on hidden UI elements for security.
8. Do not assume the current group or student is authorized until the backend confirms access.
9. Preserve IDs when navigating between related records.
10. Handle expired sessions by returning the user to the login screen.

---

# 14. Backend Integration Checklist

When the backend becomes available, verify the following:

- [ ] API base URL can be configured.
- [ ] Login returns a usable session token.
- [ ] Token is included in protected requests.
- [ ] Logout revokes the session.
- [ ] All services use the centralized API client.
- [ ] Mock services can be disabled.
- [ ] Student CRUD works.
- [ ] Teacher CRUD works.
- [ ] Group CRUD works.
- [ ] Enrollment works.
- [ ] Memorization tracking works.
- [ ] Attendance works.
- [ ] Payments work.
- [ ] Reports return correct statistics.
- [ ] Teacher permissions are enforced.
- [ ] Pagination works.
- [ ] Error handling works.
- [ ] LAN connectivity works.

---

# 15. Contract Change Policy

This document is the shared reference for frontend/backend communication.

Whenever an endpoint or data structure changes:

1. Discuss the change between the teams.
2. Update this document.
3. Update the backend implementation.
4. Update the frontend service implementation.
5. Test the affected feature on both sides.

Do not silently rename fields or change response structures.

**The frontend and backend must implement the same API contract.**

---

**End of API Contract — Version 1.0**
