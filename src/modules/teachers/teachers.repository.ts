import { count, eq, like, or } from "drizzle-orm";
import type { DbExecutor } from "../../config/database";
import { teachers, users } from "../../db/schema";

// Explicit column list: the password hash is never selected.
const teacherColumns = {
  id: teachers.id,
  userId: teachers.userId,
  username: users.username,
  isActive: users.isActive,
  firstName: teachers.firstName,
  lastName: teachers.lastName,
  dateOfBirth: teachers.dateOfBirth,
  phone: teachers.phone,
  email: teachers.email,
  profession: teachers.profession,
  createdAt: teachers.createdAt,
  updatedAt: teachers.updatedAt,
};

export type NewTeacher = typeof teachers.$inferInsert;
export type TeacherUpdate = Partial<Omit<NewTeacher, "id" | "userId" | "createdAt" | "updatedAt">>;

export function createTeacherRepository(db: DbExecutor) {
  return {
    create(values: NewTeacher) {
      return db.insert(teachers).values(values).returning({ id: teachers.id }).get();
    },

    findById(id: number) {
      return db
        .select(teacherColumns)
        .from(teachers)
        .innerJoin(users, eq(teachers.userId, users.id))
        .where(eq(teachers.id, id))
        .get();
    },

    findByUserId(userId: number) {
      return db
        .select(teacherColumns)
        .from(teachers)
        .innerJoin(users, eq(teachers.userId, users.id))
        .where(eq(teachers.userId, userId))
        .get();
    },

    list(params: { search?: string; limit: number; offset: number }) {
      const pattern = params.search ? `%${params.search}%` : undefined;
      const where = pattern
        ? or(
          like(teachers.firstName, pattern),
          like(teachers.lastName, pattern),
          like(users.username, pattern),
        )
        : undefined;

      const items = db
        .select(teacherColumns)
        .from(teachers)
        .innerJoin(users, eq(teachers.userId, users.id))
        .where(where)
        .orderBy(teachers.lastName, teachers.firstName, teachers.id)
        .limit(params.limit)
        .offset(params.offset)
        .all();

      const total =
        db
          .select({ total: count() })
          .from(teachers)
          .innerJoin(users, eq(teachers.userId, users.id))
          .where(where)
          .get()?.total ?? 0;

      return { items, total };
    },

    update(id: number, values: TeacherUpdate, nowIso: string): void {
      db.update(teachers)
        .set({ ...values, updatedAt: nowIso })
        .where(eq(teachers.id, id))
        .run();
    },

    setAccountActive(userId: number, isActive: boolean, nowIso: string): void {
      db.update(users).set({ isActive, updatedAt: nowIso }).where(eq(users.id, userId)).run();
    },
  };
}