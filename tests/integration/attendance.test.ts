import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "../helpers/harness";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

const sessionPayload = (overrides: Record<string, unknown> = {}) => ({
  sessionDate: "2020-02-01",
  startTime: "09:00",
  endTime: "10:30",
  ...overrides,
});

const itemFor = (items: Array<{ studentId: number }>, studentId: number) =>
  items.find((item) => item.studentId === studentId);

describe("attendance", () => {
  it("supports sessions, attendance, history and group statistics", async () => {
    const t1 = await h.makeTeacher();
    const t2 = await h.makeTeacher();
    const g1 = await h.makeGroup();
    const g2 = await h.makeGroup();
    await h.assignTeacher(g1.id, t1.id);
    await h.assignTeacher(g2.id, t2.id);

    const s1 = await h.makeStudent();
    const s2 = await h.makeStudent();
    const outsider = await h.makeStudent();
    await h.enroll(s1.id, g1.id, { startDate: "2020-01-01" });
    await h.enroll(s2.id, g1.id, { startDate: "2020-01-01" });

    // Teacher creates a session for an assigned group; teacherId is derived.
    const created = await h.api("post", "/api/v1/sessions", t1.token).send(
      sessionPayload({ groupId: g1.id }),
    );
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      groupId: g1.id,
      teacherId: t1.id,
      sessionDate: "2020-02-01",
      startTime: "09:00",
      endTime: "10:30",
    });

    // Unassigned teacher cannot create a session for g1.
    const unassignedCreate = await h.api("post", "/api/v1/sessions", t2.token).send(
      sessionPayload({ groupId: g1.id }),
    );
    expect(unassignedCreate.status).toBe(404);
    expect(unassignedCreate.body.error.code).toBe("GROUP_NOT_FOUND");

    // Admin may create without a teacher, or attribute an assigned teacher.
    const adminNoTeacher = await h.api("post", "/api/v1/sessions").send(
      sessionPayload({ groupId: g1.id, sessionDate: "2020-02-03" }),
    );
    expect(adminNoTeacher.status).toBe(201);
    expect(adminNoTeacher.body.data.teacherId).toBeNull();

    const adminWithTeacher = await h.api("post", "/api/v1/sessions").send(
      sessionPayload({
        groupId: g1.id,
        teacherId: t1.id,
        sessionDate: "2020-02-04",
      }),
    );
    expect(adminWithTeacher.status).toBe(201);
    expect(adminWithTeacher.body.data.teacherId).toBe(t1.id);

    const wrongTeacher = await h.api("post", "/api/v1/sessions").send(
      sessionPayload({
        groupId: g1.id,
        teacherId: t2.id,
        sessionDate: "2020-02-05",
      }),
    );
    expect(wrongTeacher.status).toBe(409);
    expect(wrongTeacher.body.error.code).toBe("TEACHER_NOT_ASSIGNED");

    // Time validation.
    const reversedTimes = await h.api("post", "/api/v1/sessions", t1.token).send(
      sessionPayload({ groupId: g1.id, startTime: "11:00", endTime: "10:00" }),
    );
    expect(reversedTimes.status).toBe(400);

    const singleTime = await h.api("post", "/api/v1/sessions", t1.token).send(
      sessionPayload({ groupId: g1.id, startTime: "09:00", endTime: null }),
    );
    expect(singleTime.status).toBe(400);

    const badTimeFormat = await h.api("post", "/api/v1/sessions", t1.token).send(
      sessionPayload({ groupId: g1.id, startTime: "9:00", endTime: "10:30" }),
    );
    expect(badTimeFormat.status).toBe(400);

    // Future dates are rejected.
    const futureDate = await h.api("post", "/api/v1/sessions", t1.token).send(
      sessionPayload({ groupId: g1.id, sessionDate: "2999-01-01" }),
    );
    expect(futureDate.status).toBe(400);

    // Session listing is scoped and supports date filtering.
    const listed = await h.api("get", `/api/v1/groups/${g1.id}/sessions`, t1.token);
    expect(listed.status).toBe(200);
    expect(listed.body.data.total).toBe(3);
    expect(listed.body.data.items[0].sessionDate).toBe("2020-02-04");

    const filtered = await h.api(
      "get",
      `/api/v1/groups/${g1.id}/sessions?from=2020-02-03&to=2020-02-03`,
      t1.token,
    );
    expect(filtered.body.data.total).toBe(1);

    const hiddenSessions = await h.api(
      "get",
      `/api/v1/groups/${g1.id}/sessions`,
      t2.token,
    );
    expect(hiddenSessions.status).toBe(404);

    // Bulk attendance.
    const recorded = await h.api(
      "post",
      `/api/v1/sessions/${created.body.data.id}/attendance`,
      t1.token,
    ).send({
      records: [
        { studentId: s1.id, status: "PRESENT" },
        { studentId: s2.id, status: "LATE", notes: "Arrived late" },
      ],
    });
    expect(recorded.status).toBe(201);
    expect(recorded.body.data.items).toHaveLength(2);

    const recordedS1 = itemFor(recorded.body.data.items, s1.id);
    const recordedS2 = itemFor(recorded.body.data.items, s2.id);
    expect(recordedS1).toMatchObject({
      studentId: s1.id,
      studentName: `${s1.firstName} ${s1.lastName}`,
      status: "PRESENT",
      notes: null,
    });
    expect(recordedS2).toMatchObject({
      studentId: s2.id,
      status: "LATE",
      notes: "Arrived late",
    });

    // Duplicate student ids in one payload are rejected.
    const duplicatePayload = await h.api(
      "post",
      `/api/v1/sessions/${created.body.data.id}/attendance`,
      t1.token,
    ).send({
      records: [
        { studentId: s1.id, status: "ABSENT" },
        { studentId: s1.id, status: "PRESENT" },
      ],
    });
    expect(duplicatePayload.status).toBe(400);

    // Student must be enrolled in the session's group.
    const notInGroup = await h.api(
      "post",
      `/api/v1/sessions/${created.body.data.id}/attendance`,
      t1.token,
    ).send({ records: [{ studentId: outsider.id, status: "PRESENT" }] });
    expect(notInGroup.status).toBe(409);
    expect(notInGroup.body.error.code).toBe("STUDENT_NOT_IN_GROUP");
    expect(notInGroup.body.error.details.studentIds).toEqual([outsider.id]);

    // Unknown students are reported as not found.
    const missing = await h.api(
      "post",
      `/api/v1/sessions/${created.body.data.id}/attendance`,
      t1.token,
    ).send({ records: [{ studentId: 999999, status: "PRESENT" }] });
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("STUDENT_NOT_FOUND");

    // Duplicate attendance is rejected atomically.
    const duplicate = await h.api(
      "post",
      `/api/v1/sessions/${created.body.data.id}/attendance`,
      t1.token,
    ).send({ records: [{ studentId: s1.id, status: "ABSENT" }] });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("ATTENDANCE_ALREADY_RECORDED");
    expect(duplicate.body.error.details.studentIds).toEqual([s1.id]);

    // Unassigned teacher cannot see the session's attendance.
    const hiddenAttendance = await h.api(
      "get",
      `/api/v1/sessions/${created.body.data.id}/attendance`,
      t2.token,
    );
    expect(hiddenAttendance.status).toBe(404);

    const attendance = await h.api(
      "get",
      `/api/v1/sessions/${created.body.data.id}/attendance`,
      t1.token,
    );
    expect(attendance.status).toBe(200);
    expect(attendance.body.data.items).toHaveLength(2);

    const s1Attendance = itemFor(attendance.body.data.items, s1.id);
    const s2Attendance = itemFor(attendance.body.data.items, s2.id);
    expect(s1Attendance).toBeDefined();
    expect(s2Attendance).toBeDefined();
    expect(s1Attendance!.status).toBe("PRESENT");

    // Update attendance and clear notes.
    const attendanceId = s2Attendance!.id as number;
    const updated = await h.api(
      "patch",
      `/api/v1/attendance/${attendanceId}`,
      t1.token,
    ).send({ status: "EXCUSED", notes: null });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      id: attendanceId,
      studentId: s2.id,
      status: "EXCUSED",
      notes: null,
    });

    const hiddenUpdate = await h.api(
      "patch",
      `/api/v1/attendance/${attendanceId}`,
      t2.token,
    ).send({ status: "PRESENT" });
    expect(hiddenUpdate.status).toBe(404);

    const emptyUpdate = await h.api(
      "patch",
      `/api/v1/attendance/${attendanceId}`,
      t1.token,
    ).send({});
    expect(emptyUpdate.status).toBe(400);

    // Second session for history/statistics.
    const day2 = await h.api("post", "/api/v1/sessions", t1.token).send(
      sessionPayload({ groupId: g1.id, sessionDate: "2020-02-02" }),
    );
    expect(day2.status).toBe(201);

    const day2Attendance = await h.api(
      "post",
      `/api/v1/sessions/${day2.body.data.id}/attendance`,
      t1.token,
    ).send({
      records: [
        { studentId: s1.id, status: "ABSENT" },
        { studentId: s2.id, status: "PRESENT" },
      ],
    });
    expect(day2Attendance.status).toBe(201);

    // Student attendance history.
    const history = await h.api(
      "get",
      `/api/v1/students/${s1.id}/attendance`,
      t1.token,
    );
    expect(history.status).toBe(200);
    expect(history.body.data.total).toBe(2);
    expect(history.body.data.items.map((item: { sessionDate: string }) => item.sessionDate)).toEqual([
      "2020-02-02",
      "2020-02-01",
    ]);
    expect(history.body.data.items[0]).toMatchObject({
      groupId: g1.id,
      groupName: g1.name,
      status: "ABSENT",
    });

    const oneDay = await h.api(
      "get",
      `/api/v1/students/${s1.id}/attendance?from=2020-02-02&to=2020-02-02`,
      t1.token,
    );
    expect(oneDay.body.data.total).toBe(1);

    const otherGroup = await h.api(
      "get",
      `/api/v1/students/${s1.id}/attendance?groupId=${g2.id}`,
      t1.token,
    );
    expect(otherGroup.body.data.total).toBe(0);

    const hiddenHistory = await h.api(
      "get",
      `/api/v1/students/${s1.id}/attendance`,
      t2.token,
    );
    expect(hiddenHistory.status).toBe(404);

    const adminHistory = await h.api("get", `/api/v1/students/${s1.id}/attendance`);
    expect(adminHistory.body.data.total).toBe(2);

    // Group statistics: PRESENT and LATE count as attended, EXCUSED is excluded.
    const stats = await h.api(
      "get",
      `/api/v1/groups/${g1.id}/attendance/stats`,
      t1.token,
    );
    expect(stats.status).toBe(200);
    expect(stats.body.data).toMatchObject({
      groupId: g1.id,
      from: null,
      to: null,
      totalSessions: 2,
      totalRecords: 4,
      present: 2,
      absent: 1,
      late: 0,
      excused: 1,
      attended: 2,
      eligible: 3,
      attendanceRate: 66.67,
    });

    const day1Stats = await h.api(
      "get",
      `/api/v1/groups/${g1.id}/attendance/stats?from=2020-02-01&to=2020-02-01`,
      t1.token,
    );
    expect(day1Stats.body.data).toMatchObject({
      totalSessions: 1,
      totalRecords: 2,
      present: 1,
      absent: 0,
      late: 0,
      excused: 1,
      attended: 1,
      eligible: 1,
      attendanceRate: 100,
    });

    const hiddenStats = await h.api(
      "get",
      `/api/v1/groups/${g1.id}/attendance/stats`,
      t2.token,
    );
    expect(hiddenStats.status).toBe(404);

    const adminStats = await h.api(
      "get",
      `/api/v1/groups/${g1.id}/attendance/stats`,
    );
    expect(adminStats.status).toBe(200);

    // Authentication is required.
    expect(
      (await request(h.ctx.app).get(`/api/v1/groups/${g1.id}/sessions`)).status,
    ).toBe(401);
    expect(
      (await request(h.ctx.app).get(`/api/v1/students/${s1.id}/attendance`)).status,
    ).toBe(401);
    expect(
      (await request(h.ctx.app).get(`/api/v1/groups/${g1.id}/attendance/stats`)).status,
    ).toBe(401);
  });
});

describe("batched attendance reads", () => {
  it("returns a group's students, sessions and records together and batches date-range stats", async () => {
    const teacher = await h.makeTeacher();
    const group = await h.makeGroup();
    const otherGroup = await h.makeGroup();
    await h.assignTeacher(group.id, teacher.id);
    const student = await h.makeStudent();
    await h.enroll(student.id, group.id, { startDate: "2020-01-01" });

    const session = await h.api("post", "/api/v1/sessions", teacher.token).send({
      groupId: group.id,
      sessionDate: "2020-02-01",
      startTime: "09:00",
      endTime: "10:00",
    });
    await h.api("post", `/api/v1/sessions/${session.body.data.id}/attendance`, teacher.token).send({
      records: [{ studentId: student.id, status: "LATE" }],
    });

    const day = await h.api("get", `/api/v1/groups/${group.id}/attendance/day?date=2020-02-01`, teacher.token);
    expect(day.status).toBe(200);
    expect(day.body.data).toMatchObject({
      groupId: group.id,
      date: "2020-02-01",
      students: [{ id: student.id, currentGroup: { startDate: "2020-01-01" } }],
      sessions: [{
        id: session.body.data.id,
        records: [{ studentId: student.id, status: "LATE" }],
      }],
    });

    const stats = await h.api("get", "/api/v1/attendance/stats?from=2020-02-01&to=2020-02-01", teacher.token);
    expect(stats.status).toBe(200);
    expect(stats.body.data.items).toMatchObject([{
      groupId: group.id,
      date: "2020-02-01",
      totalSessions: 1,
      totalRecords: 1,
      late: 1,
      attended: 1,
      eligible: 1,
      attendanceRate: 100,
    }]);

    const outsideScope = await h.api(
      "get",
      `/api/v1/attendance/stats?from=2020-02-01&to=2020-02-01&groupIds=${otherGroup.id}`,
      teacher.token,
    );
    expect(outsideScope.status).toBe(404);
    expect((await h.api("get", `/api/v1/groups/${otherGroup.id}/attendance/day?date=2020-02-01`, teacher.token)).status).toBe(404);
  });
});
