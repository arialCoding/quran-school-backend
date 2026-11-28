import type { AppDatabase, DbExecutor } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../shared/errors/AppError";
import type { AuthContext } from "../../shared/types/auth";
import { todayDate } from "../../shared/utils/date";
import { paginate } from "../../shared/utils/pagination";
import type { ListQuery } from "../../shared/utils/schemas";
import { createAuditRepository } from "../audit/audit.repository";
import { createGroupAccess } from "../groups/groupAccess";
import { createGroupRepository } from "../groups/groups.repository";
import { createStudentAccess } from "../students/studentAccess";
import { createStudentRepository } from "../students/students.repository";
import { createEnrollmentRepository } from "./enrollments.repository";
import type { EndEnrollmentInput, EnrollInput, TransferInput } from "./enrollments.schemas";

const IMMEDIATE = { behavior: "immediate" } as const;

const invalidDate = (message: string) => new AppError(422, "INVALID_DATE", message);

export function createEnrollmentService(db: AppDatabase) {
  const repos = (tx: DbExecutor) => ({
    students: createStudentRepository(tx),
    groups: createGroupRepository(tx),
    enrollments: createEnrollmentRepository(tx),
    audit: createAuditRepository(tx),
    groupAccess: createGroupAccess(tx),
    studentAccess: createStudentAccess(tx),
  });
  type Repos = ReturnType<typeof repos>;

  const mustView = (r: Repos, id: number) => {
    const view = r.enrollments.findViewById(id);
    if (!view) throw new NotFoundError("Enrollment not found", "ENROLLMENT_NOT_FOUND");
    return view;
  };

  function assertGroupCanTakeStudent(r: Repos, groupId: number): void {
    const group = r.groups.findById(groupId);
    if (!group) throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
    if (!group.isActive) throw new ConflictError("Group is not active", "GROUP_INACTIVE");
    if (r.enrollments.countActiveInGroup(groupId) >= group.maxCapacity) {
      throw new ConflictError("Group is full", "GROUP_FULL");
    }
  }

  function enrollInTx(r: Repos, actorId: number, input: EnrollInput) {
    const student = r.students.findById(input.studentId);
    if (!student) throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
    if (student.isArchived) {
      throw new ConflictError("Archived students cannot be enrolled", "STUDENT_ARCHIVED");
    }
    if (r.enrollments.findActiveByStudent(input.studentId)) {
      throw new ConflictError("Student already has an active enrollment", "STUDENT_ALREADY_ENROLLED");
    }
    assertGroupCanTakeStudent(r, input.groupId);

    const startDate = input.startDate ?? todayDate();
    const lastEnd = r.enrollments.latestEndDate(input.studentId);
    if (lastEnd && startDate < lastEnd) {
      throw invalidDate("Start date overlaps a previous enrollment");
    }

    const { id } = r.enrollments.create({
      studentId: input.studentId,
      groupId: input.groupId,
      startDate,
    });
    r.audit.log({
      userId: actorId,
      action: "STUDENT_ENROLLED",
      entityType: "enrollment",
      entityId: id,
      details: { studentId: input.studentId, groupId: input.groupId },
    });
    return mustView(r, id);
  }

  return {
    enroll(actorId: number, input: EnrollInput) {
      return db.transaction((tx) => enrollInTx(repos(tx), actorId, input), IMMEDIATE);
    },

    end(actorId: number, id: number, input: EndEnrollmentInput) {
      return db.transaction((tx) => {
        const r = repos(tx);
        const enrollment = r.enrollments.findById(id);
        if (!enrollment) throw new NotFoundError("Enrollment not found", "ENROLLMENT_NOT_FOUND");
        if (enrollment.status !== "ACTIVE") {
          throw new ConflictError("Enrollment has already ended", "ALREADY_ENDED");
        }
        const endDate = input.endDate ?? todayDate();
        if (endDate < enrollment.startDate) {
          throw invalidDate("End date cannot be before the start date");
        }
        r.enrollments.end(id, endDate);
        r.audit.log({
          userId: actorId,
          action: "ENROLLMENT_ENDED",
          entityType: "enrollment",
          entityId: id,
          details: { studentId: enrollment.studentId, groupId: enrollment.groupId },
        });
        return mustView(r, id);
      }, IMMEDIATE);
    },

    transfer(actorId: number, studentId: number, input: TransferInput) {
      return db.transaction((tx) => {
        const r = repos(tx);
        if (!r.students.findById(studentId)) {
          throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
        }
        const current = r.enrollments.findActiveByStudent(studentId);
        if (!current) {
          throw new ConflictError("Student has no active enrollment", "NOT_ENROLLED");
        }
        if (current.groupId === input.groupId) {
          throw new ConflictError("Student is already in this group", "SAME_GROUP");
        }
        const date = input.date ?? todayDate();
        if (date < current.startDate) {
          throw invalidDate("Transfer date cannot be before the current enrollment started");
        }
        assertGroupCanTakeStudent(r, input.groupId);

        r.enrollments.end(current.id, date);
        const { id } = r.enrollments.create({ studentId, groupId: input.groupId, startDate: date });
        r.audit.log({
          userId: actorId,
          action: "STUDENT_TRANSFERRED",
          entityType: "enrollment",
          entityId: id,
          details: { studentId, fromGroupId: current.groupId, toGroupId: input.groupId },
        });
        return mustView(r, id);
      }, IMMEDIATE);
    },

    listForStudent(auth: AuthContext, studentId: number) {
      const r = repos(db);
      if (!r.students.findById(studentId)) {
        throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
      }
      r.studentAccess.assertCanAccessStudent(auth, studentId);
      return r.enrollments.listByStudent(studentId);
    },

    listGroupStudents(auth: AuthContext, groupId: number, { page, limit, search }: ListQuery) {
      const r = repos(db);
      if (!r.groups.findById(groupId)) {
        throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
      }
      r.groupAccess.assertCanAccessGroup(auth, groupId);
      const { items, total } = r.students.list({
        search,
        groupId,
        isArchived: false,
        limit,
        offset: (page - 1) * limit,
      });
      return paginate(items, total, page, limit);
    },
  };
}

export type EnrollmentService = ReturnType<typeof createEnrollmentService>;