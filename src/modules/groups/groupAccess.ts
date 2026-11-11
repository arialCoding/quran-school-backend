import type { DbExecutor } from "../../config/database";
import { NotFoundError } from "../../shared/errors/AppError";
import type { AuthContext } from "../../shared/types/auth";
import { createTeacherRepository } from "../teachers/teachers.repository";
import { createTeacherGroupRepository } from "./teacherGroups.repository";

export function createGroupAccess(db: DbExecutor) {
  const teachers = createTeacherRepository(db);
  const links = createTeacherGroupRepository(db);

  return {
    /**
     * Admins may access any group. Teachers only groups they are assigned to.
     * Unassigned groups look exactly like missing ones (404) so ids can't be probed.
     */
    assertCanAccessGroup(auth: AuthContext, groupId: number): void {
      if (auth.role === "ADMIN") return;
      const teacher = teachers.findByUserId(auth.userId);
      if (!teacher || !links.isAssigned(teacher.id, groupId)) {
        throw new NotFoundError("Group not found", "GROUP_NOT_FOUND");
      }
    },
  };
}