import { eq } from "drizzle-orm";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { env } from "../../src/config/env";
import { auditLogs } from "../../src/db/schema";
import { createPaymentRepository } from "../../src/modules/payments/payments.repository";
import { createHarness, type Harness } from "../helpers/harness";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

const paymentPayload = (studentId: number, overrides: Record<string, unknown> = {}) => ({
  studentId,
  amountMinor: 150000,
  paymentDate: "2020-11-01",
  periodStart: "2020-11-01",
  periodEnd: "2020-11-30",
  ...overrides,
});

describe("payments", () => {
  it("records, lists, filters and retrieves payments", async () => {
    const s1 = await h.makeStudent();
    const s2 = await h.makeStudent();
    const me = await h.api("get", "/api/v1/auth/me");
    const adminId = me.body.data.id as number;

    const p1 = await h.api("post", "/api/v1/payments").send(paymentPayload(s1.id));
    expect(p1.status).toBe(201);
    expect(p1.body.data).toMatchObject({
      studentId: s1.id,
      amountMinor: 150000,
      currency: env.PAYMENT_CURRENCY,
      paymentDate: "2020-11-01",
      periodStart: "2020-11-01",
      periodEnd: "2020-11-30",
      notes: null,
      recordedBy: adminId,
      student: { id: s1.id, firstName: "Student1", lastName: "Test" },
    });
    expect(p1.body.data.id).toBeGreaterThan(0);
    expect(p1.body.data.createdAt).toEqual(expect.any(String));

    const p2 = await h.api("post", "/api/v1/payments").send(
      paymentPayload(s1.id, {
        amountMinor: 200000,
        paymentDate: "2020-12-05",
        periodStart: "2020-12-01",
        periodEnd: "2020-12-31",
        notes: "December payment",
      }),
    );
    expect(p2.status).toBe(201);
    expect(p2.body.data.notes).toBe("December payment");

    const p3 = await h.api("post", "/api/v1/payments").send(
      paymentPayload(s2.id, { amountMinor: 50000, paymentDate: "2020-11-15" }),
    );
    expect(p3.status).toBe(201);

    // Default pagination, newest payment date first.
    const all = await h.api("get", "/api/v1/payments");
    expect(all.status).toBe(200);
    expect(all.body.data.total).toBe(3);
    expect(all.body.data.items.map((item: { id: number }) => item.id)).toEqual([
      p2.body.data.id,
      p3.body.data.id,
      p1.body.data.id,
    ]);

    // Filters.
    const byStudent = await h.api("get", `/api/v1/payments?studentId=${s1.id}`);
    expect(byStudent.body.data.total).toBe(2);
    expect(byStudent.body.data.items.map((item: { id: number }) => item.id)).toEqual([
      p2.body.data.id,
      p1.body.data.id,
    ]);

    const byDate = await h.api(
      "get",
      "/api/v1/payments?from=2020-11-01&to=2020-11-30",
    );
    expect(byDate.body.data.total).toBe(2);
    expect(byDate.body.data.items.map((item: { id: number }) => item.id)).toEqual([
      p3.body.data.id,
      p1.body.data.id,
    ]);

    const paged = await h.api("get", "/api/v1/payments?page=1&limit=2");
    expect(paged.body.data).toMatchObject({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });
    expect(paged.body.data.items).toHaveLength(2);

    // Get by id.
    const fetched = await h.api("get", `/api/v1/payments/${p1.body.data.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.data).toEqual(p1.body.data);

    const missing = await h.api("get", "/api/v1/payments/999999");
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("PAYMENT_NOT_FOUND");

    // Student history.
    const history = await h.api("get", `/api/v1/students/${s1.id}/payments`);
    expect(history.status).toBe(200);
    expect(history.body.data.total).toBe(2);
    expect(history.body.data.items[0].id).toBe(p2.body.data.id);

    const historyFiltered = await h.api(
      "get",
      `/api/v1/students/${s1.id}/payments?from=2020-12-01&to=2020-12-31`,
    );
    expect(historyFiltered.body.data.total).toBe(1);
    expect(historyFiltered.body.data.items[0].id).toBe(p2.body.data.id);

    const unknownStudent = await h.api("get", "/api/v1/students/999999/payments");
    expect(unknownStudent.status).toBe(404);
    expect(unknownStudent.body.error.code).toBe("STUDENT_NOT_FOUND");

    // Audit log entry.
    const audit = h.ctx.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, p1.body.data.id))
      .all()
      .find(
        (row) =>
          row.entityType === "payment" && row.action === "PAYMENT_CREATED",
      );
    expect(audit).toBeDefined();
    expect(JSON.parse(audit!.details!)).toMatchObject({
      studentId: s1.id,
      amountMinor: 150000,
      currency: env.PAYMENT_CURRENCY,
    });

    // Income calculation uses payment dates and integer minor units.
    const repo = createPaymentRepository(h.ctx.db);
    expect(repo.sumMinor({ from: "2020-11-01", to: "2020-11-30" })).toBe(200000);
    expect(repo.sumMinor({ from: "2020-11-01", to: "2020-12-31" })).toBe(400000);
  });

  it("is administrator-only and requires authentication", async () => {
    const teacher = await h.makeTeacher();
    const student = await h.makeStudent();
    const created = await h.api("post", "/api/v1/payments").send(
      paymentPayload(student.id),
    );
    expect(created.status).toBe(201);

    expect(
      (
        await h.api("post", "/api/v1/payments", teacher.token).send(
          paymentPayload(student.id),
        )
      ).status,
    ).toBe(403);
    expect((await h.api("get", "/api/v1/payments", teacher.token)).status).toBe(403);
    expect(
      (
        await h.api(
          "get",
          `/api/v1/payments/${created.body.data.id}`,
          teacher.token,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await h.api(
          "get",
          `/api/v1/students/${student.id}/payments`,
          teacher.token,
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await request(h.ctx.app)
          .post("/api/v1/payments")
          .send(paymentPayload(student.id))
      ).status,
    ).toBe(401);
    expect((await request(h.ctx.app).get("/api/v1/payments")).status).toBe(401);
    expect(
      (
        await request(h.ctx.app).get(
          `/api/v1/payments/${created.body.data.id}`,
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await request(h.ctx.app).get(
          `/api/v1/students/${student.id}/payments`,
        )
      ).status,
    ).toBe(401);
  });

  it("validates payment data and preserves immutability", async () => {
    const student = await h.makeStudent();

    const unknown = await h.api("post", "/api/v1/payments").send(
      paymentPayload(999999),
    );
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe("STUDENT_NOT_FOUND");

    for (const amountMinor of [0, -1, 1.5]) {
      const res = await h.api("post", "/api/v1/payments").send(
        paymentPayload(student.id, { amountMinor }),
      );
      expect(res.status).toBe(400);
    }

    const reversedPeriod = await h.api("post", "/api/v1/payments").send(
      paymentPayload(student.id, {
        periodStart: "2020-12-01",
        periodEnd: "2020-11-01",
      }),
    );
    expect(reversedPeriod.status).toBe(400);

    const futurePayment = await h.api("post", "/api/v1/payments").send(
      paymentPayload(student.id, { paymentDate: "2999-01-01" }),
    );
    expect(futurePayment.status).toBe(400);

    // A future covered period is allowed; the payment itself is recorded today.
    const futurePeriod = await h.api("post", "/api/v1/payments").send(
      paymentPayload(student.id, {
        periodStart: "2020-12-01",
        periodEnd: "2999-12-31",
      }),
    );
    expect(futurePeriod.status).toBe(201);

    const badCurrency = await h.api("post", "/api/v1/payments").send(
      paymentPayload(student.id, { currency: "usd" }),
    );
    expect(badCurrency.status).toBe(400);

    const otherCurrency = env.PAYMENT_CURRENCY === "DZD" ? "USD" : "DZD";
    const unsupportedCurrency = await h.api("post", "/api/v1/payments").send(
      paymentPayload(student.id, { currency: otherCurrency }),
    );
    expect(unsupportedCurrency.status).toBe(422);
    expect(unsupportedCurrency.body.error.code).toBe("CURRENCY_NOT_SUPPORTED");

    const longNotes = await h.api("post", "/api/v1/payments").send(
      paymentPayload(student.id, { notes: "x".repeat(1001) }),
    );
    expect(longNotes.status).toBe(400);

    const unknownField = await h.api("post", "/api/v1/payments").send(
      paymentPayload(student.id, { amount: 150000 }),
    );
    expect(unknownField.status).toBe(400);

    const badFilter = await h.api("get", "/api/v1/payments?studentId=abc");
    expect(badFilter.status).toBe(400);

    const badDateFilter = await h.api("get", "/api/v1/payments?from=2020-13-01");
    expect(badDateFilter.status).toBe(400);

    // No update or delete endpoints are exposed.
    const paymentId = futurePeriod.body.data.id as number;
    expect(
      (
        await h.api("patch", `/api/v1/payments/${paymentId}`).send({
          amountMinor: 1,
        })
      ).status,
    ).toBe(404);
    expect((await h.api("delete", `/api/v1/payments/${paymentId}`)).status).toBe(
      404,
    );
  });
});
