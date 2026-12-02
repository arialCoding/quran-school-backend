import { and, count, eq, inArray, like, or } from "drizzle-orm";
import type { DbExecutor } from "../../config/database";
import { enrollments, groups, students, teacherGroups } from "../../db/schema";

export type NewStudent = typeof students.$inferInsert;
export type StudentUpdate = Partial<
  Omit<NewStudent, "id" | "isArchived" | "createdAt" | "updatedAt">
>;

const studentColumns = {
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
  groupId: enrollments.groupId,
  groupName: groups.name,
  enrollmentId: enrollments.id,
  enrolledSince: enrollments.startDate,
};

function toView<
  T extends {
    groupId: number | null;
    groupName: string | null;
    enrollmentId: number | null;
    enrolledSince: string | null;
  },
>(row: T) {
  const { groupId, groupName, enrollmentId, enrolledSince, ...student } = row;
  return {
    ...student,
    currentGroup:
      groupId === null
        ? null
        : { id: groupId, name: groupName, enrollmentId, startDate: enrolledSince },
  };
}

export function createStudentRepository(db: DbExecutor) {
  // A student has at most one ACTIVE enrollment (partial unique index), so these joins never duplicate rows.
  const activeEnrollment = and(eq(enrollments.studentId, students.id), eq(enrollments.status, "ACTIVE"));
  const whereFor = (params: {
    search?: string;
    groupId?: number;
    isArchived: boolean;
    teacherId?: number;
  }) => {
    const tokens = (params.search ?? "").split(/\s+/).filter(Boolean);
    return and(
      eq(students.isArchived, params.isArchived),
      ...tokens.map((t) =>
        or(like(students.firstName, `%${t}%`), like(students.lastName, `%${t}%`)),
      ),
      params.groupId !== undefined ? eq(enrollments.groupId, params.groupId) : undefined,
      params.teacherId !== undefined
        ? inArray(
            enrollments.groupId,
            db
              .select({ id: teacherGroups.groupId })
              .from(teacherGroups)
              .where(eq(teacherGroups.teacherId, params.teacherId)),
          )
        : undefined,
    );
  };

  return {
    create(values: NewStudent) {
      return db.insert(students).values(values).returning({ id: students.id }).get();
    },

    findById(id: number) {
      const row = db
        .select(studentColumns)
        .from(students)
        .leftJoin(enrollments, activeEnrollment)
        .leftJoin(groups, eq(groups.id, enrollments.groupId))
        .where(eq(students.id, id))
        .get();
      return row ? toView(row) : undefined;
    },

    list(params: {
      search?: string;
      groupId?: number;
      isArchived: boolean;
      teacherId?: number; // restrict to students actively enrolled in this teacher's groups
      limit: number;
      offset: number;
    }) {
      const where = whereFor(params);

      const items = db
        .select(studentColumns)
        .from(students)
        .leftJoin(enrollments, activeEnrollment)
        .leftJoin(groups, eq(groups.id, enrollments.groupId))
        .where(where)
        .orderBy(students.lastName, students.firstName, students.id)
        .limit(params.limit)
        .offset(params.offset)
        .all()
        .map(toView);

      const total =
        db
          .select({ total: count() })
          .from(students)
          .leftJoin(enrollments, activeEnrollment)
          .where(where)
          .get()?.total ?? 0;

      return { items, total };
    },

    listOptions(params: {
      search?: string;
      groupId?: number;
      isArchived: boolean;
      teacherId?: number;
    }) {
      return db
        .select({ id: students.id, firstName: students.firstName, lastName: students.lastName })
        .from(students)
        .leftJoin(enrollments, activeEnrollment)
        .where(whereFor(params))
        .orderBy(students.lastName, students.firstName, students.id)
        .all();
    },

    update(id: number, values: StudentUpdate, nowIso: string): void {
      db.update(students)
        .set({ ...values, updatedAt: nowIso })
        .where(eq(students.id, id))
        .run();
    },

    setArchived(id: number, nowIso: string): void {
      db.update(students).set({ isArchived: true, updatedAt: nowIso }).where(eq(students.id, id)).run();
    },
  };
}
