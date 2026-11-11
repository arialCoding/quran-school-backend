import request from "supertest";
import { users } from "../../src/db/schema";
import { hashPassword } from "../../src/shared/utils/password";
import { createTestApp } from "./testApp";

const ADMIN = { username: "admin", password: "Admin1234" };
let adminHash: Promise<string> | undefined;

type Method = "get" | "post" | "patch" | "delete";
export type Created = { id: number } & Record<string, unknown>;

export async function createHarness() {
  const ctx = createTestApp();
  adminHash ??= hashPassword(ADMIN.password);
  ctx.db
    .insert(users)
    .values({ username: ADMIN.username, passwordHash: await adminHash, role: "ADMIN" })
    .run();

  const loginToken = async (username: string, password: string) =>
    (await request(ctx.app).post("/api/v1/auth/login").send({ username, password })).body.data
      .token as string;

  const adminToken = await loginToken(ADMIN.username, ADMIN.password);

  const api = (method: Method, url: string, token: string = adminToken) =>
    request(ctx.app)[method](url).set("Authorization", `Bearer ${token}`);

  let counter = 0;

  const makeTeacher = async () => {
    const username = `teacher${++counter}`;
    const res = await api("post", "/api/v1/teachers").send({
      username,
      password: "Teacher123",
      firstName: username,
      lastName: "Test",
    });
    return { id: res.body.data.id as number, token: await loginToken(username, "Teacher123") };
  };

  const makeGroup = async (overrides: Record<string, unknown> = {}) =>
    (
      await api("post", "/api/v1/groups").send({
        name: `Group ${++counter}`,
        minAge: 6,
        maxAge: 12,
        ...overrides,
      })
    ).body.data as Created;

  const makeStudent = async (overrides: Record<string, unknown> = {}) =>
    (
      await api("post", "/api/v1/students").send({
        firstName: `Student${++counter}`,
        lastName: "Test",
        dateOfBirth: "2015-03-01",
        ...overrides,
      })
    ).body.data as Created;

  const assignTeacher = (groupId: number, teacherId: number) =>
    api("post", `/api/v1/groups/${groupId}/teachers`).send({ teacherId });

  const enroll = (studentId: number, groupId: number, extra: Record<string, unknown> = {}) =>
    api("post", "/api/v1/enrollments").send({ studentId, groupId, ...extra });

  return { ctx, api, loginToken, adminToken, makeTeacher, makeGroup, makeStudent, assignTeacher, enroll };
}

export type Harness = Awaited<ReturnType<typeof createHarness>>;