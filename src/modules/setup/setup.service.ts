import type { AppDatabase } from "../../config/database";
import { BadRequestError, ConflictError, NotFoundError } from "../../shared/errors/AppError";
import { hashPassword } from "../../shared/utils/password";
import { createAuditRepository } from "../audit/audit.repository";
import { createAuthRepository } from "../auth/auth.repository";
import { createSetupRepository } from "./setup.repository";
import type { InitialSetupInput, SchoolUpdateInput } from "./setup.schemas";

type Tx = Parameters<Parameters<AppDatabase["transaction"]>[0]>[0];

export function createSetupService(db: AppDatabase) {
  const repos = (tx: Tx) => ({
    auth: createAuthRepository(tx),
    setup: createSetupRepository(tx),
    audit: createAuditRepository(tx),
  });

  return {
    /** First-run setup is needed only while no administrator exists. */
    status() {
      return { needsSetup: !createAuthRepository(db).adminExists() };
    },

    /**
     * Creates the supervisor (ADMIN) account and the school profile in one
     * transaction. Permanently disabled once an administrator exists.
     */
    async initialize({ admin, school }: InitialSetupInput) {
      if (createAuthRepository(db).adminExists()) {
        throw new ConflictError("The application is already set up", "SETUP_ALREADY_COMPLETED");
      }
      const passwordHash = await hashPassword(admin.password); // async work stays outside the transaction

      return db.transaction((tx) => {
        const { auth, setup, audit } = repos(tx);
        // Re-check inside the transaction: SQLite serializes writers, so only one
        // concurrent setup request can pass this point.
        if (auth.adminExists() || setup.findSchool()) {
          throw new ConflictError("The application is already set up", "SETUP_ALREADY_COMPLETED");
        }
        if (auth.findUserByUsername(admin.username)) {
          throw new ConflictError("Username is already taken", "USERNAME_TAKEN");
        }

        const user = auth.createUser({ username: admin.username, passwordHash, role: "ADMIN" });
        setup.createSchool(school);
        audit.log({
          userId: user.id,
          action: "INITIAL_SETUP_COMPLETED",
          entityType: "school",
          entityId: 1,
          details: { username: user.username, schoolName: school.name },
        });

        return {
          user: { id: user.id, username: user.username, role: user.role },
          school: setup.findSchool(),
        };
      });
    },

    getSchool() {
      const school = createSetupRepository(db).findSchool();
      if (!school) throw new NotFoundError("School information not found", "SCHOOL_NOT_FOUND");
      return school;
    },

    updateSchool(actorId: number, input: SchoolUpdateInput) {
      return db.transaction((tx) => {
        const setup = createSetupRepository(tx);
        const current = setup.findSchool();

        if (!current) {
          if (!input.name) {
            throw new BadRequestError(
              "School name is required when creating the school profile",
              "SCHOOL_NAME_REQUIRED",
            );
          }
          setup.createSchool({
            name: input.name,
            directorName: input.directorName ?? null,
            phone: input.phone ?? null,
            address: input.address ?? null,
          });
        } else {
          setup.updateSchool(input, new Date().toISOString());
        }

        repos(tx).audit.log({
          userId: actorId,
          action: "SCHOOL_UPDATED",
          entityType: "school",
          entityId: 1,
          details: { fields: Object.keys(input) },
        });

        return setup.findSchool();
      });
    },
  };
}

export type SetupService = ReturnType<typeof createSetupService>;
