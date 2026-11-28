import { and, eq, gt, isNull, ne } from "drizzle-orm";
import { authSessions, type NewAuthSession, type NewUser, teachers, users } from "../../db/schema";
import type { DbExecutor } from "../../config/database";

export function createAuthRepository(db: DbExecutor) {
    return {
    findUserByUsername(username: string) {
      return db.select().from(users).where(eq(users.username, username)).get();
    },

    findUserById(id: number) {
      return db.select().from(users).where(eq(users.id, id)).get();
    },

    findTeacherIdByUserId(userId: number) {
      return db
        .select({ id: teachers.id })
        .from(teachers)
        .where(eq(teachers.userId, userId))
        .get()?.id;
    },

    adminExists(): boolean {
      return (
        db.select({ id: users.id }).from(users).where(eq(users.role, "ADMIN")).limit(1).get() !==
        undefined
      );
    },

    createUser(values: NewUser) {
      return db.insert(users).values(values).returning().get();
    },

    createSession(values: NewAuthSession): void {
      db.insert(authSessions).values(values).run();
    },

    findActiveSession(tokenHash: string, nowIso: string) {
      return db
        .select({
          sessionId: authSessions.id,
          userId: users.id,
          username: users.username,
          role: users.role,
        })
        .from(authSessions)
        .innerJoin(users, eq(authSessions.userId, users.id))
        .where(
          and(
            eq(authSessions.tokenHash, tokenHash),
            isNull(authSessions.revokedAt),
            gt(authSessions.expiresAt, nowIso),
            eq(users.isActive, true),
          ),
        )
        .get();
    },

    revokeSession(sessionId: number, nowIso: string): void {
      db.update(authSessions)
        .set({ revokedAt: nowIso })
        .where(and(eq(authSessions.id, sessionId), isNull(authSessions.revokedAt)))
        .run();
    },

    revokeOtherSessions(userId: number, keepSessionId: number, nowIso: string): void {
      db.update(authSessions)
        .set({ revokedAt: nowIso })
        .where(
          and(
            eq(authSessions.userId, userId),
            ne(authSessions.id, keepSessionId),
            isNull(authSessions.revokedAt),
          ),
        )
        .run();
    },

    revokeAllSessions(userId: number, nowIso: string): void {
      db.update(authSessions)
        .set({ revokedAt: nowIso })
        .where(and(eq(authSessions.userId, userId), isNull(authSessions.revokedAt)))
        .run();
    },

    updatePasswordHash(userId: number, passwordHash: string, nowIso: string): void {
      db.update(users).set({ passwordHash, updatedAt: nowIso }).where(eq(users.id, userId)).run();
    },
  };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;