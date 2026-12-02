import { and, count, desc, eq, gte, inArray, lte } from "drizzle-orm";
import type { DbExecutor } from "../../config/database";
import { memorizationRecords, teacherGroups } from "../../db/schema";

export type NewMemorizationRecord = typeof memorizationRecords.$inferInsert;
export type MemorizationUpdate = Partial<
  Omit<NewMemorizationRecord, "id" | "studentId" | "groupId" | "teacherId" | "createdAt">
>;

export type MemorizationRecordType = "NEW" | "REVISION";

export interface MemorizationView {
  id: number;
  studentId: number;
  teacherId: number | null;
  groupId: number;
  type: MemorizationRecordType;
  startSurahNumber: number;
  startVerse: number;
  endSurahNumber: number;
  endVerse: number;
  evaluation: number | null;
  notes: string | null;
  sessionDate: string;
  createdAt: string;
}

interface ListFilters {
  studentId?: number;
  groupId?: number;
  type?: MemorizationRecordType;
  from?: string;
  to?: string;
  teacherId?: number;
}

const columns = {
  id: memorizationRecords.id,
  studentId: memorizationRecords.studentId,
  teacherId: memorizationRecords.teacherId,
  groupId: memorizationRecords.groupId,
  type: memorizationRecords.recordType,
  startSurahNumber: memorizationRecords.startSurahNumber,
  startVerse: memorizationRecords.startVerse,
  endSurahNumber: memorizationRecords.endSurahNumber,
  endVerse: memorizationRecords.endVerse,
  evaluation: memorizationRecords.evaluation,
  notes: memorizationRecords.notes,
  sessionDate: memorizationRecords.sessionDate,
  createdAt: memorizationRecords.createdAt,
};

export function createMemorizationRepository(db: DbExecutor) {
  const whereFor = (filters: ListFilters) =>
    and(
      filters.studentId !== undefined
        ? eq(memorizationRecords.studentId, filters.studentId)
        : undefined,
      filters.groupId !== undefined
        ? eq(memorizationRecords.groupId, filters.groupId)
        : undefined,
      filters.type !== undefined
        ? eq(memorizationRecords.recordType, filters.type)
        : undefined,
      filters.from !== undefined
        ? gte(memorizationRecords.sessionDate, filters.from)
        : undefined,
      filters.to !== undefined ? lte(memorizationRecords.sessionDate, filters.to) : undefined,
      filters.teacherId !== undefined
        ? inArray(
            memorizationRecords.groupId,
            db
              .select({ id: teacherGroups.groupId })
              .from(teacherGroups)
              .where(eq(teacherGroups.teacherId, filters.teacherId)),
          )
        : undefined,
    );

  return {
    create(values: NewMemorizationRecord) {
      return db
        .insert(memorizationRecords)
        .values(values)
        .returning({ id: memorizationRecords.id })
        .get();
    },

    findById(id: number): MemorizationView | undefined {
      return db
        .select(columns)
        .from(memorizationRecords)
        .where(eq(memorizationRecords.id, id))
        .get();
    },

    list(params: ListFilters & { limit: number; offset: number }) {
      const where = whereFor(params);

      const items = db
        .select(columns)
        .from(memorizationRecords)
        .where(where)
        .orderBy(desc(memorizationRecords.sessionDate), desc(memorizationRecords.id))
        .limit(params.limit)
        .offset(params.offset)
        .all();

      const total =
        db.select({ total: count() }).from(memorizationRecords).where(where).get()?.total ?? 0;

      return { items, total };
    },

    listAll(filters: ListFilters): MemorizationView[] {
      return db
        .select(columns)
        .from(memorizationRecords)
        .where(whereFor(filters))
        .orderBy(desc(memorizationRecords.sessionDate), desc(memorizationRecords.id))
        .all();
    },

    listForStudents(params: { studentIds: number[]; teacherId?: number; from?: string; to?: string }) {
      if (params.studentIds.length === 0) return [];
      return db
        .select(columns)
        .from(memorizationRecords)
        .where(
          and(
            inArray(memorizationRecords.studentId, params.studentIds),
            params.teacherId !== undefined
              ? inArray(
                  memorizationRecords.groupId,
                  db
                    .select({ id: teacherGroups.groupId })
                    .from(teacherGroups)
                    .where(eq(teacherGroups.teacherId, params.teacherId)),
                )
              : undefined,
            params.from !== undefined ? gte(memorizationRecords.sessionDate, params.from) : undefined,
            params.to !== undefined ? lte(memorizationRecords.sessionDate, params.to) : undefined,
          ),
        )
        .all();
    },

    update(id: number, values: MemorizationUpdate): void {
      db.update(memorizationRecords).set(values).where(eq(memorizationRecords.id, id)).run();
    },
  };
}
