import type { DbExecutor } from "../../config/database";
import { auditLogs } from "../../db/schema";

export interface AuditEntry {
  userId: number | null;
  action: string;
  entityType: string;
  entityId: number | null;
  details?: Record<string, unknown>;
}

export function createAuditRepository(db: DbExecutor) {
  return {
    log(entry: AuditEntry): void {
      db.insert(auditLogs)
        .values({
          userId: entry.userId,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId,
          details: entry.details ? JSON.stringify(entry.details) : null,
        })
        .run();
    },
  };
}