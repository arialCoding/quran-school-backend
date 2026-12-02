import { and, count, desc, eq, gte, inArray, isNull, lte, max, or } from "drizzle-orm";
import type { DbExecutor } from "../../config/database";
import { enrollments, groups, students } from "../../db/schema";

export type NewEnrollment = typeof enrollments.$inferInsert;

const viewColumns = {
  id: enrollments.id,
  studentId: enrollments.studentId,
  groupId: enrollments.groupId,
  groupName: groups.name,
  startDate: enrollments.startDate,
  endDate: enrollments.endDate,
  status: enrollments.status,
};

export function createEnrollmentRepository(db: DbExecutor) {
  return {
    create(values: NewEnrollment) {
      return db.insert(enrollments).values(values).returning({ id: enrollments.id }).get();
    },

    findById(id: number) {
      return db.select().from(enrollments).where(eq(enrollments.id, id)).get();
    },

    findViewById(id: number) {
      return db
        .select(viewColumns)
        .from(enrollments)
        .innerJoin(groups, eq(enrollments.groupId, groups.id))
        .where(eq(enrollments.id, id))
        .get();
    },

    findActiveByStudent(studentId: number) {
      return db
        .select()
        .from(enrollments)
        .where(and(eq(enrollments.studentId, studentId), eq(enrollments.status, "ACTIVE")))
        .get();
    },

    /**
       * Returns the enrollment of `studentId` in `groupId` that covers `date`.
       * Active enrollments have no end date; completed enrollments are historical.
    */
   
    findCoveringByStudentAndGroup(studentId: number, groupId: number, date: string) {
      return db
        .select()
        .from(enrollments)
        .where(
          and(
            eq(enrollments.studentId, studentId),
            eq(enrollments.groupId, groupId),
            lte(enrollments.startDate, date),
            or(isNull(enrollments.endDate), gte(enrollments.endDate, date)),
          ),
        )
        .get();
    },

    countActiveInGroup(groupId: number): number {
      return (
        db
          .select({ total: count() })
          .from(enrollments)
          .where(and(eq(enrollments.groupId, groupId), eq(enrollments.status, "ACTIVE")))
          .get()?.total ?? 0
      );
    },

    countActiveByGroups(groupIds: number[]): Map<number, number> {
      if (groupIds.length === 0) return new Map();
      const rows = db
        .select({ groupId: enrollments.groupId, total: count() })
        .from(enrollments)
        .where(and(inArray(enrollments.groupId, groupIds), eq(enrollments.status, "ACTIVE")))
        .groupBy(enrollments.groupId)
        .all();
      return new Map(rows.map((row) => [row.groupId, Number(row.total)]));
    },

    latestEndDate(studentId: number): string | null {
      return (
        db
          .select({ last: max(enrollments.endDate) })
          .from(enrollments)
          .where(eq(enrollments.studentId, studentId))
          .get()?.last ?? null
      );
    },

    listByStudent(studentId: number) {
      return db
        .select(viewColumns)
        .from(enrollments)
        .innerJoin(groups, eq(enrollments.groupId, groups.id))
        .where(eq(enrollments.studentId, studentId))
        .orderBy(desc(enrollments.startDate), desc(enrollments.id))
        .all();
    },

    listStudentsCoveringGroup(groupId: number, date: string) {
      return db
        .select({
          id: students.id,
          firstName: students.firstName,
          lastName: students.lastName,
          dateOfBirth: students.dateOfBirth,
          guardianPhone: students.guardianPhone,
          schoolLevel: students.schoolLevel,
          initialMemorization: students.initialMemorization,
          isArchived: students.isArchived,
          createdAt: students.createdAt,
          updatedAt: students.updatedAt,
          currentGroup: {
            id: groups.id,
            name: groups.name,
            enrollmentId: enrollments.id,
            startDate: enrollments.startDate,
          },
        })
        .from(enrollments)
        .innerJoin(students, eq(enrollments.studentId, students.id))
        .innerJoin(groups, eq(enrollments.groupId, groups.id))
        .where(
          and(
            eq(enrollments.groupId, groupId),
            eq(students.isArchived, false),
            lte(enrollments.startDate, date),
            or(isNull(enrollments.endDate), gte(enrollments.endDate, date)),
          ),
        )
        .orderBy(students.lastName, students.firstName, students.id)
        .all();
    },

    end(id: number, endDate: string): void {
      db.update(enrollments)
        .set({ status: "COMPLETED", endDate })
        .where(eq(enrollments.id, id))
        .run();
    },

    /** Ends the student's active enrollment, if any. Returns its id. */
    endActiveByStudent(studentId: number, endDate: string): number | undefined {
      return db
        .update(enrollments)
        .set({ status: "COMPLETED", endDate })
        .where(and(eq(enrollments.studentId, studentId), eq(enrollments.status, "ACTIVE")))
        .returning({ id: enrollments.id })
        .get()?.id;
    },
  };
}
