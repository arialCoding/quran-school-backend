import type { AppDatabase, DbExecutor } from "../../config/database";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../shared/errors/AppError";
import type { AuthContext } from "../../shared/types/auth";
import { paginate } from "../../shared/utils/pagination";
import { createAuditRepository } from "../audit/audit.repository";
import { createEnrollmentRepository } from "../enrollments/enrollments.repository";
import { createGroupAccess } from "../groups/groupAccess";
import { createGroupRepository } from "../groups/groups.repository";
import { createTeacherGroupRepository } from "../groups/teacherGroups.repository";
import { createStudentAccess } from "../students/studentAccess";
import { createStudentRepository } from "../students/students.repository";
import { createTeacherRepository } from "../teachers/teachers.repository";
import {
  createAttendanceRepository,
  type AttendanceStatusRow,
} from "./attendance.repository";
import type {
  CreateSessionInput,
  GroupAttendanceStatsQuery,
  ListSessionsQuery,
  RecordAttendanceInput,
  StudentAttendanceQuery,
  UpdateAttendanceInput,
  AttendanceDayQuery,
  AttendanceStatsQuery,
} from "./attendance.schemas";
import { createSessionRepository, type SessionView } from "./sessions.repository";

const IMMEDIATE = { behavior: "immediate" } as const;

function summarize(rows: AttendanceStatusRow[]) {
  const sessions = new Set<number>();
  let present = 0;
  let absent = 0;
  let late = 0;
  let excused = 0;

  for (const row of rows) {
    sessions.add(row.sessionId);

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
    totalRecords: rows.length,
    present,
    absent,
    late,
    excused,
    attended,
    eligible,
    attendanceRate:
      eligible === 0 ? 0 : Math.round((attended / eligible) * 10000) / 100,
  };
}

export function createAttendanceService(db: AppDatabase) {
  const repos = (tx: DbExecutor) => ({
    sessions: createSessionRepository(tx),
    attendance: createAttendanceRepository(tx),
    students: createStudentRepository(tx),
    groups: createGroupRepository(tx),
    teachers: createTeacherRepository(tx),
    links: createTeacherGroupRepository(tx),
    enrollments: createEnrollmentRepository(tx),
    groupAccess: createGroupAccess(tx),
    studentAccess: createStudentAccess(tx),
    audit: createAuditRepository(tx),
  });
  type Repos = ReturnType<typeof repos>;

  const mustSession = (r: Repos, id: number): SessionView => {
    const session = r.sessions.findById(id);
    if (!session) throw new NotFoundError("Session not found", "SESSION_NOT_FOUND");
    return session;
  };

  const resolveTeacherId = (
    r: Repos,
    auth: AuthContext,
    groupId: number,
    requestedTeacherId?: number,
  ): number | null => {
    if (auth.role === "TEACHER") {
      const teacher = r.teachers.findByUserId(auth.userId);
      if (!teacher) {
        throw new ForbiddenError("Teacher profile not found", "TEACHER_PROFILE_NOT_FOUND");
      }
      return teacher.id;
    }

    if (requestedTeacherId === undefined) return null;

    if (!r.teachers.findById(requestedTeacherId)) {
      throw new NotFoundError("Teacher not found", "TEACHER_NOT_FOUND");
    }
    if (!r.links.isAssigned(requestedTeacherId, groupId)) {
      throw new ConflictError("Teacher is not assigned to this group", "TEACHER_NOT_ASSIGNED");
    }

    return requestedTeacherId;
  };

  const studentScopeTeacherId = (r: Repos, auth: AuthContext): number | undefined => {
    if (auth.role === "ADMIN") return undefined;

    const teacher = r.teachers.findByUserId(auth.userId);
    if (!teacher) {
      throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
    }
    return teacher.id;
  };

  return {
    createSession(auth: AuthContext, input: CreateSessionInput) {
      return db.transaction((tx) => {
        const r = repos(tx);

        if (!r.groups.findById(input.groupId)) {
          throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
        }
        r.groupAccess.assertCanAccessGroup(auth, input.groupId);

        const teacherId = resolveTeacherId(r, auth, input.groupId, input.teacherId);

        const { id } = r.sessions.create({
          groupId: input.groupId,
          teacherId,
          sessionDate: input.sessionDate,
          startTime: input.startTime ?? null,
          endTime: input.endTime ?? null,
        });

        r.audit.log({
          userId: auth.userId,
          action: "SESSION_CREATED",
          entityType: "session",
          entityId: id,
          details: { groupId: input.groupId, sessionDate: input.sessionDate },
        });

        return mustSession(r, id);
      }, IMMEDIATE);
    },

    listGroupSessions(auth: AuthContext, groupId: number, query: ListSessionsQuery) {
      const r = repos(db);

      if (!r.groups.findById(groupId)) {
        throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
      }
      r.groupAccess.assertCanAccessGroup(auth, groupId);

      const { items, total } = r.sessions.list({
        groupId,
        from: query.from,
        to: query.to,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });

      return paginate(items, total, query.page, query.limit);
    },

    groupDay(auth: AuthContext, groupId: number, query: AttendanceDayQuery) {
      const r = repos(db);
      if (!r.groups.findById(groupId)) {
        throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
      }
      r.groupAccess.assertCanAccessGroup(auth, groupId);
      const date = query.date;
      const students = r.enrollments.listStudentsCoveringGroup(groupId, date);
      const sessions = r.sessions.listForDay(groupId, date);
      const records = r.attendance.findBySessions(sessions.map((session) => session.id));
      const recordsBySession = new Map<number, typeof records>();
      for (const record of records) {
        const list = recordsBySession.get(record.sessionId) ?? [];
        list.push(record);
        recordsBySession.set(record.sessionId, list);
      }
      return {
        groupId,
        date,
        students,
        sessions: sessions.map((session) => ({
          ...session,
          records: recordsBySession.get(session.id) ?? [],
        })),
      };
    },

    attendanceStats(auth: AuthContext, query: AttendanceStatsQuery) {
      const r = repos(db);
      let groupIds = query.groupIds;
      if (auth.role === "TEACHER") {
        const teacher = r.teachers.findByUserId(auth.userId);
        if (!teacher) throw new ForbiddenError("Teacher profile not found", "TEACHER_PROFILE_NOT_FOUND");
        const assigned = r.groups.list({ teacherId: teacher.id, limit: 1000000, offset: 0 }).items;
        const assignedIds = new Set(assigned.map((group) => group.id));
        if (groupIds) {
          for (const groupId of groupIds) {
            if (!assignedIds.has(groupId)) {
              throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
            }
          }
        } else {
          groupIds = assigned.map((group) => group.id);
        }
      } else if (!groupIds) {
        groupIds = r.groups.list({ isActive: true, limit: 1000000, offset: 0 }).items.map((group) => group.id);
      }

      for (const groupId of groupIds ?? []) {
        if (!r.groups.findById(groupId)) throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
      }

      const items = r.attendance.statsForGroupsDateRange({
        groupIds: groupIds ?? [],
        from: query.from,
        to: query.to,
      }).map((row) => {
        const attended = row.present + row.late;
        const eligible = row.present + row.absent + row.late;
        return {
          ...row,
          attended,
          eligible,
          attendanceRate: eligible === 0 ? 0 : Math.round((attended / eligible) * 10000) / 100,
        };
      });
      return { from: query.from, to: query.to, items };
    },

    recordAttendance(auth: AuthContext, sessionId: number, input: RecordAttendanceInput) {
      return db.transaction((tx) => {
        const r = repos(tx);
        const session = mustSession(r, sessionId);
        r.groupAccess.assertCanAccessGroup(auth, session.groupId);

        const studentIds = input.records.map((record) => record.studentId);
        const missing: number[] = [];
        const notInGroup: number[] = [];

        for (const studentId of studentIds) {
          if (!r.students.findById(studentId)) {
            missing.push(studentId);
            continue;
          }

          if (
            !r.enrollments.findCoveringByStudentAndGroup(
              studentId,
              session.groupId,
              session.sessionDate,
            )
          ) {
            notInGroup.push(studentId);
          }
        }

        if (missing.length > 0) {
          throw new AppError(404, "STUDENT_NOT_FOUND", "Student not found", {
            studentIds: missing,
          });
        }

        if (notInGroup.length > 0) {
          throw new AppError(
            409,
            "STUDENT_NOT_IN_GROUP",
            "Students are not enrolled in this group for the session date",
            { studentIds: notInGroup },
          );
        }

        const existing = r.attendance.findBySessionAndStudents(sessionId, studentIds);
        if (existing.length > 0) {
          throw new AppError(
            409,
            "ATTENDANCE_ALREADY_RECORDED",
            "Attendance has already been recorded for some students",
            { studentIds: existing.map((record) => record.studentId) },
          );
        }

        r.attendance.createMany(
          input.records.map((record) => ({
            sessionId,
            studentId: record.studentId,
            status: record.status,
            notes: record.notes ?? null,
          })),
        );

        r.audit.log({
          userId: auth.userId,
          action: "ATTENDANCE_RECORDED",
          entityType: "session",
          entityId: sessionId,
          details: { groupId: session.groupId, studentIds },
        });

        return { items: r.attendance.findBySessionAndStudents(sessionId, studentIds) };
      }, IMMEDIATE);
    },

    getSessionAttendance(auth: AuthContext, sessionId: number) {
      const r = repos(db);
      const session = mustSession(r, sessionId);
      r.groupAccess.assertCanAccessGroup(auth, session.groupId);
      return { items: r.attendance.findBySession(sessionId) };
    },

    updateAttendance(auth: AuthContext, id: number, input: UpdateAttendanceInput) {
      return db.transaction((tx) => {
        const r = repos(tx);
        const record = r.attendance.findById(id);
        if (!record) {
          throw new NotFoundError("Attendance record not found", "ATTENDANCE_NOT_FOUND");
        }
        r.groupAccess.assertCanAccessGroup(auth, record.groupId);

        r.attendance.update(id, {
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        });

        r.audit.log({
          userId: auth.userId,
          action: "ATTENDANCE_UPDATED",
          entityType: "attendance_record",
          entityId: id,
          details: { fields: Object.keys(input) },
        });

        const updated = r.attendance.findById(id);
        if (!updated) {
          throw new NotFoundError("Attendance record not found", "ATTENDANCE_NOT_FOUND");
        }

        return {
          id: updated.id,
          studentId: updated.studentId,
          studentName: updated.studentName,
          status: updated.status,
          notes: updated.notes,
        };
      }, IMMEDIATE);
    },

    listStudentAttendance(
      auth: AuthContext,
      studentId: number,
      query: StudentAttendanceQuery,
    ) {
      const r = repos(db);

      if (!r.students.findById(studentId)) {
        throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
      }
      r.studentAccess.assertCanAccessStudent(auth, studentId);

      const { items, total } = r.attendance.listByStudent({
        studentId,
        groupId: query.groupId,
        from: query.from,
        to: query.to,
        teacherId: studentScopeTeacherId(r, auth),
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });

      return paginate(items, total, query.page, query.limit);
    },

    groupStats(auth: AuthContext, groupId: number, query: GroupAttendanceStatsQuery) {
      const r = repos(db);

      if (!r.groups.findById(groupId)) {
        throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
      }
      r.groupAccess.assertCanAccessGroup(auth, groupId);

      const rows = r.attendance.listStatusesForGroup({
        groupId,
        from: query.from,
        to: query.to,
      });

      return {
        groupId,
        from: query.from ?? null,
        to: query.to ?? null,
        ...summarize(rows),
      };
    },
  };
}

export type AttendanceService = ReturnType<typeof createAttendanceService>;
