# Quran School Management System
# Frontend Architecture & Backend Integration Guidelines

**Project:** Quran School Management Desktop Application  
**Institution:** ENSIA — Software Engineering Module  
**Academic Year:** 2026/2027  
**Frontend Stack:** React + JavaScript  
**Backend Stack:** Express.js + SQLite  
**Architecture:** Host–Client, LAN-based

---

## 1. Purpose

The frontend and backend are being developed in separate repositories.

The frontend team will initially work with mock data while the backend team independently develops the API.

The objective is to structure the frontend so that integrating the real backend later requires minimal changes.

**Core principle: UI components must never depend directly on mock data or API implementation details.**

All data access must go through a centralized service layer.

---

## 2. Recommended Frontend Architecture

Use a simple feature-based structure with a separate API/service layer.

```text
src/
│
├── components/
│   ├── common/
│   ├── layout/
│   └── ui/
│
├── pages/
│   ├── Dashboard/
│   ├── Students/
│   ├── Teachers/
│   ├── Groups/
│   ├── Attendance/
│   ├── Memorization/
│   ├── Payments/
│   └── Reports/
│
├── services/
│   ├── api/
│   │   ├── client.js
│   │   └── config.js
│   │
│   ├── studentService.js
│   ├── teacherService.js
│   ├── groupService.js
│   ├── attendanceService.js
│   ├── memorizationService.js
│   ├── paymentService.js
│   ├── reportService.js
│   └── authService.js
│
├── mocks/
│   ├── students.js
│   ├── teachers.js
│   ├── groups.js
│   ├── attendance.js
│   └── ...
│
├── hooks/
│   ├── useStudents.js
│   ├── useGroups.js
│   └── ...
│
├── context/
│   └── AuthContext.jsx
│
├── utils/
│   ├── formatters.js
│   └── constants.js
│
├── App.jsx
└── main.jsx
```

This is a suggested structure, not a requirement to create every file immediately.

---

## 3. Data Flow

Every feature should follow this flow:

```text
       React Page / Component
                 |
                 v
            Custom Hook
                 |
                 v
              Service
                 |
          +------+------+
          |             |
          v             v
      Mock Data     Real API
          |             |
          +------+------+
                 |
                 v
           Return Data
                 |
                 v
          React Component
```

The UI should not know whether its data comes from a mock file or the backend.

---

## 4. Service Layer (Most Important Rule)

Each feature must have its own service.

For example, `studentService.js`:

```javascript
import { mockStudents } from "../mocks/students";

export const studentService = {
  async getAll() {
    return mockStudents;
  },

  async getById(id) {
    return mockStudents.find(
      (student) => student.id === Number(id)
    );
  },

  async create(studentData) {
    // Temporary mock implementation
    const newStudent = {
      id: Date.now(),
      ...studentData,
    };

    mockStudents.push(newStudent);

    return newStudent;
  },

  async update(id, studentData) {
    // Temporary mock implementation
    return { id, ...studentData };
  },

  async archive(id) {
    return { success: true, id };
  },
};
```

Later, the implementation can be replaced with:

```javascript
import { api } from "./api/client";

export const studentService = {
  async getAll(params = {}) {
    const response = await api.get("/students", {
      params,
    });

    return response.data.data;
  },

  async getById(id) {
    const response = await api.get(`/students/${id}`);

    return response.data.data;
  },

  async create(studentData) {
    const response = await api.post(
      "/students",
      studentData
    );

    return response.data.data;
  },

  async update(id, studentData) {
    const response = await api.patch(
      `/students/${id}`,
      studentData
    );

    return response.data.data;
  },

  async archive(id) {
    return api.patch(`/students/${id}/archive`);
  },
};
```

**The component does not change. Only the service implementation changes.**

---

## 5. API Client

Create one centralized HTTP client.

For example, using Axios:

```bash
npm install axios
```

`services/api/client.js`:

```javascript
import axios from "axios";

export const api = axios.create({
  baseURL: "http://localhost:3000/api/v1",
  timeout: 10000,
  headers: {
    "Content-Type": "application/json",
  },
});
```

This client will eventually handle:

- Base URL configuration.
- Authentication tokens.
- Request headers.
- Error handling.
- Session expiration.
- Common HTTP configuration.

Do not create separate Axios instances for every feature.

The host address should eventually be configurable because teacher computers connect to the host over the local network.

---

## 6. Mock Data Guidelines

Mock data must resemble the actual backend data structure.

For example, `mocks/students.js`:

```javascript
export const mockStudents = [
  {
    id: 1,
    firstName: "Ahmed",
    lastName: "Benali",
    dateOfBirth: "2012-05-15",
    guardianPhone: "0550123456",
    schoolLevel: "Middle School",
    initialMemorization: "Surah Al-Baqarah",
    isArchived: false,
  },
  {
    id: 2,
    firstName: "Youssef",
    lastName: "Kaci",
    dateOfBirth: "2010-08-20",
    guardianPhone: "0660123456",
    schoolLevel: "Primary School",
    initialMemorization: "Juz Amma",
    isArchived: false,
  },
];
```

Rules:

1. Use realistic data.
2. Keep property names consistent across the application.
3. Use the same IDs and relationships across related mock datasets.
4. Use ISO date strings (`YYYY-MM-DD`).
5. Do not use different data structures for the same entity in different components.
6. Mock all required operations, not just data retrieval.
7. Simulate loading and error states where useful.

Avoid putting mock arrays directly inside React components.

---

## 7. Custom Hooks

Components should consume data through custom hooks.

Example: `hooks/useStudents.js`

```javascript
import { useEffect, useState } from "react";
import { studentService } from "../services/studentService";

export function useStudents() {
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function fetchStudents() {
      try {
        setLoading(true);

        const data = await studentService.getAll();

        setStudents(data);
      } catch (err) {
        setError(err);
      } finally {
        setLoading(false);
      }
    }

    fetchStudents();
  }, []);

  return {
    students,
    loading,
    error,
  };
}
```

A React page then uses:

```jsx
function StudentsPage() {
  const { students, loading, error } = useStudents();

  if (loading) return <p>Loading...</p>;

  if (error) return <p>Something went wrong.</p>;

  return (
    <div>
      {students.map((student) => (
        <div key={student.id}>
          {student.firstName} {student.lastName}
        </div>
      ))}
    </div>
  );
}
```

The hook remains unchanged when switching from mock data to the real backend.

---

## 8. API Contract Consistency

Frontend and backend developers must agree on data structures before implementing each feature.

The following conventions should be respected.

| Item | Convention |
|---|---|
| Student IDs | Number |
| Teacher IDs | Number |
| Group IDs | Number |
| Dates | ISO strings |
| Booleans | true / false |
| Roles | ADMIN / TEACHER |
| Memorization types | NEW / REVISION |
| Attendance | PRESENT / ABSENT / LATE / EXCUSED |
| Enrollment status | ACTIVE / COMPLETED |

Example student object:

```json
{
  "id": 1,
  "firstName": "Ahmed",
  "lastName": "Benali",
  "dateOfBirth": "2012-05-15",
  "guardianPhone": "0550123456",
  "schoolLevel": "Middle School",
  "initialMemorization": "Juz Amma",
  "isArchived": false
}
```

**Important:** The frontend should follow the agreed API contract rather than inventing different property names for convenience.

When the backend API differs from the frontend's preferred structure, transformations should happen inside the service layer, not inside UI components.

---

## 9. Authentication

For the initial frontend development, create a mock authentication service.

It should simulate:

- Administrator login.
- Teacher login.
- Current authenticated user.
- Logout.
- Role-based navigation.

The application should support two roles:

**ADMIN**
- Access to all school management features.

**TEACHER**
- Access only to assigned groups and their students.
- Memorization and attendance management.
- No payment management.

Important: Hiding navigation items is only a UI convenience. Actual permissions must be enforced by the backend.

When integrating the backend, replace the mock authentication service with real login/session requests.

---

## 10. Switching from Mock Data to the Backend

To make integration straightforward, use one environment/configuration switch.

For example:

`services/config.js`

```javascript
export const USE_MOCK_DATA = true;
```

The service layer can use this flag to select mock or real implementations.

Alternatively, keep separate implementations:

```text
services/
├── mock/
│   ├── studentService.js
│   └── groupService.js
│
├── api/
│   ├── client.js
│   ├── studentService.js
│   └── groupService.js
│
└── index.js
```

This is preferable when the two implementations become substantial.

The UI always imports services from one stable entry point.

When the backend is ready, change the service selection rather than modifying components.

---

## 11. Development Rules

Every frontend developer must follow these rules:

1. Never import mock data directly into pages or components.
2. Never write API requests directly inside UI components.
3. Use services for all data operations.
4. Use custom hooks to manage reusable data-fetching logic.
5. Keep mock data consistent with the agreed API contract.
6. Handle loading, empty, success, and error states.
7. Keep authentication state centralized.
8. Never rely on frontend role checks for actual security.
9. Use reusable components for common UI elements.
10. Do not introduce unnecessary dependencies or abstractions.

---

## 12. Definition of Done

A frontend feature is ready for backend integration when:

- Its UI is implemented.
- It uses a dedicated service.
- It does not directly access mock datasets.
- Mock data follows the agreed data structures.
- CRUD operations are simulated where applicable.
- Loading and error states are handled.
- Role-based UI behavior is implemented.
- The service methods are documented.
- The API endpoints and expected request/response structures are identified.

---

# Final Principle

**Build the frontend as if the backend already exists.**

Mock data is only a temporary data provider.

React components should depend on services, services should implement the agreed API contract, and the API client should centralize communication with the backend.

When backend development is finished and both repositories are integrated, the frontend team should only need to replace mock service implementations with real HTTP requests—not rebuild the application.