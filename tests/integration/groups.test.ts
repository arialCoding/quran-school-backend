import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, groups, users } from "../../src/db/schema";
import { hashPassword } from "../../src/shared/utils/password";
import { createTestApp } from "../helpers/testApp";

const ADMIN = { username: "admin", password: "Admin1234" };

let adminHash: string;
let ctx: ReturnType<typeof createTestApp>;
let adminToken: string;

const loginToken = async (username: string, password: string) =>
  (await request(ctx.app).post("/api/v1/auth/login").send({ username, password })).body.data
    .token as string;

type Method = "get" | "post" | "patch" | "delete";
const api = (method: Method, url: string, token: string = adminToken) =>
  request(ctx.app)[method](url).set("Authorization", `Bearer ${token}`);

const makeTeacher = async (username: string) => {
  const res = await api("post", "/api/v1/teachers").send({
    username,
    password: "Teacher123",
    firstName: username,
    lastName: "Test",
  });
  return { id: res.body.data.id as number, token: await loginToken(username, "Teacher123") };
};

const makeGroup = async (overrides: Record<string, unknown> = {}) =>
  (await api("post", "/api/v1/groups").send({ name: "Group A", minAge: 6, maxAge: 10, ...overrides }))
    .body.data as { id: number; [key: string]: unknown };

const assign = (groupId: number, teacherId: number, token?: string) =>
  api("post", `/api/v1/groups/${groupId}/teachers`, token).send({ teacherId });

beforeAll(async () => {
  adminHash = await hashPassword(ADMIN.password);
});

beforeEach(async () => {
  ctx = createTestApp();
  ctx.db
    .insert(users)
    .values({ username: ADMIN.username, passwordHash: adminHash, role: "ADMIN" })
    .run();
  adminToken = await loginToken(ADMIN.username, ADMIN.password);
});

describe("create group", () => {
  it("creates a group with default capacity 30", async () => {
    const res = await api("post", "/api/v1/groups").send({ name: "Group A", minAge: 6, maxAge: 10 });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      name: "Group A",
      minAge: 6,
      maxAge: 10,
      maxCapacity: 30,
      isActive: true,
      teachers: [],
    });
  });

  it("rejects invalid input with 400", async () => {
    const bad = [
      { minAge: 12, maxAge: 8 },
      { maxCapacity: 0 },
      { maxCapacity: -5 },
      { name: "" },
      { unknownField: 1 },
    ];
    for (const overrides of bad) {
      const res = await api("post", "/api/v1/groups").send({
        name: "G",
        minAge: 6,
        maxAge: 10,
        ...overrides,
      });
      expect(res.status, JSON.stringify(overrides)).toBe(400);
    }
  });

  it("enforces capacity and age rules in the database too", () => {
    expect(() =>
      ctx.db.insert(groups).values({ name: "x", minAge: 5, maxAge: 9, maxCapacity: 0 }).run(),
    ).toThrow();
    expect(() =>
      ctx.db.insert(groups).values({ name: "x", minAge: 9, maxAge: 5 }).run(),
    ).toThrow();
  });
});

describe("group current capacity", () => {
  it("includes active enrollment counts in list and detail responses", async () => {
    const group = await makeGroup({ maxCapacity: 3 });
    const student = await api("post", "/api/v1/students").send({
      firstName: "Capacity",
      lastName: "Student",
      dateOfBirth: "2015-03-01",
    });
    const enrollment = await api("post", "/api/v1/enrollments").send({
      studentId: student.body.data.id,
      groupId: group.id,
      startDate: "2020-01-01",
    });
    expect(enrollment.status).toBe(201);

    const list = await api("get", "/api/v1/groups");
    expect(list.body.data.items.find((item: { id: number }) => item.id === group.id).currentCapacity).toBe(1);
    expect((await api("get", `/api/v1/groups/${group.id}`)).body.data.currentCapacity).toBe(1);

    await api("patch", `/api/v1/enrollments/${enrollment.body.data.id}/end`).send({ endDate: "2020-01-02" });
    expect((await api("get", `/api/v1/groups/${group.id}`)).body.data.currentCapacity).toBe(0);
  });
});

describe("access control", () => {
  it("blocks teachers from admin operations and anonymous users from everything", async () => {
    const teacher = await makeTeacher("ahmed");
    const group = await makeGroup();

    const create = await api("post", "/api/v1/groups", teacher.token).send({
      name: "X",
      minAge: 1,
      maxAge: 2,
    });
    expect(create.status).toBe(403);
    expect((await api("patch", `/api/v1/groups/${group.id}`, teacher.token).send({ name: "Y" })).status).toBe(403);
    expect((await api("patch", `/api/v1/groups/${group.id}/deactivate`, teacher.token)).status).toBe(403);
    expect((await assign(group.id, teacher.id, teacher.token)).status).toBe(403);
    expect((await api("delete", `/api/v1/groups/${group.id}/teachers/${teacher.id}`, teacher.token)).status).toBe(403);
    expect((await request(ctx.app).get("/api/v1/groups")).status).toBe(401);
  });
});

describe("teacher assignment", () => {
  it("updates group and teacher list relationships and their ETags", async () => {
    const teacher = await makeTeacher("assigned");
    const group = await makeGroup();

    const groupsBefore = await api("get", "/api/v1/groups");
    const teachersBefore = await api("get", "/api/v1/teachers");
    expect(groupsBefore.body.data.items[0].teachers).toEqual([]);
    expect(teachersBefore.body.data.items[0].groups).toEqual([]);

    await assign(group.id, teacher.id);

    const groupsAfter = await api("get", "/api/v1/groups").set(
      "If-None-Match",
      groupsBefore.headers.etag,
    );
    const teachersAfter = await api("get", "/api/v1/teachers").set(
      "If-None-Match",
      teachersBefore.headers.etag,
    );
    expect(groupsAfter.status).toBe(200);
    expect(groupsAfter.headers.etag).not.toBe(groupsBefore.headers.etag);
    expect(groupsAfter.body.data.items[0].teachers).toMatchObject([
      { id: teacher.id, firstName: "assigned" },
    ]);
    expect(teachersAfter.status).toBe(200);
    expect(teachersAfter.headers.etag).not.toBe(teachersBefore.headers.etag);
    expect(teachersAfter.body.data.items[0].groups).toMatchObject([{ id: group.id, name: "Group A" }]);
  });

  it("assigns, rejects duplicates and unknown ids, and removes", async () => {
    const teacher = await makeTeacher("ahmed");
    const group = await makeGroup();

    const ok = await assign(group.id, teacher.id);
    expect(ok.status).toBe(201);
    expect(ok.body.data.teachers).toHaveLength(1);
    expect(ok.body.data.teachers[0].id).toBe(teacher.id);

    const dup = await assign(group.id, teacher.id);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("ALREADY_ASSIGNED");

    expect((await assign(group.id, 999)).body.error.code).toBe("TEACHER_NOT_FOUND");
    expect((await assign(999, teacher.id)).body.error.code).toBe("GROUP_NOT_FOUND");

    const del = await api("delete", `/api/v1/groups/${group.id}/teachers/${teacher.id}`);
    expect(del.status).toBe(204);
    const again = await api("delete", `/api/v1/groups/${group.id}/teachers/${teacher.id}`);
    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe("ASSIGNMENT_NOT_FOUND");
  });

  it("supports several teachers per group and several groups per teacher", async () => {
    const a = await makeTeacher("teacha");
    const b = await makeTeacher("teachb");
    const g1 = await makeGroup({ name: "G1" });
    const g2 = await makeGroup({ name: "G2" });

    await assign(g1.id, a.id);
    await assign(g1.id, b.id);
    await assign(g2.id, a.id);

    const detail = await api("get", `/api/v1/groups/${g1.id}`);
    expect(detail.body.data.teachers).toHaveLength(2);

    const teacherGroups = await api("get", `/api/v1/teachers/${a.id}/groups`);
    expect(teacherGroups.status).toBe(200);
    expect(teacherGroups.body.data.map((g: { id: number }) => g.id)).toEqual([g1.id, g2.id]);
  });
});

describe("teacher isolation", () => {
  it("teachers only see and open their assigned groups", async () => {
    const a = await makeTeacher("teacha");
    const b = await makeTeacher("teachb");
    const g1 = await makeGroup({ name: "G1" });
    const g2 = await makeGroup({ name: "G2" });
    await assign(g1.id, a.id);
    await assign(g2.id, b.id);

    const list = await api("get", "/api/v1/groups", a.token);
    expect(list.status).toBe(200);
    expect(list.body.data.items.map((g: { id: number }) => g.id)).toEqual([g1.id]);
    expect(list.body.data.total).toBe(1);

    expect((await api("get", `/api/v1/groups/${g1.id}`, a.token)).status).toBe(200);
    const other = await api("get", `/api/v1/groups/${g2.id}`, a.token);
    expect(other.status).toBe(404);
    expect(other.body.error.code).toBe("GROUP_NOT_FOUND");

    expect((await api("get", "/api/v1/groups")).body.data.total).toBe(2);
  });

  it("a teacher without groups sees an empty list", async () => {
    const teacher = await makeTeacher("lonely");
    await makeGroup();
    const res = await api("get", "/api/v1/groups", teacher.token);
    expect(res.status).toBe(200);
    expect(res.body.data.items).toEqual([]);
  });
});

describe("update and deactivate", () => {
  it("updates partially and validates the merged age range (422)", async () => {
    const group = await makeGroup(); // 6-10
    const ok = await api("patch", `/api/v1/groups/${group.id}`).send({ name: "Renamed", maxCapacity: 20 });
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ name: "Renamed", maxCapacity: 20, minAge: 6, maxAge: 10 });

    const bad = await api("patch", `/api/v1/groups/${group.id}`).send({ minAge: 15 });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe("INVALID_AGE_RANGE");

    expect((await api("patch", `/api/v1/groups/${group.id}`).send({})).status).toBe(400);
  });

  it("deactivates once and can filter by status", async () => {
    const group = await makeGroup();
    await makeGroup({ name: "Other" });

    const res = await api("patch", `/api/v1/groups/${group.id}/deactivate`);
    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);
    expect((await api("patch", `/api/v1/groups/${group.id}/deactivate`)).status).toBe(409);

    const inactive = await api("get", "/api/v1/groups?isActive=false");
    expect(inactive.body.data.total).toBe(1);
    const active = await api("get", "/api/v1/groups?isActive=true");
    expect(active.body.data.total).toBe(1);
  });
});

describe("audit logging", () => {
  it("records group operations", async () => {
    const teacher = await makeTeacher("ahmed");
    const group = await makeGroup();
    await api("patch", `/api/v1/groups/${group.id}`).send({ name: "New" });
    await assign(group.id, teacher.id);
    await api("delete", `/api/v1/groups/${group.id}/teachers/${teacher.id}`);
    await api("patch", `/api/v1/groups/${group.id}/deactivate`);

    const actions = ctx.db
      .select()
      .from(auditLogs)
      .all()
      .map((r) => r.action)
      .filter((a) => a.startsWith("GROUP_") || a.startsWith("TEACHER_ASSIGNED") || a === "TEACHER_REMOVED");
    expect(actions).toEqual([
      "GROUP_CREATED",
      "GROUP_UPDATED",
      "TEACHER_ASSIGNED",
      "TEACHER_REMOVED",
      "GROUP_DEACTIVATED",
    ]);
  });
});
