import type { AppDatabase, DbExecutor } from "../../config/database";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../../shared/errors/AppError";
import { countVerses, verseRangeError } from "../../shared/quran";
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
  createMemorizationRepository,
  type MemorizationUpdate,
  type MemorizationView,
} from "./memorization.repository";
import type {
  CreateMemorizationInput,
  GroupMemorizationQuery,
  ListMemorizationQuery,
  ProgressQuery,
  StudentMemorizationQuery,
  UpdateMemorizationInput,
} from "./memorization.schemas";

interface VerseRange {
  startSurahNumber: number;
  startVerse: number;
  endSurahNumber: number;
  endVerse: number;
}

function assertVerseRange(range: VerseRange): void {
  const error = verseRangeError(
    range.startSurahNumber,
    range.startVerse,
    range.endSurahNumber,
    range.endVerse,
  );
  if (error) throw new AppError(422, "INVALID_VERSE_RANGE", error);
}

function summarize(records: MemorizationView[]) {
  let newSessions = 0;
  let revisionSessions = 0;
  let totalRecordedVerses = 0;
  let evaluationSum = 0;
  let evaluationCount = 0;

  for (const record of records) {
    if (record.type === "NEW") newSessions += 1;
    else revisionSessions += 1;

    totalRecordedVerses += countVerses(
      record.startSurahNumber,
      record.startVerse,
      record.endSurahNumber,
      record.endVerse,
    );

    if (record.evaluation !== null) {
      evaluationSum += record.evaluation;
      evaluationCount += 1;
    }
  }

  return {
    newSessions,
    revisionSessions,
    totalSessions: records.length,
    totalRecordedVerses,
    averageEvaluation:
      evaluationCount === 0
        ? null
        : Math.round((evaluationSum / evaluationCount) * 100) / 100,
  };
}

export function createMemorizationService(db: AppDatabase) {
  const repos = (tx: DbExecutor) => ({
    memorization: createMemorizationRepository(tx),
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

  const mustRecord = (r: Repos, id: number): MemorizationView => {
    const record = r.memorization.findById(id);
    if (!record) {
      throw new NotFoundError("Memorization record not found", "MEMORIZATION_NOT_FOUND");
    }
    return record;
  };

  const assertCanAccessRecord = (
    r: Repos,
    auth: AuthContext,
    record: MemorizationView,
  ): void => {
    if (auth.role === "ADMIN") return;

    const teacher = r.teachers.findByUserId(auth.userId);
    if (!teacher || !r.links.isAssigned(teacher.id, record.groupId)) {
      throw new NotFoundError("Memorization record not found", "MEMORIZATION_NOT_FOUND");
    }
  };

  const assertStudentInGroup = (r: Repos, studentId: number, groupId: number): void => {
    if (!r.students.findById(studentId)) {
      throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
    }

    const active = r.enrollments.findActiveByStudent(studentId);
    if (!active || active.groupId !== groupId) {
      throw new ConflictError(
        "Student is not actively enrolled in this group",
        "STUDENT_NOT_IN_GROUP",
      );
    }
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
    create(auth: AuthContext, input: CreateMemorizationInput) {
      return db.transaction((tx) => {
        const r = repos(tx);

        if (!r.groups.findById(input.groupId)) {
          throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
        }
        r.groupAccess.assertCanAccessGroup(auth, input.groupId);
        assertStudentInGroup(r, input.studentId, input.groupId);
        assertVerseRange(input);

        const teacherId = resolveTeacherId(r, auth, input.groupId, input.teacherId);

        const { id } = r.memorization.create({
          studentId: input.studentId,
          groupId: input.groupId,
          teacherId,
          recordType: input.type,
          startSurahNumber: input.startSurahNumber,
          startVerse: input.startVerse,
          endSurahNumber: input.endSurahNumber,
          endVerse: input.endVerse,
          evaluation: input.evaluation ?? null,
          notes: input.notes ?? null,
          sessionDate: input.sessionDate,
        });

        r.audit.log({
          userId: auth.userId,
          action: "MEMORIZATION_CREATED",
          entityType: "memorization_record",
          entityId: id,
          details: { studentId: input.studentId, groupId: input.groupId, type: input.type },
        });

        return mustRecord(r, id);
      });
    },

    list(auth: AuthContext, query: ListMemorizationQuery) {
      const r = repos(db);

      let teacherId: number | undefined;
      if (auth.role === "TEACHER") {
        const teacher = r.teachers.findByUserId(auth.userId);
        if (!teacher) return paginate([], 0, query.page, query.limit);
        teacherId = teacher.id;
      }

      const { items, total } = r.memorization.list({
        studentId: query.studentId,
        groupId: query.groupId,
        type: query.type,
        from: query.from,
        to: query.to,
        teacherId,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });

      return paginate(items, total, query.page, query.limit);
    },

    get(auth: AuthContext, id: number) {
      const r = repos(db);
      const record = mustRecord(r, id);
      assertCanAccessRecord(r, auth, record);
      return record;
    },

    update(auth: AuthContext, id: number, input: UpdateMemorizationInput) {
      return db.transaction((tx) => {
        const r = repos(tx);
        const record = mustRecord(r, id);
        assertCanAccessRecord(r, auth, record);

        const range: VerseRange = {
          startSurahNumber: input.startSurahNumber ?? record.startSurahNumber,
          startVerse: input.startVerse ?? record.startVerse,
          endSurahNumber: input.endSurahNumber ?? record.endSurahNumber,
          endVerse: input.endVerse ?? record.endVerse,
        };
        assertVerseRange(range);

        const values: MemorizationUpdate = {
          ...(input.type !== undefined ? { recordType: input.type } : {}),
          ...(input.startSurahNumber !== undefined
            ? { startSurahNumber: input.startSurahNumber }
            : {}),
          ...(input.startVerse !== undefined ? { startVerse: input.startVerse } : {}),
          ...(input.endSurahNumber !== undefined
            ? { endSurahNumber: input.endSurahNumber }
            : {}),
          ...(input.endVerse !== undefined ? { endVerse: input.endVerse } : {}),
          ...(input.evaluation !== undefined ? { evaluation: input.evaluation } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(input.sessionDate !== undefined ? { sessionDate: input.sessionDate } : {}),
        };

        r.memorization.update(id, values);

        r.audit.log({
          userId: auth.userId,
          action: "MEMORIZATION_UPDATED",
          entityType: "memorization_record",
          entityId: id,
          details: { fields: Object.keys(input) },
        });

        return mustRecord(r, id);
      });
    },

    listForStudent(auth: AuthContext, studentId: number, query: StudentMemorizationQuery) {
      const r = repos(db);

      if (!r.students.findById(studentId)) {
        throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
      }
      r.studentAccess.assertCanAccessStudent(auth, studentId);

      const { items, total } = r.memorization.list({
        studentId,
        teacherId: studentScopeTeacherId(r, auth),
        type: query.type,
        from: query.from,
        to: query.to,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });

      return paginate(items, total, query.page, query.limit);
    },

    listForGroup(auth: AuthContext, groupId: number, query: GroupMemorizationQuery) {
      const r = repos(db);

      if (!r.groups.findById(groupId)) {
        throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
      }
      r.groupAccess.assertCanAccessGroup(auth, groupId);

      const { items, total } = r.memorization.list({
        groupId,
        studentId: query.studentId,
        type: query.type,
        from: query.from,
        to: query.to,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
      });

      return paginate(items, total, query.page, query.limit);
    },

    progressForStudent(auth: AuthContext, studentId: number, query: ProgressQuery) {
      const r = repos(db);

      if (!r.students.findById(studentId)) {
        throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
      }
      r.studentAccess.assertCanAccessStudent(auth, studentId);

      const records = r.memorization.listAll({
        studentId,
        teacherId: studentScopeTeacherId(r, auth),
        from: query.from,
        to: query.to,
      });

      return {
        studentId,
        from: query.from ?? null,
        to: query.to ?? null,
        ...summarize(records),
      };
    },

    progressForGroup(auth: AuthContext, groupId: number, query: ProgressQuery) {
      const r = repos(db);

      if (!r.groups.findById(groupId)) {
        throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
      }
      r.groupAccess.assertCanAccessGroup(auth, groupId);

      const records = r.memorization.listAll({
        groupId,
        from: query.from,
        to: query.to,
      });

      return {
        groupId,
        from: query.from ?? null,
        to: query.to ?? null,
        studentCount: new Set(records.map((record) => record.studentId)).size,
        ...summarize(records),
      };
    },
  };
}

export type MemorizationService = ReturnType<typeof createMemorizationService>;