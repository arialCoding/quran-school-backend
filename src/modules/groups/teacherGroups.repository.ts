import { and, eq, inArray } from "drizzle-orm";
import type { DbExecutor } from "../../config/database";
import { groups, teacherGroups, teachers } from "../../db/schema";

type GroupTeacher = { id: number; firstName: string; lastName: string; assignedAt: string };
type TeacherGroup = {
  id: number;
  name: string;
  minAge: number;
  maxAge: number;
  maxCapacity: number;
  isActive: boolean;
  assignedAt: string;
};

export function createTeacherGroupRepository(db: DbExecutor) {
  return {
    isAssigned(teacherId: number, groupId: number): boolean {
      return (
        db
          .select({ id: teacherGroups.id })
          .from(teacherGroups)
          .where(and(eq(teacherGroups.teacherId, teacherId), eq(teacherGroups.groupId, groupId)))
          .get() !== undefined
      );
    },

    assign(teacherId: number, groupId: number): void {
      db.insert(teacherGroups).values({ teacherId, groupId }).run();
    },

    /** Returns true if an assignment was removed. */
    remove(teacherId: number, groupId: number): boolean {
      return (
        db
          .delete(teacherGroups)
          .where(and(eq(teacherGroups.teacherId, teacherId), eq(teacherGroups.groupId, groupId)))
          .returning({ id: teacherGroups.id })
          .all().length > 0
      );
    },

    listTeachersOfGroup(groupId: number) {
      return db
        .select({
          id: teachers.id,
          firstName: teachers.firstName,
          lastName: teachers.lastName,
          assignedAt: teacherGroups.assignedAt,
        })
        .from(teacherGroups)
        .innerJoin(teachers, eq(teacherGroups.teacherId, teachers.id))
        .where(eq(teacherGroups.groupId, groupId))
        .orderBy(teachers.lastName, teachers.firstName)
        .all();
    },

    listTeachersOfGroups(groupIds: number[]) {
      if (groupIds.length === 0) {
        return new Map<number, GroupTeacher[]>();
      }

      const rows = db
        .select({
          groupId: teacherGroups.groupId,
          id: teachers.id,
          firstName: teachers.firstName,
          lastName: teachers.lastName,
          assignedAt: teacherGroups.assignedAt,
        })
        .from(teacherGroups)
        .innerJoin(teachers, eq(teacherGroups.teacherId, teachers.id))
        .where(inArray(teacherGroups.groupId, groupIds))
        .orderBy(teachers.lastName, teachers.firstName)
        .all();
      const result = new Map<number, GroupTeacher[]>();

      for (const { groupId, ...teacher } of rows) {
        const groupTeachers = result.get(groupId) ?? [];
        groupTeachers.push(teacher);
        result.set(groupId, groupTeachers);
      }

      return result;
    },

    listGroupsOfTeacher(teacherId: number) {
      return db
        .select({
          id: groups.id,
          name: groups.name,
          minAge: groups.minAge,
          maxAge: groups.maxAge,
          maxCapacity: groups.maxCapacity,
          isActive: groups.isActive,
          assignedAt: teacherGroups.assignedAt,
        })
        .from(teacherGroups)
        .innerJoin(groups, eq(teacherGroups.groupId, groups.id))
        .where(eq(teacherGroups.teacherId, teacherId))
        .orderBy(groups.name, groups.id)
        .all();
    },

    listGroupsOfTeachers(teacherIds: number[]) {
      if (teacherIds.length === 0) {
        return new Map<number, TeacherGroup[]>();
      }

      const rows = db
        .select({
          teacherId: teacherGroups.teacherId,
          id: groups.id,
          name: groups.name,
          minAge: groups.minAge,
          maxAge: groups.maxAge,
          maxCapacity: groups.maxCapacity,
          isActive: groups.isActive,
          assignedAt: teacherGroups.assignedAt,
        })
        .from(teacherGroups)
        .innerJoin(groups, eq(teacherGroups.groupId, groups.id))
        .where(inArray(teacherGroups.teacherId, teacherIds))
        .orderBy(groups.name, groups.id)
        .all();
      const result = new Map<number, TeacherGroup[]>();

      for (const { teacherId, ...group } of rows) {
        const teacherGroups = result.get(teacherId) ?? [];
        teacherGroups.push(group);
        result.set(teacherId, teacherGroups);
      }

      return result;
    },
  };
}