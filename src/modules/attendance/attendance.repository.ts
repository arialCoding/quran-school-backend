import { and, count, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { DbExecutor } from "../../config/database";
import {
  attendanceRecords,
  groups,
  sessions,
  students,
  teacherGroups,
} from "../../db/schema";

export type NewAttendanceRecord = typeof attendanceRecords.$inferInsert;
export type AttendanceUpdate = Partial<Pick<NewAttendanceRecord, "status" | "notes">>;
export type AttendanceStatus = "PRESENT" | "ABSENT" | "LATE" | "EXCUSED";

export interface AttendanceRecordView {
  id: number;
  sessionId: number;
  studentId: number;
  groupId: number;
  studentName: string;
  status: AttendanceStatus;
  notes: string | null;
}

export interface StudentAttendanceView {
  id: number;
  sessionId: number;
  groupId: number;
  groupName: string;
  sessionDate: string;
  startTime: string | null;
  endTime: string | null;
  status: AttendanceStatus;
  notes: string | null;
}

export interface OverviewAttendanceView extends StudentAttendanceView {
  studentId: number;
}

export interface AttendanceStatusRow {
  sessionId: number;
  status: AttendanceStatus;
}

interface RecordRow {
  id: number;
  sessionId: number;
  studentId: number;
  groupId: number;
  firstName: string;
  lastName: string;
  status: AttendanceStatus;
  notes: string | null;
}

const recordColumns = {
  id: attendanceRecords.id,
  sessionId: attendanceRecords.sessionId,
  studentId: attendanceRecords.studentId,
  groupId: sessions.groupId,
  firstName: students.firstName,
  lastName: students.lastName,
  status: attendanceRecords.status,
  notes: attendanceRecords.notes,
};

const studentColumns = {
  id: attendanceRecords.id,
  sessionId: attendanceRecords.sessionId,
  groupId: sessions.groupId,
  groupName: groups.name,
  sessionDate: sessions.sessionDate,
  startTime: sessions.startTime,
  endTime: sessions.endTime,
  status: attendanceRecords.status,
  notes: attendanceRecords.notes,
};

function toRecordView(row: RecordRow): AttendanceRecordView {
  const { firstName, lastName, ...rest } = row;
  return { ...rest, studentName: `${firstName} ${lastName}` };
}

export function createAttendanceRepository(db: DbExecutor) {
  return {
    createMany(values: NewAttendanceRecord[]): void {
      if (values.length === 0) return;
      db.insert(attendanceRecords).values(values).run();
    },

    findById(id: number): AttendanceRecordView | undefined {
      const row = db
        .select(recordColumns)
        .from(attendanceRecords)
        .innerJoin(sessions, eq(attendanceRecords.sessionId, sessions.id))
        .innerJoin(students, eq(attendanceRecords.studentId, students.id))
        .where(eq(attendanceRecords.id, id))
        .get();
      return row ? toRecordView(row) : undefined;
    },

    findBySession(sessionId: number): AttendanceRecordView[] {
      return db
        .select(recordColumns)
        .from(attendanceRecords)
        .innerJoin(sessions, eq(attendanceRecords.sessionId, sessions.id))
        .innerJoin(students, eq(attendanceRecords.studentId, students.id))
        .where(eq(attendanceRecords.sessionId, sessionId))
        .orderBy(students.lastName, students.firstName, attendanceRecords.id)
        .all()
        .map(toRecordView);
    },

    findBySessions(sessionIds: number[]): AttendanceRecordView[] {
      if (sessionIds.length === 0) return [];
      return db
        .select(recordColumns)
        .from(attendanceRecords)
        .innerJoin(sessions, eq(attendanceRecords.sessionId, sessions.id))
        .innerJoin(students, eq(attendanceRecords.studentId, students.id))
        .where(inArray(attendanceRecords.sessionId, sessionIds))
        .orderBy(students.lastName, students.firstName, attendanceRecords.id)
        .all()
        .map(toRecordView);
    },

    findBySessionAndStudents(
      sessionId: number,
      studentIds: number[],
    ): AttendanceRecordView[] {
      if (studentIds.length === 0) return [];

      return db
        .select(recordColumns)
        .from(attendanceRecords)
        .innerJoin(sessions, eq(attendanceRecords.sessionId, sessions.id))
        .innerJoin(students, eq(attendanceRecords.studentId, students.id))
        .where(
          and(
            eq(attendanceRecords.sessionId, sessionId),
            inArray(attendanceRecords.studentId, studentIds),
          ),
        )
        .orderBy(students.lastName, students.firstName, attendanceRecords.id)
        .all()
        .map(toRecordView);
    },

    listByStudent(params: {
      studentId: number;
      groupId?: number;
      from?: string;
      to?: string;
      teacherId?: number;
      limit: number;
      offset: number;
    }): { items: StudentAttendanceView[]; total: number } {
      const where = and(
        eq(attendanceRecords.studentId, params.studentId),
        params.groupId !== undefined ? eq(sessions.groupId, params.groupId) : undefined,
        params.from !== undefined ? gte(sessions.sessionDate, params.from) : undefined,
        params.to !== undefined ? lte(sessions.sessionDate, params.to) : undefined,
        params.teacherId !== undefined
          ? inArray(
              sessions.groupId,
              db
                .select({ id: teacherGroups.groupId })
                .from(teacherGroups)
                .where(eq(teacherGroups.teacherId, params.teacherId)),
            )
          : undefined,
      );

      const items = db
        .select(studentColumns)
        .from(attendanceRecords)
        .innerJoin(sessions, eq(attendanceRecords.sessionId, sessions.id))
        .innerJoin(groups, eq(sessions.groupId, groups.id))
        .where(where)
        .orderBy(
          desc(sessions.sessionDate),
          desc(sessions.startTime),
          desc(attendanceRecords.id),
        )
        .limit(params.limit)
        .offset(params.offset)
        .all();

      const total =
        db
          .select({ total: count() })
          .from(attendanceRecords)
          .innerJoin(sessions, eq(attendanceRecords.sessionId, sessions.id))
          .where(where)
          .get()?.total ?? 0;

      return { items, total };
    },

    listForStudentsOnDate(params: {
      studentIds: number[];
      date: string;
      teacherId?: number;
    }): OverviewAttendanceView[] {
      if (params.studentIds.length === 0) return [];
      return db
        .select({
          id: attendanceRecords.id,
          studentId: attendanceRecords.studentId,
          sessionId: attendanceRecords.sessionId,
          groupId: sessions.groupId,
          groupName: groups.name,
          sessionDate: sessions.sessionDate,
          startTime: sessions.startTime,
          endTime: sessions.endTime,
          status: attendanceRecords.status,
          notes: attendanceRecords.notes,
        })
        .from(attendanceRecords)
        .innerJoin(sessions, eq(attendanceRecords.sessionId, sessions.id))
        .innerJoin(groups, eq(sessions.groupId, groups.id))
        .where(
          and(
            inArray(attendanceRecords.studentId, params.studentIds),
            eq(sessions.sessionDate, params.date),
            params.teacherId !== undefined
              ? inArray(
                  sessions.groupId,
                  db
                    .select({ id: teacherGroups.groupId })
                    .from(teacherGroups)
                    .where(eq(teacherGroups.teacherId, params.teacherId)),
                )
              : undefined,
          ),
        )
        .orderBy(sessions.startTime, attendanceRecords.id)
        .all();
    },

    listStatusesForGroup(params: {
      groupId: number;
      from?: string;
      to?: string;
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
            eq(sessions.groupId, params.groupId),
            params.from !== undefined ? gte(sessions.sessionDate, params.from) : undefined,
            params.to !== undefined ? lte(sessions.sessionDate, params.to) : undefined,
          ),
        )
        .all();
    },

    statsForGroupsDateRange(params: { groupIds: number[]; from: string; to: string }) {
      if (params.groupIds.length === 0) return [];
      return db
        .select({
          groupId: sessions.groupId,
          date: sessions.sessionDate,
          totalSessions: sql<number>`count(distinct ${sessions.id})`,
          totalRecords: count(attendanceRecords.id),
          present: sql<number>`sum(case when ${attendanceRecords.status} = 'PRESENT' then 1 else 0 end)`,
          absent: sql<number>`sum(case when ${attendanceRecords.status} = 'ABSENT' then 1 else 0 end)`,
          late: sql<number>`sum(case when ${attendanceRecords.status} = 'LATE' then 1 else 0 end)`,
          excused: sql<number>`sum(case when ${attendanceRecords.status} = 'EXCUSED' then 1 else 0 end)`,
        })
        .from(attendanceRecords)
        .innerJoin(sessions, eq(attendanceRecords.sessionId, sessions.id))
        .where(
          and(
            inArray(sessions.groupId, params.groupIds),
            gte(sessions.sessionDate, params.from),
            lte(sessions.sessionDate, params.to),
          ),
        )
        .groupBy(sessions.groupId, sessions.sessionDate)
        .orderBy(sessions.sessionDate, sessions.groupId)
        .all()
        .map((row) => ({
          ...row,
          totalSessions: Number(row.totalSessions),
          totalRecords: Number(row.totalRecords),
          present: Number(row.present),
          absent: Number(row.absent),
          late: Number(row.late),
          excused: Number(row.excused),
        }));
    },

    update(id: number, values: AttendanceUpdate): void {
      db.update(attendanceRecords).set(values).where(eq(attendanceRecords.id, id)).run();
    },
  };
}
