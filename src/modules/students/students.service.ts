import type { AppDatabase, DbExecutor } from "../../config/database";
import { ConflictError, NotFoundError } from "../../shared/errors/AppError";
import type { AuthContext } from "../../shared/types/auth";
import { todayDate } from "../../shared/utils/date";
import { paginate } from "../../shared/utils/pagination";
import { createAuditRepository } from "../audit/audit.repository";
import { createEnrollmentRepository } from "../enrollments/enrollments.repository";
import { createTeacherRepository } from "../teachers/teachers.repository";
import { createStudentAccess } from "./studentAccess";
import { createStudentRepository } from "./students.repository";
import type {
  CreateStudentInput,
  ListStudentsQuery,
  UpdateStudentInput,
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