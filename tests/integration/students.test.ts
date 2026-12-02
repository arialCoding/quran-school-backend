import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { auditLogs } from "../../src/db/schema";
import { createHarness, type Harness } from "../helpers/harness";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

const VALID = { firstName: "Yacine", lastName: "Amrani", dateOfBirth: "2014-05-20" };
const ids = (res: { body: { data: { items: { id: number }[] } } }) =>
  res.body.data.items.map((s) => s.id);

describe("create student", () => {
  it("creates a student with no group yet", async () => {
    const res = await h.api("post", "/api/v1/students").send({
      ...VALID,
      guardianPhone: "0661 22 33 44",
      schoolLevel: "Grade 4",
      initialMemorization: "Juz Amma",
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      firstName: "Yacine",
      lastName: "Amrani",
      guardianPhone: "0661 22 33 44",
      isArchived: false,
      currentGroup: null,
    });
  });

  it("rejects invalid input with 400", async () => {
    const bad = [
      { firstName: "" },
      { dateOfBirth: "2999-01-01" },
      { dateOfBirth: "not-a-date" },
      { guardianPhone: "abc" },
      { isArchived: true }, // unknown field
    ];
    for (const overrides of bad) {
      const res = await h.api("post", "/api/v1/students").send({ ...VALID, ...overrides });
      expect(res.status, JSON.stringify(overrides)).toBe(400);
    }
    const missing = await h.api("post", "/api/v1/students").send({ firstName: "A", lastName: "B" });
    expect(missing.status).toBe(400);
  });

  it("is admin-only; anonymous users get 401", async () => {
    const teacher = await h.makeTeacher();
    expect((await h.api("post", "/api/v1/students", teacher.token).send(VALID)).status).toBe(403);
    expect((await request(h.ctx.app).get("/api/v1/students")).status).toBe(401);
  });
});

describe("list, search and details", () => {
  it("paginates, searches by full name and hides archived by default", async () => {
    const a = await h.makeStudent({ firstName: "Ahmed", lastName: "Benali" });
    await h.makeStudent({ firstName: "Omar", lastName: "Zerrouki" });
    const c = await h.makeStudent({ firstName: "Sara", lastName: "Amrani" });

    const page1 = await h.api("get", "/api/v1/students?page=1&limit=2");
    expect(page1.body.data).toMatchObject({ total: 3, totalPages: 2 });
    expect(page1.body.data.items).toHaveLength(2);

    for (const q of ["ahmed", "benali", "Ahmed Benali", "benali ahmed"]) {
      const res = await h.api("get", `/api/v1/students?search=${encodeURIComponent(q)}`);
      expect(ids(res), q).toEqual([a.id]);
    }

    await h.api("patch", `/api/v1/students/${c.id}/archive`);
    expect((await h.api("get", "/api/v1/students")).body.data.total).toBe(2);
    expect(ids(await h.api("get", "/api/v1/students?isArchived=true"))).toEqual([c.id]);
  });

  it("returns details, 404 for unknown ids and 400 for malformed ids", async () => {
    const s = await h.makeStudent();
    expect((await h.api("get", `/api/v1/students/${s.id}`)).status).toBe(200);
    const missing = await h.api("get", "/api/v1/students/999");
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("STUDENT_NOT_FOUND");
    expect((await h.api("get", "/api/v1/students/abc")).status).toBe(400);
  });
});

describe("student options and overview", () => {
  it("returns student selector options without pagination and honors filters", async () => {
    const group = await h.makeGroup();
    const assigned = await h.makeStudent({ firstName: "Ahmed", lastName: "Benali" });
    const other = await h.makeStudent({ firstName: "Omar", lastName: "Test" });
    await h.enroll(assigned.id, group.id, { startDate: "2020-01-01" });

    const all = await h.api("get", "/api/v1/students/options");
    expect(all.body.data.items).toHaveLength(2);
    expect(all.body.data.pagination).toBeUndefined();

    const filtered = await h.api("get", `/api/v1/students/options?search=Ahmed&groupId=${group.id}`);
    expect(filtered.body.data.items).toEqual([{ id: assigned.id, firstName: "Ahmed", lastName: "Benali" }]);

    const teacher = await h.makeTeacher();
    await h.assignTeacher(group.id, teacher.id);
    const teacherOptions = await h.api("get", "/api/v1/students/options", teacher.token);
    expect(teacherOptions.body.data.items.map((student: { id: number }) => student.id)).toEqual([assigned.id]);
    expect(other.id).not.toBe(assigned.id);
  });

  it("returns paginated students with memorization progress and daily attendance in one overview", async () => {
    const group = await h.makeGroup();
    const student = await h.makeStudent({ firstName: "Yacine", lastName: "Amrani" });
    await h.enroll(student.id, group.id, { startDate: "2020-01-01" });

    await h.api("post", "/api/v1/memorization").send({
      studentId: student.id,
      groupId: group.id,
      type: "NEW",
      startSurahNumber: 1,
      startVerse: 1,
      endSurahNumber: 1,
      endVerse: 3,
      evaluation: 4,
      sessionDate: "2020-02-01",
    });
    const session = await h.api("post", "/api/v1/sessions").send({
      groupId: group.id,
      sessionDate: "2020-02-01",
      startTime: "09:00",
      endTime: "10:00",
    });
    await h.api("post", `/api/v1/sessions/${session.body.data.id}/attendance`).send({
      records: [{ studentId: student.id, status: "PRESENT" }],
    });

    const overview = await h.api("get", "/api/v1/students/overview?date=2020-02-01&page=1&limit=1");
    expect(overview.status).toBe(200);
    expect(overview.body.data).toMatchObject({ page: 1, total: 1, totalPages: 1 });
    expect(overview.body.data.items[0]).toMatchObject({
      id: student.id,
      currentGroup: { id: group.id },
      memorizationProgress: {
        newSessions: 1,
        revisionSessions: 0,
        totalSessions: 1,
        totalRecordedVerses: 3,
        averageEvaluation: 4,
      },
      todayAttendance: [{ sessionId: session.body.data.id, status: "PRESENT" }],
    });
  });
});

describe("update student", () => {
  it("updates given fields and allows clearing optional ones", async () => {
    const s = await h.makeStudent({ guardianPhone: "0661 22 33 44" });
    const res = await h.api("patch", `/api/v1/students/${s.id}`).send({
      guardianPhone: null,
      schoolLevel: "Grade 5",
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ guardianPhone: null, schoolLevel: "Grade 5" });
  });

  it("rejects empty updates and unknown fields", async () => {
    const s = await h.makeStudent();
    expect((await h.api("patch", `/api/v1/students/${s.id}`).send({})).status).toBe(400);
    expect((await h.api("patch", `/api/v1/students/${s.id}`).send({ isArchived: true })).status).toBe(400);
  });
});

describe("teacher isolation", () => {
  it("teachers only reach students actively enrolled in their groups", async () => {
    const ta = await h.makeTeacher();
    const tb = await h.makeTeacher();
    const g1 = await h.makeGroup();
    const g2 = await h.makeGroup();
    await h.assignTeacher(g1.id, ta.id);
    await h.assignTeacher(g2.id, tb.id);
    const s1 = await h.makeStudent();
    const s2 = await h.makeStudent();
    const s3 = await h.makeStudent(); // not enrolled anywhere
    await h.enroll(s1.id, g1.id);
    await h.enroll(s2.id, g2.id);

    const list = await h.api("get", "/api/v1/students", ta.token);
    expect(ids(list)).toEqual([s1.id]);
    expect(list.body.data.total).toBe(1);

    expect((await h.api("get", `/api/v1/students/${s1.id}`, ta.token)).status).toBe(200);
    for (const other of [s2, s3]) {
      const res = await h.api("get", `/api/v1/students/${other.id}`, ta.token);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("STUDENT_NOT_FOUND");
    }

    expect((await h.api("patch", `/api/v1/students/${s1.id}`, ta.token).send({ schoolLevel: "X" })).status).toBe(200);
    expect((await h.api("patch", `/api/v1/students/${s2.id}`, ta.token).send({ schoolLevel: "X" })).status).toBe(404);
    expect((await h.api("patch", `/api/v1/students/${s1.id}/archive`, ta.token)).status).toBe(403);

    expect((await h.api("get", "/api/v1/students")).body.data.total).toBe(3);
  });

  it("a teacher loses access when the student is moved to another group", async () => {
    const ta = await h.makeTeacher();
    const g1 = await h.makeGroup();
    const g2 = await h.makeGroup();
    await h.assignTeacher(g1.id, ta.id);
    const s = await h.makeStudent();
    await h.enroll(s.id, g1.id);
    expect((await h.api("get", `/api/v1/students/${s.id}`, ta.token)).status).toBe(200);

    await h.api("post", `/api/v1/students/${s.id}/transfer`).send({ groupId: g2.id });
    expect((await h.api("get", `/api/v1/students/${s.id}`, ta.token)).status).toBe(404);
  });
});

describe("archive student", () => {
  it("ends the active enrollment, keeps history and blocks re-enrollment", async () => {
    const g = await h.makeGroup({ maxCapacity: 1 });
    const s = await h.makeStudent();
    await h.enroll(s.id, g.id);

    const res = await h.api("patch", `/api/v1/students/${s.id}/archive`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ isArchived: true, currentGroup: null });

    const history = await h.api("get", `/api/v1/students/${s.id}/enrollments`);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0].status).toBe("COMPLETED");
    expect(history.body.data[0].endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const again = await h.enroll(s.id, g.id);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("STUDENT_ARCHIVED");

    const twice = await h.api("patch", `/api/v1/students/${s.id}/archive`);
    expect(twice.status).toBe(409);
    expect(twice.body.error.code).toBe("ALREADY_ARCHIVED");

    // the seat is free again
    const other = await h.makeStudent();
    expect((await h.enroll(other.id, g.id)).status).toBe(201);
  });
});

describe("audit logging", () => {
  it("records student operations without personal data", async () => {
    const s = await h.makeStudent({ firstName: "Yacine", guardianPhone: "0661 22 33 44" });
    await h.api("patch", `/api/v1/students/${s.id}`).send({ schoolLevel: "Grade 6" });
    await h.api("patch", `/api/v1/students/${s.id}/archive`);

    const rows = h.ctx.db.select().from(auditLogs).all().filter((r) => r.entityType === "student");
    expect(rows.map((r) => r.action)).toEqual([
      "STUDENT_CREATED",
      "STUDENT_UPDATED",
      "STUDENT_ARCHIVED",
    ]);
    const dump = JSON.stringify(rows);
    expect(dump).not.toContain("Yacine");
    expect(dump).not.toContain("0661");
    expect(dump).not.toContain("Grade 6");
  });
});
