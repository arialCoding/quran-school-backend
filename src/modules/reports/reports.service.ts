import type { AppDatabase, DbExecutor } from "../../config/database";
import { env } from "../../config/env";
import { ForbiddenError, NotFoundError } from "../../shared/errors/AppError";
import { countVerses } from "../../shared/quran";
import type { AuthContext } from "../../shared/types/auth";
import type { AttendanceStatus } from "../attendance/attendance.repository";
import { createStudentRepository } from "../students/students.repository";
import { createGroupRepository } from "../groups/groups.repository";
import { createGroupAccess } from "../groups/groupAccess";
import { createStudentAccess } from "../students/studentAccess";
import { createTeacherRepository } from "../teachers/teachers.repository";
import { createSetupRepository } from "../setup/setup.repository";
import {
  createReportsRepository,
  type AttendanceDetailRecord,
  type MemorizationDetailRecord,
} from "./reports.repository";
import {
  currentMonthPeriod,
  monthPeriod,
  resolveMonthPeriod,
  yearPeriod,
} from "./reports.period";
import type {
  AttendanceReportQuery,
  IncomeReportQuery,
  MemorizationReportQuery,
} from "./reports.schemas";
import type {
  AttendanceExportData,
  AttendanceStudentRow,
  AttendanceSummary,
  IncomeExportData,
  MemorizationExportData,
  MemorizationStudentRow,
  MemorizationSummary,
} from "./reports.types";

const round2 = (value: number) => Math.round(value * 100) / 100;

interface AttendanceSummaryRow {
  sessionId: number;
  status: AttendanceStatus;
  studentId?: number;
}

function summarizeAttendance(rows: AttendanceSummaryRow[]): AttendanceSummary {
  const sessions = new Set<number>();
  let present = 0;
  let absent = 0;
  let late = 0;
  let excused = 0;
  const students = new Set<number>();

  for (const row of rows) {
    sessions.add(row.sessionId);
    if (row.studentId !== undefined) students.add(row.studentId);

    switch (row.status) {
      case "PRESENT":
        present += 1;
        break;
      case "ABSENT":
        absent += 1;
        break;
      case "LATE":
        late += 1;
        break;
      case "EXCUSED":
        excused += 1;
        break;
    }
  }

  // PRESENT and LATE count as attended. EXCUSED is excluded from the denominator.
  const attended = present + late;
  const eligible = present + late + absent;

  return {
    totalSessions: sessions.size,
    present,
    absent,
    late,
    excused,
    attendanceRate: eligible === 0 ? 0 : round2((attended / eligible) * 100),
    totalStudents: students.size,
  };
}

function aggregateMemorization(records: MemorizationDetailRecord[]): {
  students: MemorizationStudentRow[];
  summary: MemorizationSummary;
} {
  const byStudent = new Map<
    number,
    MemorizationStudentRow & { groupNames: Set<string>; evaluationTotal: number; evaluationCount: number }
  >();
  let totalNewSessions = 0;
  let totalRevisionSessions = 0;
  let totalRecordedVerses = 0;
  let evaluationTotal = 0;
  let evaluationCount = 0;

  for (const record of records) {
    const verses = countVerses(
      record.startSurahNumber,
      record.startVerse,
      record.endSurahNumber,
      record.endVerse,
    );
    totalRecordedVerses += verses;
    if (record.type === "NEW") totalNewSessions += 1;
    else totalRevisionSessions += 1;

    if (record.evaluation !== null) {
      evaluationTotal += record.evaluation;
      evaluationCount += 1;
    }

    let row = byStudent.get(record.studentId);
    if (!row) {
      row = {
        studentId: record.studentId,
        firstName: record.firstName,
        lastName: record.lastName,
        groupName: "",
        groupNames: new Set<string>(),
        newSessions: 0,
        revisionSessions: 0,
        totalSessions: 0,
        recordedVerses: 0,
        averageEvaluation: null,
        evaluationTotal: 0,
        evaluationCount: 0,
      };
      byStudent.set(record.studentId, row);
    }

    row.groupNames.add(record.groupName);
    row.totalSessions += 1;
    row.recordedVerses += verses;
    if (record.type === "NEW") row.newSessions += 1;
    else row.revisionSessions += 1;
    if (record.evaluation !== null) {
      row.evaluationTotal += record.evaluation;
      row.evaluationCount += 1;
    }
  }

  const students = [...byStudent.values()]
    .map(({ groupNames, evaluationTotal: rowTotal, evaluationCount: rowCount, ...row }) => ({
      ...row,
      groupName: [...groupNames].join(", "),
      averageEvaluation: rowCount === 0 ? null : round2(rowTotal / rowCount),
    }))
    .sort(
      (a, b) =>
        a.lastName.localeCompare(b.lastName) ||
        a.firstName.localeCompare(b.firstName) ||
        a.studentId - b.studentId,
    );

  return {
    students,
    summary: {
      totalNewSessions,
      totalRevisionSessions,
      totalRecordedVerses,
      totalStudents: students.length,
      averageEvaluation:
        evaluationCount === 0 ? null : round2(evaluationTotal / evaluationCount),
    },
  };
}

function aggregateAttendance(details: AttendanceDetailRecord[]): {
  students: AttendanceStudentRow[];
  summary: AttendanceSummary;
} {
  const byStudent = new Map<
    number,
    AttendanceStudentRow & { groupNames: Set<string>; sessionIds: Set<number> }
  >();

  for (const detail of details) {
    let row = byStudent.get(detail.studentId);
    if (!row) {
      row = {
        studentId: detail.studentId,
        firstName: detail.firstName,
        lastName: detail.lastName,
        groupName: "",
        groupNames: new Set<string>(),
        sessionIds: new Set<number>(),
        sessions: 0,
        present: 0,
        absent: 0,
        late: 0,
        excused: 0,
        attended: 0,
        attendanceRate: 0,
      };
      byStudent.set(detail.studentId, row);
    }

    row.groupNames.add(detail.groupName);
    row.sessionIds.add(detail.sessionId);
    if (detail.status === "PRESENT") row.present += 1;
    else if (detail.status === "ABSENT") row.absent += 1;
    else if (detail.status === "LATE") row.late += 1;
    else row.excused += 1;
  }

  const students = [...byStudent.values()]
    .map(({ groupNames, sessionIds, ...row }) => {
      const attended = row.present + row.late;
      const eligible = row.present + row.late + row.absent;
      return {
        ...row,
        groupName: [...groupNames].join(", "),
        sessions: sessionIds.size,
        attended,
        attendanceRate: eligible === 0 ? 0 : round2((attended / eligible) * 100),
      };
    })
    .sort(
      (a, b) =>
        a.lastName.localeCompare(b.lastName) ||
        a.firstName.localeCompare(b.firstName) ||
        a.studentId - b.studentId,
    );

  return {
    students,
    summary: summarizeAttendance(
      details.map((detail) => ({
        sessionId: detail.sessionId,
        studentId: detail.studentId,
        status: detail.status,
      })),
    ),
  };
}

export function createReportsService(db: AppDatabase) {
  const repos = (tx: DbExecutor) => ({
    reports: createReportsRepository(tx),
    students: createStudentRepository(tx),
    groups: createGroupRepository(tx),
    teachers: createTeacherRepository(tx),
    groupAccess: createGroupAccess(tx),
    studentAccess: createStudentAccess(tx),
    setup: createSetupRepository(tx),
  });
  type Repos = ReturnType<typeof repos>;

  const teacherIdFor = (r: Repos, auth: AuthContext): number | undefined => {
    if (auth.role === "ADMIN") return undefined;

    const teacher = r.teachers.findByUserId(auth.userId);
    if (!teacher) {
      throw new ForbiddenError("Teacher profile not found", "TEACHER_PROFILE_NOT_FOUND");
    }
    return teacher.id;
  };

  const assertReportScope = (
    r: Repos,
    auth: AuthContext,
    query: { groupId?: number; studentId?: number },
  ): void => {
    if (query.groupId !== undefined) {
      if (!r.groups.findById(query.groupId)) {
        throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
      }
      r.groupAccess.assertCanAccessGroup(auth, query.groupId);
    }

    if (query.studentId !== undefined) {
      if (!r.students.findById(query.studentId)) {
        throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
      }
      r.studentAccess.assertCanAccessStudent(auth, query.studentId);
    }
  };

  const scopeLabels = (
    r: Repos,
    query: { groupId?: number; studentId?: number },
  ): { groupName?: string; studentName?: string } => {
    const group =
      query.groupId !== undefined ? r.groups.findById(query.groupId) : undefined;
    const student =
      query.studentId !== undefined
        ? r.students.findById(query.studentId)
        : undefined;

    return {
      groupName: group?.name,
      studentName: student
        ? `${student.firstName} ${student.lastName}`
        : undefined,
    };
  };

  const loadMemorization = (
    r: Repos,
    auth: AuthContext,
    query: MemorizationReportQuery,
  ): MemorizationExportData => {
    const period = resolveMonthPeriod(query);
    assertReportScope(r, auth, query);
    const teacherId = teacherIdFor(r, auth);

    const records = r.reports.memorizationDetails({
      studentId: query.studentId,
      groupId: query.groupId,
      from: period.from,
      to: period.to,
      teacherId,
    });
    const { students, summary } = aggregateMemorization(records);

    return {
      period: { month: period.month, year: period.year },
      school: r.setup.findSchool() ?? undefined,
      groupId: query.groupId,
      studentId: query.studentId,
      ...scopeLabels(r, query),
      summary,
      students,
      records,
    };
  };

  const loadAttendance = (
    r: Repos,
    auth: AuthContext,
    query: AttendanceReportQuery,
  ): AttendanceExportData => {
    const period = resolveMonthPeriod(query);
    assertReportScope(r, auth, query);
    const teacherId = teacherIdFor(r, auth);

    const details = r.reports.attendanceDetails({
      from: period.from,
      to: period.to,
      groupId: query.groupId,
      studentId: query.studentId,
      teacherId,
    });
    const { students, summary } = aggregateAttendance(details);

    return {
      period: { month: period.month, year: period.year },
      school: r.setup.findSchool() ?? undefined,
      groupId: query.groupId,
      studentId: query.studentId,
      ...scopeLabels(r, query),
      summary,
      students,
    };
  };

  const loadIncome = (auth: AuthContext, query: IncomeReportQuery): IncomeExportData => {
    if (auth.role !== "ADMIN") {
      throw new ForbiddenError("Only administrators can view income reports");
    }

    const r = repos(db);
    const year = query.year ?? new Date().getFullYear();
    const period =
      query.month !== undefined ? monthPeriod(year, query.month) : yearPeriod(year);
    const monthly = r.reports.incomeByMonth(period);
    const students = r.reports.incomeByStudent(period);

    return {
      school: r.setup.findSchool() ?? undefined,
      summary: {
        year,
        month: query.month,
        totalIncomeMinor: monthly.reduce((sum, row) => sum + row.amountMinor, 0),
        currency: env.PAYMENT_CURRENCY,
        totalPayments: monthly.reduce((sum, row) => sum + row.paymentCount, 0),
        totalStudents: students.length,
      },
      monthly,
      students,
    };
  };

  return {
    dashboard(auth: AuthContext) {
      const r = repos(db);
      const period = currentMonthPeriod();
      const teacherId = teacherIdFor(r, auth);
      const attendance = summarizeAttendance(
        r.reports.attendanceStatuses({
          from: period.from,
          to: period.to,
          teacherId,
        }),
      );
      const memorizationSessionsThisMonth = r.reports.countMemorization({
        from: period.from,
        to: period.to,
        teacherId,
      });

      const base = {
        totalStudents: r.reports.countStudents(teacherId),
        totalGroups: r.reports.countGroups(teacherId),
        attendanceRate: attendance.attendanceRate,
        memorizationSessionsThisMonth,
      };

      if (auth.role === "TEACHER") return base;

      return {
        totalStudents: base.totalStudents,
        totalTeachers: r.reports.countTeachers(),
        totalGroups: base.totalGroups,
        monthlyIncomeMinor: r.reports.sumIncome({
          from: period.from,
          to: period.to,
        }),
        attendanceRate: base.attendanceRate,
        memorizationSessionsThisMonth: base.memorizationSessionsThisMonth,
      };
    },

    memorization(auth: AuthContext, query: MemorizationReportQuery) {
      const { period, summary } = loadMemorization(repos(db), auth, query);
      return {
        totalNewSessions: summary.totalNewSessions,
        totalRevisionSessions: summary.totalRevisionSessions,
        totalRecordedVerses: summary.totalRecordedVerses,
        period,
      };
    },

    attendance(auth: AuthContext, query: AttendanceReportQuery) {
      const { summary } = loadAttendance(repos(db), auth, query);
      return {
        totalSessions: summary.totalSessions,
        present: summary.present,
        absent: summary.absent,
        late: summary.late,
        excused: summary.excused,
        attendanceRate: summary.attendanceRate,
      };
    },

    income(auth: AuthContext, query: IncomeReportQuery) {
      const { summary, monthly } = loadIncome(auth, query);
      return {
        year: summary.year,
        totalIncomeMinor: summary.totalIncomeMinor,
        currency: summary.currency,
        monthlyBreakdown: monthly.map((row) => ({
          month: row.month,
          amountMinor: row.amountMinor,
        })),
      };
    },

    memorizationExport(auth: AuthContext, query: MemorizationReportQuery) {
      return loadMemorization(repos(db), auth, query);
    },

    attendanceExport(auth: AuthContext, query: AttendanceReportQuery) {
      return loadAttendance(repos(db), auth, query);
    },

    incomeExport(auth: AuthContext, query: IncomeReportQuery) {
      return loadIncome(auth, query);
    },
  };
}

export type ReportsService = ReturnType<typeof createReportsService>;
