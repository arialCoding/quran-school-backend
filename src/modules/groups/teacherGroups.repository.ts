import { and, eq } from "drizzle-orm";
import type { DbExecutor } from "../../config/database";
import { groups, teacherGroups, teachers } from "../../db/schema";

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
  };
}