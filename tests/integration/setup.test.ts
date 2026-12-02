import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { auditLogs, users } from "../../src/db/schema";
import { hashPassword } from "../../src/shared/utils/password";
import { createTestApp } from "../helpers/testApp";

let ctx: ReturnType<typeof createTestApp>;

beforeEach(() => {
  ctx = createTestApp();
});

const VALID = {
  admin: { username: "supervisor", password: "Super1234" },
  school: {
    name: "مدرسة النور لتحفيظ القرآن",
    directorName: "أحمد بن علي",
    phone: "+213 555 12 34 56",
    address: "الجزائر العاصمة",
  },
};

const status = () => request(ctx.app).get("/api/v1/setup/status");
const setup = (body: unknown) => request(ctx.app).post("/api/v1/setup").send(body);
const login = (username: string, password: string) =>
  request(ctx.app).post("/api/v1/auth/login").send({ username, password });

describe("setup status", () => {
  it("reports that setup is needed on a fresh database", async () => {
    const res = await status();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { needsSetup: true } });
  });

  it("reports that setup is done once an admin exists", async () => {
    await setup(VALID);
    expect((await status()).body.data.needsSetup).toBe(false);
  });
});

describe("initial setup", () => {
  it("creates the supervisor account and the school profile", async () => {
    const res = await setup(VALID);
    expect(res.status).toBe(201);
    expect(res.body.data.user).toEqual({ id: 1, username: "supervisor", role: "ADMIN" });
    expect(res.body.data.school).toMatchObject(VALID.school);
    expect(JSON.stringify(res.body)).not.toContain("argon2");

    const audit = ctx.db.select().from(auditLogs).all();
    expect(audit.map((a) => a.action)).toContain("INITIAL_SETUP_COMPLETED");
  });

  it("lets the supervisor log in with the new credentials", async () => {
    await setup(VALID);
    const res = await login(VALID.admin.username, VALID.admin.password);
    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe("ADMIN");
  });

  it("can only run once", async () => {
    expect((await setup(VALID)).status).toBe(201);

    const again = await setup({
      ...VALID,
      admin: { username: "intruder", password: "Intruder123" },
    });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("SETUP_ALREADY_COMPLETED");
    expect(ctx.db.select().from(users).all()).toHaveLength(1);
  });

  it("is refused when an admin already exists (e.g. created by the CLI script)", async () => {
    ctx.db.insert(users).values({ username: "admin", passwordHash: "x", role: "ADMIN" }).run();
    const res = await setup(VALID);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("SETUP_ALREADY_COMPLETED");
  });

  it("accepts only the school name as required school information", async () => {
    const res = await setup({ admin: VALID.admin, school: { name: "مدرسة الفرقان", phone: "" } });
    expect(res.status).toBe(201);
    expect(res.body.data.school).toMatchObject({
      name: "مدرسة الفرقان",
      directorName: null,
      phone: null,
      address: null,
    });
  });

  it.each([
    ["weak password", { ...VALID, admin: { username: "supervisor", password: "short" } }],
    ["password without digit", { ...VALID, admin: { username: "supervisor", password: "abcdefgh" } }],
    ["invalid username", { ...VALID, admin: { username: "مشرف", password: "Super1234" } }],
    ["missing school name", { ...VALID, school: { name: " " } }],
    ["invalid phone", { ...VALID, school: { ...VALID.school, phone: "abc" } }],
    ["missing school", { admin: VALID.admin }],
  ])("rejects %s with 400 and creates nothing", async (_label, body) => {
    const res = await setup(body);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(ctx.db.select().from(users).all()).toHaveLength(0);
    expect((await status()).body.data.needsSetup).toBe(true);
  });
});

describe("school information", () => {
  it("requires authentication", async () => {
    await setup(VALID);
    expect((await request(ctx.app).get("/api/v1/school")).status).toBe(401);
  });

  it("returns the school profile to an authenticated user", async () => {
    await setup(VALID);
    const { token } = (await login(VALID.admin.username, VALID.admin.password)).body.data;
    const res = await request(ctx.app).get("/api/v1/school").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject(VALID.school);
  });

  it("updates the school profile for admins, normalizes blanks and audits changed fields", async () => {
    await setup(VALID);
    const token = (await login(VALID.admin.username, VALID.admin.password)).body.data.token as string;
    const res = await request(ctx.app)
      .patch("/api/v1/school")
      .set("Authorization", `Bearer ${token}`)
      .send({ directorName: "فاطمة بن صالح", phone: "", address: "وهران" });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      ...VALID.school,
      directorName: "فاطمة بن صالح",
      phone: null,
      address: "وهران",
    });
    const audit = ctx.db.select().from(auditLogs).all().find((row) => row.action === "SCHOOL_UPDATED");
    expect(audit).toBeDefined();
    expect(JSON.parse(audit!.details!)).toEqual({ fields: ["directorName", "phone", "address"] });
  });

  it("allows admins to create a missing profile only when a name is supplied", async () => {
    ctx.db.insert(users).values({ username: "cli-admin", passwordHash: await hashPassword("AnyPassword1"), role: "ADMIN" }).run();
    const token = (await login("cli-admin", "AnyPassword1")).body.data.token as string;
    const missingName = await request(ctx.app)
      .patch("/api/v1/school")
      .set("Authorization", `Bearer ${token}`)
      .send({ phone: "0550123456" });
    expect(missingName.status).toBe(400);
    expect(missingName.body.error.code).toBe("SCHOOL_NAME_REQUIRED");

    const created = await request(ctx.app)
      .patch("/api/v1/school")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "مدرسة الفرقان", directorName: "أحمد" });
    expect(created.status).toBe(200);
    expect(created.body.data).toMatchObject({
      name: "مدرسة الفرقان",
      directorName: "أحمد",
      phone: null,
      address: null,
    });
  });

  it("restricts school updates to admins and rejects empty or invalid updates", async () => {
    await setup(VALID);
    const adminToken = (await login(VALID.admin.username, VALID.admin.password)).body.data.token as string;
    const empty = await request(ctx.app).patch("/api/v1/school").set("Authorization", `Bearer ${adminToken}`).send({});
    expect(empty.status).toBe(400);
    const invalid = await request(ctx.app).patch("/api/v1/school").set("Authorization", `Bearer ${adminToken}`).send({ phone: "abc" });
    expect(invalid.status).toBe(400);

    const teacher = await request(ctx.app).post("/api/v1/teachers").set("Authorization", `Bearer ${adminToken}`).send({
      username: "teacher-school",
      password: "Teacher123",
      firstName: "معلم",
      lastName: "مدرسة",
    });
    const teacherToken = (await login("teacher-school", "Teacher123")).body.data.token as string;
    expect(teacher.status).toBe(201);
    expect((await request(ctx.app).patch("/api/v1/school").set("Authorization", `Bearer ${teacherToken}`).send({ name: "غير مسموح" })).status).toBe(403);
  });
});
