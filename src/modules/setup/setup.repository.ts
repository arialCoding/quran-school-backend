import { eq } from "drizzle-orm";
import type { DbExecutor } from "../../config/database";
import { schoolSettings } from "../../db/schema";
import type { SchoolInfoInput } from "./setup.schemas";

const SCHOOL_ROW_ID = 1;

const publicColumns = {
  name: schoolSettings.name,
  directorName: schoolSettings.directorName,
  phone: schoolSettings.phone,
  address: schoolSettings.address,
  updatedAt: schoolSettings.updatedAt,
};

export function createSetupRepository(db: DbExecutor) {
  return {
    findSchool() {
      return db
        .select(publicColumns)
        .from(schoolSettings)
        .where(eq(schoolSettings.id, SCHOOL_ROW_ID))
        .get();
    },

    createSchool(values: SchoolInfoInput): void {
      db.insert(schoolSettings)
        .values({ id: SCHOOL_ROW_ID, ...values })
        .run();
    },

    updateSchool(values: Partial<SchoolInfoInput>, nowIso: string): void {
      db.update(schoolSettings)
        .set({ ...values, updatedAt: nowIso })
        .where(eq(schoolSettings.id, SCHOOL_ROW_ID))
        .run();
    },
  };
}

export type SetupRepository = ReturnType<typeof createSetupRepository>;
