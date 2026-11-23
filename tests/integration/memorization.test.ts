import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../helpers/harness";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

const record = (overrides: Record<string, unknown> = {}) => ({
  type: "NEW",
  startSurahNumber: 2,
  startVerse: 1,
  endSurahNumber: 2,
  endVerse: 10,
  sessionDate: "2020-02-01",
  ...overrides,
});

describe("memorization", () => {
  it("supports the frontend memorization flow end to end", async () => {
    const t1 = await h.makeTeacher();
    const t2 = await h.makeTeacher();
    const g1 = await h.makeGroup();
    const g2 = await h.makeGroup();
    await h.assignTeacher(g1.id, t1.id);
    await h.assignTeacher(g2.id, t2.id);

    const s1 = await h.makeStudent();
    const s2 = await h.makeStudent();
    await h.enroll(s1.id, g1.id, { startDate: "2020-01-01" });
    await h.enroll(s2.id, g2.id, { startDate: "2020-01-01" });

    // Teacher creates a NEW record; teacherId is derived from the session.
    const first = await h.api("post", "/api/v1/memorization", t1.token).send(
      record({ studentId: s1.id, groupId: g1.id, evaluation: 4, notes: "Good" }),
    );
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({
      studentId: s1.id,
      teacherId: t1.id,
      groupId: g1.id,
      type: "NEW",
      startSurahNumber: 2,
      startVerse: 1,
      endSurahNumber: 2,
      endVerse: 10,
      evaluation: 4,
      notes: "Good",
      sessionDate: "2020-02-01",
    });
    expect(first.body.data.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    // Cross-surah REVISION record.
    const second = await h.api("post", "/api/v1/memorization", t1.token).send(
      record({
        studentId: s1.id,
        groupId: g1.id,
        type: "REVISION",
        startSurahNumber: 2,
        startVerse: 255,
        endSurahNumber: 3,
        endVerse: 5,
        sessionDate: "2020-02-02",
      }),
    );
    expect(second.status).toBe(201);

    // Admin can create without a teacher, or attribute an assigned teacher.
    const adminNoTeacher = await h.api("post", "/api/v1/memorization").send(
      record({ studentId: s2.id, groupId: g2.id, sessionDate: "2020-02-03" }),
    );
    expect(adminNoTeacher.status).toBe(201);
    expect(adminNoTeacher.body.data.teacherId).toBeNull();

    const adminWithTeacher = await h.api("post", "/api/v1/memorization").send(
      record({
        studentId: s2.id,
        groupId: g2.id,
        teacherId: t2.id,
        sessionDate: "2020-02-04",
      }),
    );
    expect(adminWithTeacher.status).toBe(201);
    expect(adminWithTeacher.body.data.teacherId).toBe(t2.id);

    const wrongTeacher = await h.api("post", "/api/v1/memorization").send(
      record({
        studentId: s2.id,
        groupId: g2.id,
        teacherId: t1.id,
        sessionDate: "2020-02-05",
      }),
    );
    expect(wrongTeacher.status).toBe(409);
    expect(wrongTeacher.body.error.code).toBe("TEACHER_NOT_ASSIGNED");

    // Teacher lists are scoped to assigned groups.
    const t1List = await h.api("get", "/api/v1/memorization", t1.token);
    expect(t1List.body.data.total).toBe(2);
    expect(
      t1List.body.data.items.every((item: { groupId: number }) => item.groupId === g1.id),
    ).toBe(true);

    const adminList = await h.api("get", "/api/v1/memorization");
    expect(adminList.body.data.total).toBe(4);

    const filtered = await h.api(
      "get",
      `/api/v1/memorization?studentId=${s1.id}&type=REVISION`,
      t1.token,
    );
    expect(filtered.body.data.total).toBe(1);

    const dateFiltered = await h.api(
      "get",
      "/api/v1/memorization?from=2020-02-02&to=2020-02-02",
      t1.token,
    );
    expect(dateFiltered.body.data.total).toBe(1);

    // Student/group history endpoints.
    const studentHistory = await h.api(
      "get",
      `/api/v1/students/${s1.id}/memorization`,
      t1.token,
    );
    expect(studentHistory.body.data.total).toBe(2);

    const groupHistory = await h.api(
      "get",
      `/api/v1/groups/${g1.id}/memorization`,
      t1.token,
    );
    expect(groupHistory.body.data.total).toBe(2);

    expect(
      (await h.api("get", `/api/v1/groups/${g2.id}/memorization`, t1.token)).status,
    ).toBe(404);
    expect(
      (await h.api("get", `/api/v1/students/${s2.id}/memorization`, t1.token)).status,
    ).toBe(404);

    // Individual record access is scoped by the record's group.
    expect(
      (await h.api("get", `/api/v1/memorization/${first.body.data.id}`, t2.token)).status,
    ).toBe(404);
    expect(
      (await h.api("get", `/api/v1/memorization/${first.body.data.id}`, t1.token)).status,
    ).toBe(200);

    const forbiddenPatch = await h.api(
      "patch",
      `/api/v1/memorization/${first.body.data.id}`,
      t2.token,
    ).send({ evaluation: 5 });
    expect(forbiddenPatch.status).toBe(404);

    // Update: extend the range, change evaluation and clear notes.
    const updated = await h.api(
      "patch",
      `/api/v1/memorization/${first.body.data.id}`,
      t1.token,
    ).send({
      endVerse: 12,
      evaluation: 5,
      notes: null,
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      endVerse: 12,
      evaluation: 5,
      notes: null,
    });

    // Verse ranges are validated against the Quran reference.
    const tooManyVerses = await h.api("post", "/api/v1/memorization", t1.token).send(
      record({
        studentId: s1.id,
        groupId: g1.id,
        startSurahNumber: 1,
        startVerse: 8,
        endSurahNumber: 1,
        endVerse: 8,
      }),
    );
    expect(tooManyVerses.status).toBe(422);
    expect(tooManyVerses.body.error.code).toBe("INVALID_VERSE_RANGE");

    const reversed = await h.api("post", "/api/v1/memorization", t1.token).send(
      record({
        studentId: s1.id,
        groupId: g1.id,
        startSurahNumber: 2,
        startVerse: 10,
        endSurahNumber: 2,
        endVerse: 5,
      }),
    );
    expect(reversed.status).toBe(422);
    expect(reversed.body.error.code).toBe("INVALID_VERSE_RANGE");

    const badUpdate = await h.api(
      "patch",
      `/api/v1/memorization/${second.body.data.id}`,
      t1.token,
    ).send({
      startSurahNumber: 3,
      endSurahNumber: 2,
    });
    expect(badUpdate.status).toBe(422);
    expect(badUpdate.body.error.code).toBe("INVALID_VERSE_RANGE");

    // Progress: activity summary, not unique memorization.
    const studentProgress = await h.api(
      "get",
      `/api/v1/students/${s1.id}/memorization/progress`,
      t1.token,
    );
    expect(studentProgress.body.data).toMatchObject({
      studentId: s1.id,
      newSessions: 1,
      revisionSessions: 1,
      totalSessions: 2,
      totalRecordedVerses: 49, // 12 (2:1-2:12) + 37 (2:255-3:5)
      averageEvaluation: 5,
    });

    const groupProgress = await h.api(
      "get",
      `/api/v1/groups/${g1.id}/memorization/progress`,
      t1.token,
    );
    expect(groupProgress.body.data).toMatchObject({
      groupId: g1.id,
      newSessions: 1,
      revisionSessions: 1,
      totalSessions: 2,
      totalRecordedVerses: 49,
      averageEvaluation: 5,
      studentCount: 1,
    });

    const oneDay = await h.api(
      "get",
      `/api/v1/students/${s1.id}/memorization/progress?from=2020-02-01&to=2020-02-01`,
      t1.token,
    );
    expect(oneDay.body.data).toMatchObject({
      totalSessions: 1,
      newSessions: 1,
      revisionSessions: 0,
      totalRecordedVerses: 12,
    });

    // Authentication is required.
    expect((await request(h.ctx.app).get("/api/v1/memorization")).status).toBe(401);
  });
});