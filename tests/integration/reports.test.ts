import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { env } from "../../src/config/env";
import { closePdfBrowser } from "../../src/modules/reports/reports.pdf";
import { todayDate } from "../../src/shared/utils/date";
import { createHarness, type Harness } from "../helpers/harness";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

afterAll(async () => {
  await closePdfBrowser();
});

const memorization = (
  groupId: number,
  studentId: number,
  overrides: Record<string, unknown> = {},
) => ({
  studentId,
  groupId,
  type: "NEW",
  startSurahNumber: 1,
  startVerse: 1,
  endSurahNumber: 1,
  endVerse: 7,
  sessionDate: "2020-11-02",
  ...overrides,
});

const payment = (studentId: number, overrides: Record<string, unknown> = {}) => ({
  studentId,
  amountMinor: 150000,
  paymentDate: "2020-11-01",
  periodStart: "2020-11-01",
  periodEnd: "2020-11-30",
  ...overrides,
});

async function setupGroups() {
  const t1 = await h.makeTeacher();
  const t2 = await h.makeTeacher();
  const g1 = await h.makeGroup();
  const g2 = await h.makeGroup();
  await h.assignTeacher(g1.id, t1.id);
  await h.assignTeacher(g2.id, t2.id);

  const s1 = await h.makeStudent();
  const s2 = await h.makeStudent();
  const s3 = await h.makeStudent();
  await h.enroll(s1.id, g1.id, { startDate: "2020-01-01" });
  await h.enroll(s2.id, g1.id, { startDate: "2020-01-01" });
  await h.enroll(s3.id, g2.id, { startDate: "2020-01-01" });

  return { t1, t2, g1, g2, s1, s2, s3 };
}

async function addSession(
  groupId: number,
  sessionDate: string,
  records: Array<{ studentId: number; status: string }>,
) {
  const session = await h.api("post", "/api/v1/sessions").send({
    groupId,
    sessionDate,
    startTime: "09:00",
    endTime: "10:00",
  });
  expect(session.status).toBe(201);

  const attendance = await h.api(
    "post",
    `/api/v1/sessions/${session.body.data.id}/attendance`,
  ).send({ records });
  expect(attendance.status).toBe(201);
  return session.body.data as { id: number };
}

const binaryParser = (
  res: NodeJS.ReadableStream,
  callback: (error: Error | null, body?: Buffer) => void,
) => {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  res.on("end", () => callback(null, Buffer.concat(chunks)));
};

describe("reports", () => {
  it("reports memorization totals and enforces teacher scope", async () => {
    const { t1, t2, g1, g2, s1, s2, s3 } = await setupGroups();

    const created = [
      await h.api("post", "/api/v1/memorization").send(
        memorization(g1.id, s1.id, { sessionDate: "2020-11-02" }),
      ),
      await h.api("post", "/api/v1/memorization").send(
        memorization(g1.id, s1.id, {
          type: "REVISION",
          startSurahNumber: 2,
          startVerse: 1,
          endSurahNumber: 2,
          endVerse: 10,
          sessionDate: "2020-11-03",
        }),
      ),
      await h.api("post", "/api/v1/memorization").send(
        memorization(g1.id, s2.id, { sessionDate: "2020-11-04" }),
      ),
      await h.api("post", "/api/v1/memorization").send(
        memorization(g1.id, s1.id, { sessionDate: "2020-10-31" }),
      ),
      await h.api("post", "/api/v1/memorization").send(
        memorization(g2.id, s3.id, { sessionDate: "2020-11-05" }),
      ),
    ];
    expect(created.every((res) => res.status === 201)).toBe(true);

    const admin = await h.api(
      "get",
      "/api/v1/reports/memorization?year=2020&month=11",
    );
    expect(admin.status).toBe(200);
    expect(admin.body.data).toEqual({
      totalNewSessions: 3,
      totalRevisionSessions: 1,
      totalRecordedVerses: 31,
      period: { month: 11, year: 2020 },
    });

    const byGroup = await h.api(
      "get",
      `/api/v1/reports/memorization?year=2020&month=11&groupId=${g1.id}`,
    );
    expect(byGroup.body.data).toMatchObject({
      totalNewSessions: 2,
      totalRevisionSessions: 1,
      totalRecordedVerses: 24,
    });

    const byStudent = await h.api(
      "get",
      `/api/v1/reports/memorization?year=2020&month=11&studentId=${s1.id}`,
    );
    expect(byStudent.body.data).toMatchObject({
      totalNewSessions: 1,
      totalRevisionSessions: 1,
      totalRecordedVerses: 17,
    });

    const teacher1 = await h.api(
      "get",
      "/api/v1/reports/memorization?year=2020&month=11",
      t1.token,
    );
    expect(teacher1.status).toBe(200);
    expect(teacher1.body.data).toMatchObject({
      totalNewSessions: 2,
      totalRevisionSessions: 1,
      totalRecordedVerses: 24,
    });

    const teacher2 = await h.api(
      "get",
      "/api/v1/reports/memorization?year=2020&month=11",
      t2.token,
    );
    expect(teacher2.body.data).toMatchObject({
      totalNewSessions: 1,
      totalRevisionSessions: 0,
      totalRecordedVerses: 7,
    });

    const hiddenGroup = await h.api(
      "get",
      `/api/v1/reports/memorization?year=2020&month=11&groupId=${g1.id}`,
      t2.token,
    );
    expect(hiddenGroup.status).toBe(404);
    expect(hiddenGroup.body.error.code).toBe("GROUP_NOT_FOUND");

    const hiddenStudent = await h.api(
      "get",
      `/api/v1/reports/memorization?year=2020&month=11&studentId=${s1.id}`,
      t2.token,
    );
    expect(hiddenStudent.status).toBe(404);
    expect(hiddenStudent.body.error.code).toBe("STUDENT_NOT_FOUND");

    expect(
      (
        await h.api(
          "get",
          "/api/v1/reports/memorization?year=2020&month=11&groupId=999999",
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await h.api(
          "get",
          "/api/v1/reports/memorization?year=2020&month=11&studentId=999999",
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await h.api(
          "get",
          "/api/v1/reports/memorization?year=2020&month=13",
        )
      ).status,
    ).toBe(400);

    expect(
      (await request(h.ctx.app).get("/api/v1/reports/memorization")).status,
    ).toBe(401);
  });

  it("reports attendance totals, rates and teacher scope", async () => {
    const { t1, t2, g1, g2, s1, s2, s3 } = await setupGroups();

    await addSession(g1.id, "2020-11-02", [
      { studentId: s1.id, status: "PRESENT" },
      { studentId: s2.id, status: "ABSENT" },
    ]);
    await addSession(g1.id, "2020-11-03", [
      { studentId: s1.id, status: "LATE" },
      { studentId: s2.id, status: "EXCUSED" },
    ]);
    await addSession(g2.id, "2020-11-04", [
      { studentId: s3.id, status: "PRESENT" },
    ]);
    await addSession(g1.id, "2020-10-31", [
      { studentId: s1.id, status: "PRESENT" },
      { studentId: s2.id, status: "PRESENT" },
    ]);

    const admin = await h.api(
      "get",
      "/api/v1/reports/attendance?year=2020&month=11",
    );
    expect(admin.status).toBe(200);
    expect(admin.body.data).toEqual({
      totalSessions: 3,
      present: 2,
      absent: 1,
      late: 1,
      excused: 1,
      attendanceRate: 75,
    });

    const byGroup = await h.api(
      "get",
      `/api/v1/reports/attendance?year=2020&month=11&groupId=${g1.id}`,
    );
    expect(byGroup.body.data).toEqual({
      totalSessions: 2,
      present: 1,
      absent: 1,
      late: 1,
      excused: 1,
      attendanceRate: 66.67,
    });

    const byStudent = await h.api(
      "get",
      `/api/v1/reports/attendance?year=2020&month=11&studentId=${s1.id}`,
    );
    expect(byStudent.body.data).toEqual({
      totalSessions: 2,
      present: 1,
      absent: 0,
      late: 1,
      excused: 0,
      attendanceRate: 100,
    });

    const teacher1 = await h.api(
      "get",
      "/api/v1/reports/attendance?year=2020&month=11",
      t1.token,
    );
    expect(teacher1.body.data).toEqual({
      totalSessions: 2,
      present: 1,
      absent: 1,
      late: 1,
      excused: 1,
      attendanceRate: 66.67,
    });

    const teacher2 = await h.api(
      "get",
      "/api/v1/reports/attendance?year=2020&month=11",
      t2.token,
    );
    expect(teacher2.body.data).toEqual({
      totalSessions: 1,
      present: 1,
      absent: 0,
      late: 0,
      excused: 0,
      attendanceRate: 100,
    });

    const hiddenGroup = await h.api(
      "get",
      `/api/v1/reports/attendance?year=2020&month=11&groupId=${g1.id}`,
      t2.token,
    );
    expect(hiddenGroup.status).toBe(404);

    const hiddenStudent = await h.api(
      "get",
      `/api/v1/reports/attendance?year=2020&month=11&studentId=${s1.id}`,
      t2.token,
    );
    expect(hiddenStudent.status).toBe(404);

    expect(
      (
        await h.api(
          "get",
          "/api/v1/reports/attendance?year=2020&month=13",
        )
      ).status,
    ).toBe(400);
    expect(
      (await request(h.ctx.app).get("/api/v1/reports/attendance")).status,
    ).toBe(401);
  });

  it("reports monthly and yearly income for administrators only", async () => {
    const { s1, s2 } = await setupGroups();

    const payments = [
      await h.api("post", "/api/v1/payments").send(
        payment(s1.id, { amountMinor: 150000, paymentDate: "2020-11-01" }),
      ),
      await h.api("post", "/api/v1/payments").send(
        payment(s2.id, { amountMinor: 50000, paymentDate: "2020-11-15" }),
      ),
      await h.api("post", "/api/v1/payments").send(
        payment(s1.id, { amountMinor: 100000, paymentDate: "2020-10-01" }),
      ),
      await h.api("post", "/api/v1/payments").send(
        payment(s1.id, { amountMinor: 200000, paymentDate: "2020-12-01" }),
      ),
      await h.api("post", "/api/v1/payments").send(
        payment(s1.id, { amountMinor: 999999, paymentDate: "2019-12-01" }),
      ),
    ];
    expect(payments.every((res) => res.status === 201)).toBe(true);

    const yearly = await h.api("get", "/api/v1/reports/income?year=2020");
    expect(yearly.status).toBe(200);
    expect(yearly.body.data).toEqual({
      year: 2020,
      totalIncomeMinor: 500000,
      currency: env.PAYMENT_CURRENCY,
      monthlyBreakdown: [
        { month: 10, amountMinor: 100000 },
        { month: 11, amountMinor: 200000 },
        { month: 12, amountMinor: 200000 },
      ],
    });

    const monthly = await h.api(
      "get",
      "/api/v1/reports/income?year=2020&month=11",
    );
    expect(monthly.body.data).toEqual({
      year: 2020,
      totalIncomeMinor: 200000,
      currency: env.PAYMENT_CURRENCY,
      monthlyBreakdown: [{ month: 11, amountMinor: 200000 }],
    });

    const empty = await h.api("get", "/api/v1/reports/income?year=2021");
    expect(empty.body.data).toEqual({
      year: 2021,
      totalIncomeMinor: 0,
      currency: env.PAYMENT_CURRENCY,
      monthlyBreakdown: [],
    });

    const teacher = await h.makeTeacher();
    expect(
      (await h.api("get", "/api/v1/reports/income?year=2020", teacher.token)).status,
    ).toBe(403);
    expect(
      (
        await h.api(
          "get",
          "/api/v1/reports/income/export?year=2020&format=csv",
          teacher.token,
        )
      ).status,
    ).toBe(403);

    expect(
      (await h.api("get", "/api/v1/reports/income?year=1800")).status,
    ).toBe(400);
    expect(
      (await h.api("get", "/api/v1/reports/income?year=2020&month=13")).status,
    ).toBe(400);
    expect(
      (await request(h.ctx.app).get("/api/v1/reports/income?year=2020")).status,
    ).toBe(401);
  });

  it("builds administrator and teacher dashboards", async () => {
    const t1 = await h.makeTeacher();
    const t2 = await h.makeTeacher();
    const t3 = await h.makeTeacher();
    const g1 = await h.makeGroup();
    const g2 = await h.makeGroup();
    const g3 = await h.makeGroup();
    await h.assignTeacher(g1.id, t1.id);
    await h.assignTeacher(g2.id, t2.id);

    const s1 = await h.makeStudent();
    const s2 = await h.makeStudent();
    const s3 = await h.makeStudent();
    const s4 = await h.makeStudent();
    const s5 = await h.makeStudent();
    await h.enroll(s1.id, g1.id, { startDate: "2020-01-01" });
    await h.enroll(s2.id, g1.id, { startDate: "2020-01-01" });
    await h.enroll(s3.id, g2.id, { startDate: "2020-01-01" });

    expect(
      (await h.api("patch", `/api/v1/teachers/${t3.id}/deactivate`)).status,
    ).toBe(200);
    expect(
      (await h.api("patch", `/api/v1/groups/${g3.id}/deactivate`)).status,
    ).toBe(200);
    expect(
      (await h.api("patch", `/api/v1/students/${s5.id}/archive`)).status,
    ).toBe(200);

    const today = todayDate();
    await addSession(g1.id, today, [
      { studentId: s1.id, status: "PRESENT" },
      { studentId: s2.id, status: "ABSENT" },
    ]);

    expect(
      (
        await h.api("post", "/api/v1/memorization").send(
          memorization(g1.id, s1.id, { sessionDate: today }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await h.api("post", "/api/v1/memorization").send(
          memorization(g1.id, s2.id, {
            type: "REVISION",
            sessionDate: today,
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await h.api("post", "/api/v1/payments").send(
          payment(s1.id, { amountMinor: 150000, paymentDate: today }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await h.api("post", "/api/v1/payments").send(
          payment(s2.id, { amountMinor: 50000, paymentDate: today }),
        )
      ).status,
    ).toBe(201);

    const admin = await h.api("get", "/api/v1/reports/dashboard");
    expect(admin.status).toBe(200);
    expect(admin.body.data).toEqual({
      totalStudents: 4,
      totalTeachers: 2,
      totalGroups: 2,
      monthlyIncomeMinor: 200000,
      attendanceRate: 50,
      memorizationSessionsThisMonth: 2,
    });

    const teacher1 = await h.api(
      "get",
      "/api/v1/reports/dashboard",
      t1.token,
    );
    expect(teacher1.status).toBe(200);
    expect(teacher1.body.data).toEqual({
      totalStudents: 2,
      totalGroups: 1,
      attendanceRate: 50,
      memorizationSessionsThisMonth: 2,
    });
    expect(teacher1.body.data).not.toHaveProperty("totalTeachers");
    expect(teacher1.body.data).not.toHaveProperty("monthlyIncomeMinor");

    const teacher2 = await h.api(
      "get",
      "/api/v1/reports/dashboard",
      t2.token,
    );
    expect(teacher2.status).toBe(200);
    expect(teacher2.body.data).toEqual({
      totalStudents: 1,
      totalGroups: 1,
      attendanceRate: 0,
      memorizationSessionsThisMonth: 0,
    });

    expect(
      (await request(h.ctx.app).get("/api/v1/reports/dashboard")).status,
    ).toBe(401);
  });

  it("exports reports as CSV and PDF with detailed tables and matching data", async () => {
    const { t1, g1, s1, s2 } = await setupGroups();

    expect(
      (
        await h.api("post", "/api/v1/memorization").send(
          memorization(g1.id, s1.id, {
            sessionDate: "2020-11-02",
            evaluation: 4,
          }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await h.api("post", "/api/v1/memorization").send(
          memorization(g1.id, s2.id, {
            type: "REVISION",
            startSurahNumber: 2,
            startVerse: 1,
            endSurahNumber: 2,
            endVerse: 10,
            sessionDate: "2020-11-03",
            evaluation: 5,
          }),
        )
      ).status,
    ).toBe(201);
    await addSession(g1.id, "2020-11-02", [
      { studentId: s1.id, status: "PRESENT" },
      { studentId: s2.id, status: "ABSENT" },
    ]);
    expect(
      (
        await h.api("post", "/api/v1/payments").send(
          payment(s1.id, { amountMinor: 150000, paymentDate: "2020-11-01" }),
        )
      ).status,
    ).toBe(201);
    expect(
      (
        await h.api("post", "/api/v1/payments").send(
          payment(s2.id, { amountMinor: 50000, paymentDate: "2020-11-15" }),
        )
      ).status,
    ).toBe(201);

    const memoCsv = await h.api(
      "get",
      "/api/v1/reports/memorization/export?year=2020&month=11&format=csv",
    );
    expect(memoCsv.status).toBe(200);
    expect(memoCsv.headers["content-type"]).toContain("text/csv");
    expect(memoCsv.headers["content-disposition"]).toContain(
      "memorization-report-2020-11.csv",
    );
    expect(memoCsv.headers["content-disposition"]).toContain("filename*=UTF-8''");
    const encodedFilename = memoCsv.headers["content-disposition"].match(
      /filename\*=UTF-8''([^;]+)/,
    )?.[1];
    expect(decodeURIComponent(encodedFilename ?? "")).toBe("تقرير-الحفظ-2020-11.csv");
    expect(memoCsv.text.startsWith("\uFEFF")).toBe(true);
    expect(memoCsv.text).toContain("البيان,القيمة");
    expect(memoCsv.text).toContain("عدد الطلاب,2");
    expect(memoCsv.text).toContain("جلسات الحفظ الجديد,1");
    expect(memoCsv.text).toContain("جلسات المراجعة,1");
    expect(memoCsv.text).toContain("إجمالي الآيات المسجلة,17");
    expect(memoCsv.text).toContain("متوسط التقييم,4.5");
    expect(memoCsv.text).toContain("ملخص حسب الطالب");
    expect(memoCsv.text).toContain(
      "الطالب,المجموعة,حفظ جديد,مراجعة,الإجمالي,الآيات,متوسط التقييم",
    );
    expect(memoCsv.text).toContain("تفاصيل الجلسات");
    expect(memoCsv.text).toContain(
      "التاريخ,الطالب,المجموعة,النوع,نطاق السور,الآيات,التقييم",
    );
    expect(memoCsv.text).toContain(
      `2020-11-02,${String(s1.firstName)} ${String(s1.lastName)},${String(g1.name)},جديد,1:1-1:7,7,4`,
    );

    const memoPdf = await h.api(
      "get",
      "/api/v1/reports/memorization/export?year=2020&month=11&format=pdf",
    )
      .buffer(true)
      .parse(binaryParser);
    expect(memoPdf.status).toBe(200);
    expect(memoPdf.headers["content-type"]).toContain("application/pdf");
    expect(memoPdf.headers["content-disposition"]).toContain(
      "memorization-report-2020-11.pdf",
    );
    expect(Buffer.isBuffer(memoPdf.body)).toBe(true);
    expect((memoPdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");
    const pdfFontNames = (memoPdf.body as Buffer).toString("latin1");
    expect(pdfFontNames).toContain("Amiri");

    const attendanceCsv = await h.api(
      "get",
      "/api/v1/reports/attendance/export?year=2020&month=11&format=csv",
      t1.token,
    );
    expect(attendanceCsv.status).toBe(200);
    expect(attendanceCsv.headers["content-type"]).toContain("text/csv");
    expect(attendanceCsv.headers["content-disposition"]).toContain(
      "attendance-report-2020-11.csv",
    );
    expect(attendanceCsv.text).toContain("إجمالي الجلسات,1");
    expect(attendanceCsv.text).toContain("نسبة الحضور,50%");
    expect(attendanceCsv.text).toContain("ملخص حسب الطالب");
    expect(attendanceCsv.text).toContain(
      "الطالب,المجموعة,الجلسات,حاضر,غائب,متأخر,بعذر,إجمالي الحضور,النسبة",
    );
    expect(attendanceCsv.text).toContain(
      `${String(s1.firstName)} ${String(s1.lastName)},${String(g1.name)},1,1,0,0,0,1,100%`,
    );
    expect(attendanceCsv.text).toContain(
      `${String(s2.firstName)} ${String(s2.lastName)},${String(g1.name)},1,0,1,0,0,0,0%`,
    );

    const incomeCsv = await h.api(
      "get",
      "/api/v1/reports/income/export?year=2020&month=11&format=csv",
    );
    expect(incomeCsv.status).toBe(200);
    expect(incomeCsv.headers["content-disposition"]).toContain(
      "income-report-2020-11.csv",
    );
    expect(incomeCsv.text).toContain(
      `إجمالي الإيرادات (${env.PAYMENT_CURRENCY}),2000`,
    );
    expect(incomeCsv.text).toContain("عدد الدفعات,2");
    expect(incomeCsv.text).toContain("عدد الطلاب الذين سددوا,2");
    expect(incomeCsv.text).toContain("التفصيل الشهري");
    expect(incomeCsv.text).toContain("2020-11,2,2000,100%");
    expect(incomeCsv.text).toContain("التفصيل حسب الطالب");
    expect(incomeCsv.text).toContain(
      `الطالب,المجموعة,عدد الدفعات,الإجمالي (${env.PAYMENT_CURRENCY}),آخر دفعة`,
    );
    expect(incomeCsv.text).toContain(
      `${String(s1.firstName)} ${String(s1.lastName)},${String(g1.name)},1,1500,2020-11-01`,
    );
    expect(incomeCsv.text).toContain(
      `${String(s2.firstName)} ${String(s2.lastName)},${String(g1.name)},1,500,2020-11-15`,
    );

    const incomePdf = await h.api(
      "get",
      "/api/v1/reports/income/export?year=2020&format=pdf",
    )
      .buffer(true)
      .parse(binaryParser);
    expect(incomePdf.status).toBe(200);
    expect(incomePdf.headers["content-type"]).toContain("application/pdf");
    expect((incomePdf.body as Buffer).subarray(0, 4).toString()).toBe("%PDF");

    expect(
      (
        await h.api(
          "get",
          "/api/v1/reports/memorization/export?format=xml",
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await request(h.ctx.app).get(
          "/api/v1/reports/attendance/export?format=csv",
        )
      ).status,
    ).toBe(401);
  });
});
