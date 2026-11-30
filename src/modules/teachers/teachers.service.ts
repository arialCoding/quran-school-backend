import type { AppDatabase } from "../../config/database";
import { ConflictError, NotFoundError } from "../../shared/errors/AppError";
import { paginate } from "../../shared/utils/pagination";
import { hashPassword } from "../../shared/utils/password";
import type { ListQuery } from "../../shared/utils/schemas";
import { createAuditRepository } from "../audit/audit.repository";
import { createAuthRepository } from "../auth/auth.repository";
import { createTeacherRepository } from "./teachers.repository";
import type { CreateTeacherInput, UpdateTeacherInput } from "./teachers.schemas";
import { createTeacherGroupRepository } from "../groups/teacherGroups.repository";


function must<T>(row: T | undefined): T {
  if (!row) throw new NotFoundError("Teacher not found", "TEACHER_NOT_FOUND");
  return row;
}

export function createTeacherService(db: AppDatabase) {
  const repos = (tx: Parameters<Parameters<AppDatabase["transaction"]>[0]>[0]) => ({
    auth: createAuthRepository(tx),
    teachers: createTeacherRepository(tx),
    audit: createAuditRepository(tx),
  });

  return {
    async create(actorId: number, input: CreateTeacherInput) {
      const { username, password, ...profile } = input;
      const passwordHash = await hashPassword(password); // async work stays outside the transaction

      return db.transaction((tx) => {
        const { auth, teachers, audit } = repos(tx);
        if (auth.findUserByUsername(username)) {
          throw new ConflictError("Username is already taken", "USERNAME_TAKEN");
        }
        const user = auth.createUser({ username, passwordHash, role: "TEACHER" });
        const { id } = teachers.create({ userId: user.id, ...profile });
        audit.log({
          userId: actorId,
          action: "TEACHER_CREATED",
          entityType: "teacher",
          entityId: id,
          details: { username },
        });
        return must(teachers.findById(id));
      });
    },

    list({ page, limit, search }: ListQuery) {
      const { items, total } = createTeacherRepository(db).list({
        search,
        limit,
        offset: (page - 1) * limit,
      });
      const groupsByTeacher = createTeacherGroupRepository(db).listGroupsOfTeachers(
        items.map(({ id }) => id),
      );
      const itemsWithGroups = items.map((teacher) => ({
        ...teacher,
        groups: groupsByTeacher.get(teacher.id) ?? [],
      }));
      return paginate(itemsWithGroups, total, page, limit);
    },

    get(id: number) {
      return must(createTeacherRepository(db).findById(id));
    },

    groups(id: number) {
      must(createTeacherRepository(db).findById(id));
      return createTeacherGroupRepository(db).listGroupsOfTeacher(id);
    },

    update(actorId: number, id: number, input: UpdateTeacherInput) {
      return db.transaction((tx) => {
        const { teachers, audit } = repos(tx);
        must(teachers.findById(id));
        teachers.update(id, input, new Date().toISOString());
        audit.log({
          userId: actorId,
          action: "TEACHER_UPDATED",
          entityType: "teacher",
          entityId: id,
          details: { fields: Object.keys(input) }, // names only, never values
        });
        return must(teachers.findById(id));
      });
    },

    deactivate(actorId: number, id: number) {
      return db.transaction((tx) => {
        const { auth, teachers, audit } = repos(tx);
        const teacher = must(teachers.findById(id));
        if (!teacher.isActive) {
          throw new ConflictError("Teacher is already deactivated", "ALREADY_DEACTIVATED");
        }
        const now = new Date().toISOString();
        teachers.setAccountActive(teacher.userId, false, now);
        auth.revokeAllSessions(teacher.userId, now);
        audit.log({
          userId: actorId,
          action: "TEACHER_DEACTIVATED",
          entityType: "teacher",
          entityId: id,
        });
        return must(teachers.findById(id));
      });
    },

    async resetPassword(actorId: number, id: number, newPassword: string) {
      const passwordHash = await hashPassword(newPassword);
      db.transaction((tx) => {
        const { auth, teachers, audit } = repos(tx);
        const teacher = must(teachers.findById(id));
        const now = new Date().toISOString();
        auth.updatePasswordHash(teacher.userId, passwordHash, now);
        auth.revokeAllSessions(teacher.userId, now);
        audit.log({
          userId: actorId,
          action: "TEACHER_PASSWORD_RESET",
          entityType: "teacher",
          entityId: id,
        });
      });
    },
  };
}

export type TeacherService = ReturnType<typeof createTeacherService>;