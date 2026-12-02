import type { AppDatabase, DbExecutor } from "../../config/database";
import { ConflictError, NotFoundError } from "../../shared/errors/AppError";
import type { AuthContext } from "../../shared/types/auth";
import { todayDate } from "../../shared/utils/date";
import { countVerses } from "../../shared/quran";
import { paginate } from "../../shared/utils/pagination";
import { createAuditRepository } from "../audit/audit.repository";
import { createEnrollmentRepository } from "../enrollments/enrollments.repository";
import { createTeacherRepository } from "../teachers/teachers.repository";
import { createStudentAccess } from "./studentAccess";
import { createStudentRepository } from "./students.repository";
import { createMemorizationRepository } from "../memorization/memorization.repository";
import { createAttendanceRepository } from "../attendance/attendance.repository";
import type {
  CreateStudentInput,
  ListStudentsQuery,
  UpdateStudentInput,
  StudentOverviewQuery,
  StudentOptionsQuery,
} from "./students.schemas";

function mustStudent<T>(row: T | undefined): T {
  if (!row) throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
  return row;
}

export function createStudentService(db: AppDatabase) {
  const repos = (tx: DbExecutor) => ({
    students: createStudentRepository(tx),
    enrollments: createEnrollmentRepository(tx),
    teachers: createTeacherRepository(tx),
    audit: createAuditRepository(tx),
    access: createStudentAccess(tx),
    memorization: createMemorizationRepository(tx),
    attendance: createAttendanceRepository(tx),
  });

  return {
    create(actorId: number, input: CreateStudentInput) {
      return db.transaction((tx) => {
        const r = repos(tx);
        const { id } = r.students.create(input);
        r.audit.log({ userId: actorId, action: "STUDENT_CREATED", entityType: "student", entityId: id });
        return mustStudent(r.students.findById(id));
      });
    },

    list(auth: AuthContext, { page, limit, search, groupId, isArchived }: ListStudentsQuery) {
      const r = repos(db);
      let teacherId: number | undefined;
      if (auth.role === "TEACHER") {
        const teacher = r.teachers.findByUserId(auth.userId);
        if (!teacher) return paginate([], 0, page, limit);
        teacherId = teacher.id;
      }
      const { items, total } = r.students.list({
        search,
        groupId,
        isArchived,
        teacherId,
        limit,
        offset: (page - 1) * limit,
      });
      return paginate(items, total, page, limit);
    },

    overview(auth: AuthContext, query: StudentOverviewQuery) {
      const r = repos(db);
      let teacherId: number | undefined;
      if (auth.role === "TEACHER") {
        const teacher = r.teachers.findByUserId(auth.userId);
        if (!teacher) return paginate([], 0, query.page, query.limit);
        teacherId = teacher.id;
      }

      const date = query.date ?? todayDate();
      const { items, total } = r.students.list({
        search: query.search,
        groupId: query.groupId,
        isArchived: query.isArchived,
        teacherId,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });
      const ids = items.map((student) => student.id);
      const records = r.memorization.listForStudents({ studentIds: ids, teacherId });
      const attendance = r.attendance.listForStudentsOnDate({ studentIds: ids, date, teacherId });

      const recordsByStudent = new Map<number, typeof records>();
      for (const record of records) {
        const list = recordsByStudent.get(record.studentId) ?? [];
        list.push(record);
        recordsByStudent.set(record.studentId, list);
      }
      const attendanceByStudent = new Map<number, typeof attendance>();
      for (const record of attendance) {
        const list = attendanceByStudent.get(record.studentId) ?? [];
        list.push(record);
        attendanceByStudent.set(record.studentId, list);
      }

      const overviewItems = items.map((student) => {
        const studentRecords = recordsByStudent.get(student.id) ?? [];
        let newSessions = 0;
        let revisionSessions = 0;
        let totalRecordedVerses = 0;
        let evaluationTotal = 0;
        let evaluationCount = 0;
        for (const record of studentRecords) {
          if (record.type === "NEW") newSessions += 1;
          else revisionSessions += 1;
          totalRecordedVerses += countVerses(
            record.startSurahNumber,
            record.startVerse,
            record.endSurahNumber,
            record.endVerse,
          );
          if (record.evaluation !== null) {
            evaluationTotal += record.evaluation;
            evaluationCount += 1;
          }
        }

        return {
          ...student,
          memorizationProgress:
            studentRecords.length === 0
              ? null
              : {
                  studentId: student.id,
                  from: null,
                  to: null,
                  newSessions,
                  revisionSessions,
                  totalSessions: studentRecords.length,
                  totalRecordedVerses,
                  averageEvaluation:
                    evaluationCount === 0
                      ? null
                      : Math.round((evaluationTotal / evaluationCount) * 100) / 100,
                },
          todayAttendance: attendanceByStudent.get(student.id) ?? [],
        };
      });

      return paginate(overviewItems, total, query.page, query.limit);
    },

    options(auth: AuthContext, query: StudentOptionsQuery) {
      const r = repos(db);
      let teacherId: number | undefined;
      if (auth.role === "TEACHER") {
        const teacher = r.teachers.findByUserId(auth.userId);
        if (!teacher) return { items: [] };
        teacherId = teacher.id;
      }
      return {
        items: r.students.listOptions({
          search: query.search,
          groupId: query.groupId,
          isArchived: query.isArchived,
          teacherId,
        }),
      };
    },

    get(auth: AuthContext, id: number) {
      const r = repos(db);
      const student = mustStudent(r.students.findById(id));
      r.access.assertCanAccessStudent(auth, id);
      return student;
    },

    update(auth: AuthContext, id: number, input: UpdateStudentInput) {
      return db.transaction((tx) => {
        const r = repos(tx);
        mustStudent(r.students.findById(id));
        r.access.assertCanAccessStudent(auth, id);
        r.students.update(id, input, new Date().toISOString());
        r.audit.log({
          userId: auth.userId,
          action: "STUDENT_UPDATED",
          entityType: "student",
          entityId: id,
          details: { fields: Object.keys(input) }, // names only, never personal data
        });
        return mustStudent(r.students.findById(id));
      });
    },

    archive(actorId: number, id: number) {
      return db.transaction(
        (tx) => {
          const r = repos(tx);
          const student = mustStudent(r.students.findById(id));
          if (student.isArchived) {
            throw new ConflictError("Student is already archived", "ALREADY_ARCHIVED");
          }
          const endedEnrollmentId = r.enrollments.endActiveByStudent(id, todayDate());
          r.students.setArchived(id, new Date().toISOString());
          r.audit.log({
            userId: actorId,
            action: "STUDENT_ARCHIVED",
            entityType: "student",
            entityId: id,
            details: endedEnrollmentId ? { endedEnrollmentId } : undefined,
          });
          return mustStudent(r.students.findById(id));
        },
        { behavior: "immediate" },
      );
    },
  };
}

export type StudentService = ReturnType<typeof createStudentService>;
