import { and, count, eq, inArray, like } from "drizzle-orm";
import type { DbExecutor } from "../../config/database";
import { groups, teacherGroups } from "../../db/schema";

export type NewGroup = typeof groups.$inferInsert;
export type GroupUpdate = Partial<Pick<NewGroup, "name" | "minAge" | "maxAge" | "maxCapacity">>;

export function createGroupRepository(db: DbExecutor) {
  return {
    create(values: NewGroup) {
      return db.insert(groups).values(values).returning().get();
    },

    findById(id: number) {
      return db.select().from(groups).where(eq(groups.id, id)).get();
    },

    list(params: {
      search?: string;
      isActive?: boolean;
      teacherId?: number; // restrict to groups assigned to this teacher
      limit: number;
      offset: number;
    }) {
      const where = and(
        params.search ? like(groups.name, `%${params.search}%`) : undefined,
        params.isActive !== undefined ? eq(groups.isActive, params.isActive) : undefined,
        params.teacherId !== undefined
          ? inArray(
              groups.id,
              db
                .select({ id: teacherGroups.groupId })
                .from(teacherGroups)
                .where(eq(teacherGroups.teacherId, params.teacherId)),
            )
          : undefined,
      );

      const items = db
        .select()
        .from(groups)
        .where(where)
        .orderBy(groups.name, groups.id)
        .limit(params.limit)
        .offset(params.offset)
        .all();
      const total = db.select({ total: count() }).from(groups).where(where).get()?.total ?? 0;
      return { items, total };
    },

    update(id: number, values: GroupUpdate, nowIso: string): void {
      db.update(groups)
        .set({ ...values, updatedAt: nowIso })
        .where(eq(groups.id, id))
        .run();
    },

    setActive(id: number, isActive: boolean, nowIso: string): void {
      db.update(groups).set({ isActive, updatedAt: nowIso }).where(eq(groups.id, id)).run();
    },
  };
}