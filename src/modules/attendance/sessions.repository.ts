import { and, count, desc, eq, gte, lte } from "drizzle-orm";
import type { DbExecutor } from "../../config/database";
import { sessions } from "../../db/schema";

export type NewSession = typeof sessions.$inferInsert;

export interface SessionView {
  id: number;
  groupId: number;
  teacherId: number | null;
  sessionDate: string;
  startTime: string | null;
  endTime: string | null;
}

const columns = {
  id: sessions.id,
  groupId: sessions.groupId,
  teacherId: sessions.teacherId,
  sessionDate: sessions.sessionDate,
  startTime: sessions.startTime,
  endTime: sessions.endTime,
};

export function createSessionRepository(db: DbExecutor) {
  const whereFor = (filters: { groupId?: number; from?: string; to?: string }) =>
    and(
      filters.groupId !== undefined ? eq(sessions.groupId, filters.groupId) : undefined,
      filters.from !== undefined ? gte(sessions.sessionDate, filters.from) : undefined,
      filters.to !== undefined ? lte(sessions.sessionDate, filters.to) : undefined,
    );

  return {
    create(values: NewSession) {
      return db.insert(sessions).values(values).returning({ id: sessions.id }).get();
    },

    findById(id: number): SessionView | undefined {
      return db.select(columns).from(sessions).where(eq(sessions.id, id)).get();
    },

    list(params: {
      groupId: number;
      from?: string;
      to?: string;
      limit: number;
      offset: number;
    }): { items: SessionView[]; total: number } {
      const where = whereFor(params);

      const items = db
        .select(columns)
        .from(sessions)
        .where(where)
        .orderBy(desc(sessions.sessionDate), desc(sessions.startTime), desc(sessions.id))
        .limit(params.limit)
        .offset(params.offset)
        .all();

      const total =
        db.select({ total: count() }).from(sessions).where(where).get()?.total ?? 0;

      return { items, total };
    },

    listForDay(groupId: number, date: string): SessionView[] {
      return db
        .select(columns)
        .from(sessions)
        .where(and(eq(sessions.groupId, groupId), eq(sessions.sessionDate, date)))
        .orderBy(desc(sessions.sessionDate), desc(sessions.startTime), desc(sessions.id))
        .all();
    },
  };
}
