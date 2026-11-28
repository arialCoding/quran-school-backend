import { beforeEach, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../helpers/harness";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

describe("enroll", () => {
  it("enrolls through /enrollments and through /groups/:id/enrollments", async () => {
    const g = await h.makeGroup();
    const s1 = await h.makeStudent();
    const s2 = await h.makeStudent();

    const a = await h.enroll(s1.id, g.id);
    expect(a.status).toBe(201);
    expect(a.body.data).toMatchObject({
      studentId: s1.id,
      groupId: g.id,
      status: "ACTIVE",
      endDate: null,
    });

    const b = await h.api("post", `/api/v1/groups/${g.id}/enrollments`).send({ studentId: s2.id });
    expect(b.status).toBe(201);

    const student = await h.api("get", `/api/v1/students/${s1.id}`);
    expect(student.body.data.currentGroup).toMatchObject({ id: g.id });
    const roster = await h.api("get", `/api/v1/groups/${g.id}/students`);
    expect(roster.body.data.total).toBe(2);
  });

  it("applies the business rules", async () => {
    const g1 = await h.makeGroup({ maxCapacity: 1 });
    const g2 = await h.makeGroup();
    const inactive = await h.makeGroup();
    await h.api("patch", `/api/v1/groups/${inactive.id}/deactivate`);
    const s1 = await h.makeStudent();
    const s2 = await h.makeStudent();

    expect((await h.enroll(s1.id, g1.id)).status).toBe(201);

    const twice = await h.enroll(s1.id, g2.id);
    expect(twice.status).toBe(409);
    expect(twice.body.error.code).toBe("STUDENT_ALREADY_ENROLLED");

    const full = await h.enroll(s2.id, g1.id);
    expect(full.status).toBe(409);
    expect(full.body.error.code).toBe("GROUP_FULL");

    const inactiveRes = await h.enroll(s2.id, inactive.id);
    expect(inactiveRes.status).toBe(409);
    expect(inactiveRes.body.error.code).toBe("GROUP_INACTIVE");

    expect((await h.enroll(999, g2.id)).body.error.code).toBe("STUDENT_NOT_FOUND");
    expect((await h.enroll(s2.id, 999)).body.error.code).toBe("GROUP_NOT_FOUND");
  });

  it("validates dates and keeps history from overlapping", async () => {
    const g1 = await h.makeGroup();
    const g2 = await h.makeGroup();
    const s = await h.makeStudent();

    const future = await h.enroll(s.id, g1.id, { startDate: "2999-01-01" });
    expect(future.status).toBe(400);

    const first = await h.enroll(s.id, g1.id, { startDate: "2025-06-01" });
    await h.api("patch", `/api/v1/enrollments/${first.body.data.id}/end`).send({ endDate: "2025-07-01" });

    const overlap = await h.enroll(s.id, g2.id, { startDate: "2025-06-15" });
    expect(overlap.status).toBe(422);
    expect(overlap.body.error.code).toBe("INVALID_DATE");

    expect((await h.enroll(s.id, g2.id, { startDate: "2025-07-01" })).status).toBe(201);
  });

  it("never exceeds capacity under concurrent requests", async () => {
    const g = await h.makeGroup({ maxCapacity: 2 });
    const students = [];
    for (let i = 0; i < 5; i++) students.push(await h.makeStudent());

    const results = await Promise.all(students.map((s) => h.enroll(s.id, g.id)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 201, 409, 409, 409]);
    expect(
      results.filter((r) => r.status === 409).every((r) => r.body.error.code === "GROUP_FULL"),
    ).toBe(true);
    expect((await h.api("get", `/api/v1/groups/${g.id}/students`)).body.data.total).toBe(2);
  });

  it("allows only one active enrollment per student under concurrent requests", async () => {
    const g1 = await h.makeGroup();
    const g2 = await h.makeGroup();
    const s = await h.makeStudent();

    const results = await Promise.all([h.enroll(s.id, g1.id), h.enroll(s.id, g2.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const history = await h.api("get", `/api/v1/students/${s.id}/enrollments`);
    expect(history.body.data).toHaveLength(1);
  });
});

describe("end enrollment", () => {
  it("completes an enrollment and frees the student for another group", async () => {
    const g1 = await h.makeGroup();
    const g2 = await h.makeGroup();
    const s = await h.makeStudent();
    const e = await h.enroll(s.id, g1.id);

    const res = await h.api("patch", `/api/v1/enrollments/${e.body.data.id}/end`).send({});
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("COMPLETED");
    expect(res.body.data.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const again = await h.api("patch", `/api/v1/enrollments/${e.body.data.id}/end`).send({});
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("ALREADY_ENDED");

    expect((await h.enroll(s.id, g2.id)).status).toBe(201);
  });

  it("rejects an end date before the start date and unknown enrollments", async () => {
    const g = await h.makeGroup();
    const s = await h.makeStudent();
    const e = await h.enroll(s.id, g.id, { startDate: "2025-06-01" });

    const bad = await h.api("patch", `/api/v1/enrollments/${e.body.data.id}/end`).send({ endDate: "2025-05-01" });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe("INVALID_DATE");

    const missing = await h.api("patch", "/api/v1/enrollments/999/end").send({});
    expect(missing.status).toBe(404);
  });
});

describe("transfer", () => {
  it("moves the student, keeps history and frees the old seat", async () => {
    const g1 = await h.makeGroup({ maxCapacity: 1 });
    const g2 = await h.makeGroup();
    const s = await h.makeStudent();
    await h.enroll(s.id, g1.id, { startDate: "2025-06-01" });

    const res = await h.api("post", `/api/v1/students/${s.id}/transfer`).send({
      groupId: g2.id,
      date: "2025-09-01",
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ groupId: g2.id, status: "ACTIVE", startDate: "2025-09-01" });

    const history = await h.api("get", `/api/v1/students/${s.id}/enrollments`);
    expect(history.body.data).toHaveLength(2);
    expect(history.body.data[0]).toMatchObject({ groupId: g2.id, status: "ACTIVE" }); // newest first
    expect(history.body.data[1]).toMatchObject({
      groupId: g1.id,
      status: "COMPLETED",
      endDate: "2025-09-01",
    });

    const other = await h.makeStudent();
    expect((await h.enroll(other.id, g1.id)).status).toBe(201); // old seat is free
  });

  it("rejects invalid transfers and leaves the current enrollment untouched", async () => {
    const g1 = await h.makeGroup();
    const full = await h.makeGroup({ maxCapacity: 1 });
    const s = await h.makeStudent();
    const filler = await h.makeStudent();
    const loose = await h.makeStudent();
    await h.enroll(filler.id, full.id);
    await h.enroll(s.id, g1.id, { startDate: "2025-06-01" });

    const notEnrolled = await h.api("post", `/api/v1/students/${loose.id}/transfer`).send({ groupId: g1.id });
    expect(notEnrolled.body.error.code).toBe("NOT_ENROLLED");

    const same = await h.api("post", `/api/v1/students/${s.id}/transfer`).send({ groupId: g1.id });
    expect(same.body.error.code).toBe("SAME_GROUP");

    const tooEarly = await h.api("post", `/api/v1/students/${s.id}/transfer`).send({
      groupId: full.id,
      date: "2025-05-01",
    });
    expect(tooEarly.status).toBe(422);

    const toFull = await h.api("post", `/api/v1/students/${s.id}/transfer`).send({ groupId: full.id });
    expect(toFull.status).toBe(409);
    expect(toFull.body.error.code).toBe("GROUP_FULL");

    const student = await h.api("get", `/api/v1/students/${s.id}`);
    expect(student.body.data.currentGroup).toMatchObject({ id: g1.id });
    const history = await h.api("get", `/api/v1/students/${s.id}/enrollments`);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0].status).toBe("ACTIVE");
  });
});

describe("access control", () => {
  it("only admins can enroll, end or transfer", async () => {
    const t = await h.makeTeacher();
    const g = await h.makeGroup();
    const s = await h.makeStudent();
    await h.assignTeacher(g.id, t.id);
    const e = await h.enroll(s.id, g.id);

    const calls = [
      h.api("post", "/api/v1/enrollments", t.token).send({ studentId: s.id, groupId: g.id }),
      h.api("post", `/api/v1/groups/${g.id}/enrollments`, t.token).send({ studentId: s.id }),
      h.api("patch", `/api/v1/enrollments/${e.body.data.id}/end`, t.token).send({}),
      h.api("post", `/api/v1/students/${s.id}/transfer`, t.token).send({ groupId: g.id }),
    ];
    for (const res of await Promise.all(calls)) expect(res.status).toBe(403);
  });

  it("teachers see rosters and histories only for their own groups and students", async () => {
    const ta = await h.makeTeacher();
    const g1 = await h.makeGroup();
    const g2 = await h.makeGroup();
    await h.assignTeacher(g1.id, ta.id);
    const mine = await h.makeStudent();
    const theirs = await h.makeStudent();
    await h.enroll(mine.id, g1.id);
    await h.enroll(theirs.id, g2.id);

    const roster = await h.api("get", `/api/v1/groups/${g1.id}/students`, ta.token);
    expect(roster.status).toBe(200);
    expect(roster.body.data.total).toBe(1);

    const otherRoster = await h.api("get", `/api/v1/groups/${g2.id}/students`, ta.token);
    expect(otherRoster.status).toBe(404);

    expect((await h.api("get", `/api/v1/students/${mine.id}/enrollments`, ta.token)).status).toBe(200);
    expect((await h.api("get", `/api/v1/students/${theirs.id}/enrollments`, ta.token)).status).toBe(404);
  });
});