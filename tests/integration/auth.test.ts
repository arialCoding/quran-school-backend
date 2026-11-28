import express from "express";
import { eq } from "drizzle-orm";
import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createAuthenticate } from "../../src/middleware/authenticate";
import { authorize } from "../../src/middleware/authorize";
import { authSessions, teachers, users } from "../../src/db/schema";
import { createAuthRepository } from "../../src/modules/auth/auth.repository";
import { createAuthService } from "../../src/modules/auth/auth.service";
import { hashPassword } from "../../src/shared/utils/password";
import { createTestApp } from "../helpers/testApp";

const ADMIN = { username: "admin", password: "Admin1234" };
const TEACHER = { username: "teacher", password: "Teacher1234" };

let adminHash: string;
let teacherHash: string;
let ctx: ReturnType<typeof createTestApp>;

beforeAll(async () => {
  adminHash = await hashPassword(ADMIN.password);
  teacherHash = await hashPassword(TEACHER.password);
});

beforeEach(() => {
  ctx = createTestApp();
  ctx.db
    .insert(users)
    .values([
      { username: ADMIN.username, passwordHash: adminHash, role: "ADMIN" },
      { username: TEACHER.username, passwordHash: teacherHash, role: "TEACHER" },
    ])
    .run();
  const teacherUser = ctx.db.select().from(users).where(eq(users.username, TEACHER.username)).get();
  if (!teacherUser) throw new Error("Teacher test user was not created");
  ctx.db
    .insert(teachers)
    .values({ userId: teacherUser.id, firstName: "Test", lastName: "Teacher" })
    .run();
});

const login = (creds: { username: string; password: string }) =>
  request(ctx.app).post("/api/v1/auth/login").send(creds);

const me = (token: string) =>
  request(ctx.app).get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`);

describe("login", () => {
  it("returns a token and the user for valid credentials", async () => {
    const res = await login(ADMIN);
    expect(res.status).toBe(200);
    expect(typeof res.body.data.token).toBe("string");
    expect(res.body.data.user).toEqual({
      id: 1,
      username: "admin",
      role: "ADMIN",
      teacherId: null,
    });
    expect(JSON.stringify(res.body)).not.toContain("argon2");
  });

  it("rejects wrong password and unknown user identically", async () => {
    const wrong = await login({ username: "admin", password: "Wrong1234" });
    const unknown = await login({ username: "ghost", password: "Whatever1" });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(unknown.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("rejects an invalid body with 400", async () => {
    const res = await request(ctx.app).post("/api/v1/auth/login").send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("stores passwords hashed with argon2id", () => {
    const row = ctx.db.select().from(users).where(eq(users.username, "admin")).get();
    expect(row?.passwordHash.startsWith("$argon2id$")).toBe(true);
  });

  it("refuses a disabled account", async () => {
    ctx.db.update(users).set({ isActive: false }).where(eq(users.username, "teacher")).run();
    const res = await login(TEACHER);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ACCOUNT_DISABLED");
  });
});

describe("sessions", () => {
  it("blocks protected routes without a valid token", async () => {
    expect((await request(ctx.app).get("/api/v1/auth/me")).status).toBe(401);
    expect((await me("garbage")).status).toBe(401);
  });

  it("returns the current user from /auth/me", async () => {
    const { token } = (await login(TEACHER)).body.data;
    const res = await me(token);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      id: 2,
      username: "teacher",
      role: "TEACHER",
      teacherId: 1,
    });
  });

  it("includes the teacher profile ID in the login response", async () => {
    const res = await login(TEACHER);
    expect(res.status).toBe(200);
    expect(res.body.data.user).toEqual({
      id: 2,
      username: "teacher",
      role: "TEACHER",
      teacherId: 1,
    });
  });

  it("revokes the session on logout", async () => {
    const { token } = (await login(ADMIN)).body.data;
    const out = await request(ctx.app)
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${token}`);
    expect(out.status).toBe(204);
    expect((await me(token)).status).toBe(401);
  });

  it("rejects expired sessions", async () => {
    const { token } = (await login(ADMIN)).body.data;
    ctx.db.update(authSessions).set({ expiresAt: "2000-01-01T00:00:00.000Z" }).run();
    expect((await me(token)).status).toBe(401);
  });

  it("rejects sessions of users deactivated after login", async () => {
    const { token } = (await login(TEACHER)).body.data;
    ctx.db.update(users).set({ isActive: false }).where(eq(users.username, "teacher")).run();
    expect((await me(token)).status).toBe(401);
  });
});

describe("change password", () => {
  const change = (token: string, body: object) =>
    request(ctx.app)
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send(body);

  it("rejects a wrong current password", async () => {
    const { token } = (await login(ADMIN)).body.data;
    const res = await change(token, { currentPassword: "Nope12345", newPassword: "NewPass123" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_CURRENT_PASSWORD");
  });

  it("rejects a weak new password", async () => {
    const { token } = (await login(ADMIN)).body.data;
    const res = await change(token, { currentPassword: ADMIN.password, newPassword: "short" });
    expect(res.status).toBe(400);
  });

  it("changes the password and revokes the user's other sessions", async () => {
    const current = (await login(ADMIN)).body.data.token;
    const other = (await login(ADMIN)).body.data.token;

    const res = await change(current, {
      currentPassword: ADMIN.password,
      newPassword: "NewPass123",
    });
    expect(res.status).toBe(200);

    expect((await me(current)).status).toBe(200);
    expect((await me(other)).status).toBe(401);
    expect((await login(ADMIN)).status).toBe(401);
    expect((await login({ username: "admin", password: "NewPass123" })).status).toBe(200);
  });
});

describe("authorize", () => {
  it("lets admins through and blocks teachers with 403", async () => {
    const authenticate = createAuthenticate(createAuthRepository(ctx.db));
    const probe = express();
    probe.get("/admin-only", authenticate, authorize("ADMIN"), (_req, res) => {
      res.json({ ok: true });
    });
    probe.use(((err, _req, res, _next) => {
      res.status(err.statusCode ?? 500).json({ code: err.code });
    }) as express.ErrorRequestHandler);

    const adminToken = (await login(ADMIN)).body.data.token;
    const teacherToken = (await login(TEACHER)).body.data.token;

    const asAdmin = await request(probe).get("/admin-only").set("Authorization", `Bearer ${adminToken}`);
    const asTeacher = await request(probe).get("/admin-only").set("Authorization", `Bearer ${teacherToken}`);
    expect(asAdmin.status).toBe(200);
    expect(asTeacher.status).toBe(403);
  });
});

describe("initial administrator", () => {
  it("can be created once, then is permanently disabled", async () => {
    const fresh = createTestApp();
    const service = createAuthService(createAuthRepository(fresh.db), 12);

    await service.createInitialAdmin("boss", "Passw0rd1");
    await expect(service.createInitialAdmin("boss2", "Passw0rd1")).rejects.toMatchObject({
      code: "ADMIN_ALREADY_EXISTS",
    });
  });

  it("rejects weak passwords", async () => {
    const fresh = createTestApp();
    const service = createAuthService(createAuthRepository(fresh.db), 12);
    await expect(service.createInitialAdmin("boss", "weak")).rejects.toThrow();
  });
});