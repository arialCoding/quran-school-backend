import { and, count, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { DbExecutor } from "../../config/database";
import {
  attendanceRecords,
  enrollments,
  groups,
  memorizationRecords,
  payments,
  sessions,
  students,
  teacherGroups,
  teachers,
  users,
} from "../../db/schema";
import type { AttendanceStatus } from "../attendance/attendance.repository";
import type { MemorizationRecordType } from "../memorization/memorization.repository";

export interface AttendanceStatusRow {
  sessionId: number;
  status: AttendanceStatus;
}

export interface MonthlyIncomeRow {
  month: number;
  paymentCount: number;
  amountMinor: number;
}

export interface MemorizationDetailRecord {
  studentId: number;
  firstName: string;
  lastName: string;
  groupId: number;
  groupName: string;
  type: MemorizationRecordType;
  startSurahNumber: number;
  startVerse: number;
  endSurahNumber: number;
  endVerse: number;
  evaluation: number | null;
  sessionDate: string;
}

export interface AttendanceDetailRecord {
  studentId: number;
  firstName: string;
  lastName: string;
  groupId: number;
  groupName: string;
  sessionId: number;
  sessionDate: string;
  status: AttendanceStatus;
}

export interface IncomeStudentRow {
  studentId: number;
  firstName: string;
  lastName: string;
  groupName: string | null;
  paymentCount: number;
  totalIncomeMinor: number;
  lastPaymentDate: string;
}

export function createReportsRepository(db: DbExecutor) {
  const teacherGroupsSubquery = (teacherId: number) =>
    db
      .select({ id: teacherGroups.groupId })
      .from(teacherGroups)
      .where(eq(teacherGroups.teacherId, teacherId));

  return {
    /** Non-archived students. For teachers, only students actively enrolled in their groups. */
    countStudents(teacherId?: number): number {
      if (teacherId === undefined) {
        return (
          db
            .select({ total: count() })
            .from(students)
            .where(eq(students.isArchived, false))
            .get()?.total ?? 0
        );
      }

      return (
        db
          .select({ total: sql<number>`count(distinct ${enrollments.studentId})` })
          .from(enrollments)
          .innerJoin(teacherGroups, eq(teacherGroups.groupId, enrollments.groupId))
          .innerJoin(students, eq(students.id, enrollments.studentId))
          .where(
            and(
              eq(enrollments.status, "ACTIVE"),
              eq(teacherGroups.teacherId, teacherId),
              eq(students.isArchived, false),
            ),
          )
          .get()?.total ?? 0
      );
    },

    /** Active teacher accounts (teacher profile + active user account). */
    countTeachers(): number {
      return (
        db
          .select({ total: count() })
          .from(teachers)
          .innerJoin(users, eq(teachers.userId, users.id))
          .where(eq(users.isActive, true))
          .get()?.total ?? 0
      );
    },

    /** Active groups for admins; all assigned groups for teachers. */
    countGroups(teacherId?: number): number {
      if (teacherId === undefined) {
        return (
          db
            .select({ total: count() })
            .from(groups)
            .where(eq(groups.isActive, true))
            .get()?.total ?? 0
        );
      }

      return (
        db
          .select({ total: count() })
          .from(teacherGroups)
          .where(eq(teacherGroups.teacherId, teacherId))
          .get()?.total ?? 0
      );
    },

    countMemorization(params: { from: string; to: string; teacherId?: number }): number {
      return (
        db
          .select({ total: count() })
          .from(memorizationRecords)
          .where(
            and(
              gte(memorizationRecords.sessionDate, params.from),
              lte(memorizationRecords.sessionDate, params.to),
              params.teacherId !== undefined
                ? inArray(
                    memorizationRecords.groupId,
                    teacherGroupsSubquery(params.teacherId),
                  )
                : undefined,
            ),
          )
          .get()?.total ?? 0
      );
    },

    attendanceStatuses(params: {
      from: string;
      to: string;
      groupId?: number;
      studentId?: number;
      teacherId?: number;
    }): AttendanceStatusRow[] {
      return db
        .select({
          sessionId: attendanceRecords.sessionId,
          status: attendanceRecords.status,
        })
        .from(attendanceRecords)
        .innerJoin(sessions, eq(attendanceRecords.sessionId, sessions.id))
        .where(
          and(
            gte(sessions.sessionDate, params.from),
            lte(sessions.sessionDate, params.to),
            params.groupId !== undefined ? eq(sessions.groupId, params.groupId) : undefined,
            params.studentId !== undefined
              ? eq(attendanceRecords.studentId, params.studentId)
              : undefined,
            params.teacherId !== undefined
              ? inArray(sessions.groupId, teacherGroupsSubquery(params.teacherId))
              : undefined,
          ),
        )
        .all();
    },

    memorizationDetails(params: {
      from: string;
      to: string;
      studentId?: number;
      groupId?: number;
      teacherId?: number;
    }): MemorizationDetailRecord[] {
      return db
        .select({
          studentId: memorizationRecords.studentId,
          firstName: students.firstName,
          lastName: students.lastName,
          groupId: memorizationRecords.groupId,
          groupName: groups.name,
          type: memorizationRecords.recordType,
          startSurahNumber: memorizationRecords.startSurahNumber,
          startVerse: memorizationRecords.startVerse,
          endSurahNumber: memorizationRecords.endSurahNumber,
          endVerse: memorizationRecords.endVerse,
          evaluation: memorizationRecords.evaluation,
          sessionDate: memorizationRecords.sessionDate,
        })
        .from(memorizationRecords)
        .innerJoin(students, eq(students.id, memorizationRecords.studentId))
        .innerJoin(groups, eq(groups.id, memorizationRecords.groupId))
        .where(
          and(
            gte(memorizationRecords.sessionDate, params.from),
            lte(memorizationRecords.sessionDate, params.to),
            params.studentId !== undefined
              ? eq(memorizationRecords.studentId, params.studentId)
              : undefined,
            params.groupId !== undefined
              ? eq(memorizationRecords.groupId, params.groupId)
              : undefined,
            params.teacherId !== undefined
              ? inArray(
                  memorizationRecords.groupId,
                  teacherGroupsSubquery(params.teacherId),
                )
              : undefined,
          ),
        )
        .orderBy(
          students.lastName,
          students.firstName,
          groups.name,
          memorizationRecords.sessionDate,
          memorizationRecords.id,
        )
        .all();
    },

    attendanceDetails(params: {
      from: string;
      to: string;
      groupId?: number;
      studentId?: number;
      teacherId?: number;
    }): AttendanceDetailRecord[] {
      return db
        .select({
          studentId: attendanceRecords.studentId,
          firstName: students.firstName,
          lastName: students.lastName,
          groupId: sessions.groupId,
          groupName: groups.name,
          sessionId: attendanceRecords.sessionId,
          sessionDate: sessions.sessionDate,
          status: attendanceRecords.status,
        })
        .from(attendanceRecords)
        .innerJoin(sessions, eq(attendanceRecords.sessionId, sessions.id))
        .innerJoin(students, eq(attendanceRecords.studentId, students.id))
        .innerJoin(groups, eq(groups.id, sessions.groupId))
        .where(
          and(
            gte(sessions.sessionDate, params.from),
            lte(sessions.sessionDate, params.to),
            params.groupId !== undefined ? eq(sessions.groupId, params.groupId) : undefined,
            params.studentId !== undefined
              ? eq(attendanceRecords.studentId, params.studentId)
              : undefined,
            params.teacherId !== undefined
              ? inArray(sessions.groupId, teacherGroupsSubquery(params.teacherId))
              : undefined,
          ),
        )
        .orderBy(
          students.lastName,
          students.firstName,
          groups.name,
          sessions.sessionDate,
          attendanceRecords.id,
        )
        .all();
    },

    incomeByStudent(params: { from: string; to: string }): IncomeStudentRow[] {
      return db
        .select({
          studentId: payments.studentId,
          firstName: students.firstName,
          lastName: students.lastName,
          groupName: groups.name,
          paymentCount: count(payments.id),
          totalIncomeMinor: sql<number>`coalesce(sum(${payments.amountMinor}), 0)`,
          lastPaymentDate: sql<string>`max(${payments.paymentDate})`,
        })
        .from(payments)
        .innerJoin(students, eq(students.id, payments.studentId))
        .leftJoin(
          enrollments,
          and(
            eq(enrollments.studentId, payments.studentId),
            eq(enrollments.status, "ACTIVE"),
          ),
        )
        .leftJoin(groups, eq(groups.id, enrollments.groupId))
        .where(
          and(
            gte(payments.paymentDate, params.from),
            lte(payments.paymentDate, params.to),
          ),
        )
        .groupBy(
          payments.studentId,
          students.firstName,
          students.lastName,
          groups.name,
        )
        .orderBy(students.lastName, students.firstName, payments.studentId)
        .all()
        .map((row) => ({
          studentId: row.studentId,
          firstName: row.firstName,
          lastName: row.lastName,
          groupName: row.groupName ?? null,
          paymentCount: Number(row.paymentCount),
          totalIncomeMinor: Number(row.totalIncomeMinor),
          lastPaymentDate: row.lastPaymentDate,
        }));
    },

    sumIncome(params: { from: string; to: string }): number {
      const row = db
        .select({
          total: sql<number>`coalesce(sum(${payments.amountMinor}), 0)`,
        })
        .from(payments)
        .where(
          and(
            gte(payments.paymentDate, params.from),
            lte(payments.paymentDate, params.to),
          ),
        )
        .get();
      return Number(row?.total ?? 0);
    },

    /** Only months that contain payments are returned, ordered by month. */
    incomeByMonth(params: { from: string; to: string }): MonthlyIncomeRow[] {
      const monthExpression = sql<number>`cast(substr(${payments.paymentDate}, 6, 2) as integer)`;

      return db
        .select({
          month: monthExpression,
          paymentCount: count(payments.id),
          amountMinor: sql<number>`coalesce(sum(${payments.amountMinor}), 0)`,
        })
        .from(payments)
        .where(
          and(
            gte(payments.paymentDate, params.from),
            lte(payments.paymentDate, params.to),
          ),
        )
        .groupBy(monthExpression)
        .orderBy(monthExpression)
        .all()
        .map((row) => ({
          month: Number(row.month),
          paymentCount: Number(row.paymentCount),
          amountMinor: Number(row.amountMinor),
        }));
    },
  };
}
