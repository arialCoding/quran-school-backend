import { eq } from "drizzle-orm";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { auditLogs, users } from "../../src/db/schema";
import { hashPassword } from "../../src/shared/utils/password";
import { createTestApp } from "../helpers/testApp";

const ADMIN = { username: "admin", password: "Admin1234" };
const NEW_TEACHER = {
  username: "ahmed",
  password: "Teacher123",
  firstName: "Ahmed",
  lastName: "Benali",
  dateOfBirth: "1985-04-12",
  phone: "0555 12 34 56",
  email: "ahmed@example.com",
  profession: "Imam",
};

let adminHash: string;
let ctx: ReturnType<typeof createTestApp>;
let adminToken: string;

const login = (username: string, password: string) =>
  request(ctx.app).post("/api/v1/auth/login").send({ username, password });

const loginToken = async (username: string, password: string) =>
  (await login(username, password)).body.data.token as string;

type Method = "get" | "post" | "patch";
const api = (method: Method, url: string, token: string = adminToken) =>
  request(ctx.app)[method](url).set("Authorization", `Bearer ${token}`);

const createTeacher = (overrides: Record<string, unknown> = {}) =>
  api("post", "/api/v1/teachers").send({ ...NEW_TEACHER, ...overrides });

const createdId = async () => (await createTeacher()).body.data.id as number;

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

describe("create teacher", () => {
  it("creates the profile and a working login account", async () => {
    const res = await createTeacher();
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      username: "ahmed",
      firstName: "Ahmed",
      lastName: "Benali",
      isActive: true,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|password_hash|argon2/);

    expect((await login("ahmed", "Teacher123")).status).toBe(200);
    const row = ctx.db.select().from(users).where(eq(users.username, "ahmed")).get();
    expect(row?.role).toBe("TEACHER");
  });

  it("rejects duplicate usernames with 409 and creates nothing extra", async () => {
    await createTeacher();
    const res = await createTeacher({ firstName: "Other" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("USERNAME_TAKEN");
    expect((await api("get", "/api/v1/teachers")).body.data.total).toBe(1);
  });

  it("rejects invalid input with 400 and creates no account", async () => {
    const bad = [
      { password: "short" },
      { role: "ADMIN" }, // unknown field
      { email: "nope" },
      { dateOfBirth: "2999-01-01" },
      { dateOfBirth: "2020-02-31" },
      { firstName: "" },
    ];
    for (const overrides of bad) {
      const res = await createTeacher(overrides);
      expect(res.status, JSON.stringify(overrides)).toBe(400);
    }
    expect(ctx.db.select().from(users).all()).toHaveLength(1); // only the admin
  });
});

describe("access control", () => {
  it("blocks teachers (403) and anonymous users (401)", async () => {
    await createTeacher();
    const teacherToken = await loginToken("ahmed", "Teacher123");

    expect((await api("get", "/api/v1/teachers", teacherToken)).status).toBe(403);
    const create = await api("post", "/api/v1/teachers", teacherToken).send({
      ...NEW_TEACHER,
      username: "sneaky",
    });
    expect(create.status).toBe(403);
    expect((await request(ctx.app).get("/api/v1/teachers")).status).toBe(401);
  });
});

describe("list and details", () => {
  it("paginates and searches", async () => {
    await createTeacher();
    await createTeacher({ username: "yacine", firstName: "Yacine", lastName: "Amrani" });
    await createTeacher({ username: "omar", firstName: "Omar", lastName: "Zerrouki" });

    const page1 = await api("get", "/api/v1/teachers?page=1&limit=2");
    expect(page1.status).toBe(200);
    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data).toMatchObject({ total: 3, totalPages: 2, page: 1, limit: 2 });

    const search = await api("get", "/api/v1/teachers?search=benali");
    expect(search.body.data.total).toBe(1);
    expect(search.body.data.items[0].username).toBe("ahmed");
  });

  it("returns details, 404 for unknown ids, 400 for malformed ids", async () => {
    const id = await createdId();
    const ok = await api("get", `/api/v1/teachers/${id}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.email).toBe("ahmed@example.com");

    const missing = await api("get", "/api/v1/teachers/999");
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("TEACHER_NOT_FOUND");

    expect((await api("get", "/api/v1/teachers/abc")).status).toBe(400);
  });
});

describe("update teacher", () => {
  it("updates only the given fields and allows clearing optional ones", async () => {
    const id = await createdId();
    const res = await api("patch", `/api/v1/teachers/${id}`).send({
      phone: null,
      profession: "Teacher",
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      phone: null,
      profession: "Teacher",
      firstName: "Ahmed",
    });
  });

  it("rejects empty updates and attempts to change account fields", async () => {
    const id = await createdId();
    expect((await api("patch", `/api/v1/teachers/${id}`).send({})).status).toBe(400);
    expect((await api("patch", `/api/v1/teachers/${id}`).send({ username: "x1y" })).status).toBe(
      400,
    );
    expect((await api("patch", `/api/v1/teachers/${id}`).send({ role: "ADMIN" })).status).toBe(400);
  });
});

describe("deactivate teacher", () => {
  it("blocks login, revokes sessions and keeps the record", async () => {
    const id = await createdId();
    const teacherToken = await loginToken("ahmed", "Teacher123");

    const res = await api("patch", `/api/v1/teachers/${id}/deactivate`);
    expect(res.status).toBe(200);
    expect(res.body.data.isActive).toBe(false);

    const relogin = await login("ahmed", "Teacher123");
    expect(relogin.status).toBe(403);
    expect(relogin.body.error.code).toBe("ACCOUNT_DISABLED");
    expect((await api("get", "/api/v1/auth/me", teacherToken)).status).toBe(401);

    expect((await api("get", `/api/v1/teachers/${id}`)).status).toBe(200);
    expect((await api("patch", `/api/v1/teachers/${id}/deactivate`)).status).toBe(409);
  });
});

describe("reset password", () => {
  it("replaces the password and revokes existing sessions", async () => {
    const id = await createdId();
    const oldToken = await loginToken("ahmed", "Teacher123");

    const res = await api("post", `/api/v1/teachers/${id}/reset-password`).send({
      newPassword: "Fresh12345",
    });
    expect(res.status).toBe(200);

    expect((await login("ahmed", "Teacher123")).status).toBe(401);
    expect((await login("ahmed", "Fresh12345")).status).toBe(200);
    expect((await api("get", "/api/v1/auth/me", oldToken)).status).toBe(401);
  });

  it("rejects weak passwords", async () => {
    const id = await createdId();
    const res = await api("post", `/api/v1/teachers/${id}/reset-password`).send({
      newPassword: "weak",
    });
    expect(res.status).toBe(400);
  });
});

describe("audit logging", () => {
  it("records each admin action without secrets", async () => {
    const id = await createdId();
    await api("patch", `/api/v1/teachers/${id}`).send({ profession: "Teacher" });
    await api("post", `/api/v1/teachers/${id}/reset-password`).send({ newPassword: "Fresh12345" });
    await api("patch", `/api/v1/teachers/${id}/deactivate`);

    const rows = ctx.db.select().from(auditLogs).all();
    expect(rows.map((r) => r.action)).toEqual([
      "TEACHER_CREATED",
      "TEACHER_UPDATED",
      "TEACHER_PASSWORD_RESET",
      "TEACHER_DEACTIVATED",
    ]);
    expect(rows.every((r) => r.userId === 1 && r.entityId === id)).toBe(true);

    const dump = JSON.stringify(rows);
    expect(dump).not.toContain("Teacher123");
    expect(dump).not.toContain("Fresh12345");
    expect(dump).not.toContain("argon2");
  });
});