import type { AppDatabase, DbExecutor } from "../../config/database";
import { AppError, ConflictError, NotFoundError } from "../../shared/errors/AppError";
import type { AuthContext } from "../../shared/types/auth";
import { paginate } from "../../shared/utils/pagination";
import { createAuditRepository } from "../audit/audit.repository";
import { createTeacherRepository } from "../teachers/teachers.repository";
import { createGroupAccess } from "./groupAccess";
import { createGroupRepository } from "./groups.repository";
import type { CreateGroupInput, ListGroupsQuery, UpdateGroupInput } from "./groups.schemas";
import { createTeacherGroupRepository } from "./teacherGroups.repository";
import { createEnrollmentRepository } from "../enrollments/enrollments.repository";

function mustGroup<T>(row: T | undefined): T {
  if (!row) throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
  return row;
}

export function createGroupService(db: AppDatabase) {
  const repos = (tx: DbExecutor) => ({
    groups: createGroupRepository(tx),
    links: createTeacherGroupRepository(tx),
    teachers: createTeacherRepository(tx),
    audit: createAuditRepository(tx),
    access: createGroupAccess(tx),
    enrollments: createEnrollmentRepository(tx),
  });

  type Repos = ReturnType<typeof repos>;

  const view = (r: Repos, id: number) => {
    const group = mustGroup(r.groups.findById(id));
    return {
      ...group,
      currentCapacity: r.enrollments.countActiveInGroup(id),
      teachers: r.links.listTeachersOfGroup(id),
    };
  };

  return {
    create(actorId: number, input: CreateGroupInput) {
      return db.transaction((tx) => {
        const r = repos(tx);
        const group = r.groups.create(input);
        r.audit.log({
          userId: actorId,
          action: "GROUP_CREATED",
          entityType: "group",
          entityId: group.id,
        });
        return view(r, group.id);
      });
    },

    list(auth: AuthContext, { page, limit, search, isActive }: ListGroupsQuery) {
      const r = repos(db);
      let teacherId: number | undefined;
      if (auth.role === "TEACHER") {
        const teacher = r.teachers.findByUserId(auth.userId);
        if (!teacher) return paginate([], 0, page, limit);
        teacherId = teacher.id;
      }
      const { items, total } = r.groups.list({
        search,
        isActive,
        teacherId,
        limit,
        offset: (page - 1) * limit,
      });
      const teachersByGroup = r.links.listTeachersOfGroups(items.map(({ id }) => id));
      const capacityByGroup = r.enrollments.countActiveByGroups(items.map(({ id }) => id));
      const itemsWithTeachers = items.map((group) => ({
        ...group,
        currentCapacity: capacityByGroup.get(group.id) ?? 0,
        teachers: teachersByGroup.get(group.id) ?? [],
      }));
      return paginate(itemsWithTeachers, total, page, limit);
    },

    get(auth: AuthContext, id: number) {
      const r = repos(db);
      mustGroup(r.groups.findById(id));
      r.access.assertCanAccessGroup(auth, id);
      return view(r, id);
    },

    update(actorId: number, id: number, input: UpdateGroupInput) {
      return db.transaction((tx) => {
        const r = repos(tx);
        const group = mustGroup(r.groups.findById(id));
        const minAge = input.minAge ?? group.minAge;
        const maxAge = input.maxAge ?? group.maxAge;
        if (minAge > maxAge) {
          throw new AppError(422, "INVALID_AGE_RANGE", "minAge must not exceed maxAge");
        }
        // Phase 6: reject maxCapacity below the number of active enrollments.
        r.groups.update(id, input, new Date().toISOString());
        r.audit.log({
          userId: actorId,
          action: "GROUP_UPDATED",
          entityType: "group",
          entityId: id,
          details: { fields: Object.keys(input) },
        });
        return view(r, id);
      });
    },

    deactivate(actorId: number, id: number) {
      return db.transaction((tx) => {
        const r = repos(tx);
        const group = mustGroup(r.groups.findById(id));
        if (!group.isActive) {
          throw new ConflictError("Group is already deactivated", "ALREADY_DEACTIVATED");
        }
        r.groups.setActive(id, false, new Date().toISOString());
        r.audit.log({
          userId: actorId,
          action: "GROUP_DEACTIVATED",
          entityType: "group",
          entityId: id,
        });
        return view(r, id);
      });
    },

    assignTeacher(actorId: number, groupId: number, teacherId: number) {
      return db.transaction((tx) => {
        const r = repos(tx);
        mustGroup(r.groups.findById(groupId));
        if (!r.teachers.findById(teacherId)) {
          throw new NotFoundError("Teacher not found", "TEACHER_NOT_FOUND");
        }
        if (r.links.isAssigned(teacherId, groupId)) {
          throw new ConflictError("Teacher is already assigned to this group", "ALREADY_ASSIGNED");
        }
        r.links.assign(teacherId, groupId);
        r.audit.log({
          userId: actorId,
          action: "TEACHER_ASSIGNED",
          entityType: "group",
          entityId: groupId,
          details: { teacherId },
        });
        return view(r, groupId);
      });
    },

    removeTeacher(actorId: number, groupId: number, teacherId: number): void {
      db.transaction((tx) => {
        const r = repos(tx);
        mustGroup(r.groups.findById(groupId));
        if (!r.links.remove(teacherId, groupId)) {
          throw new NotFoundError("Teacher is not assigned to this group", "ASSIGNMENT_NOT_FOUND");
        }
        r.audit.log({
          userId: actorId,
          action: "TEACHER_REMOVED",
          entityType: "group",
          entityId: groupId,
          details: { teacherId },
        });
      });
    },
  };
}

export type GroupService = ReturnType<typeof createGroupService>;
