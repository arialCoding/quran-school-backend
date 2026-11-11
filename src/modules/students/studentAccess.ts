import type { DbExecutor } from "../../config/database";
import { NotFoundError } from "../../shared/errors/AppError";
import type { AuthContext } from "../../shared/types/auth";
import { createEnrollmentRepository } from "../enrollments/enrollments.repository";
import { createTeacherGroupRepository } from "../groups/teacherGroups.repository";
import { createTeacherRepository } from "../teachers/teachers.repository";

export function createStudentAccess(db: DbExecutor) {
  const teachers = createTeacherRepository(db);
  const links = createTeacherGroupRepository(db);
  const enrollments = createEnrollmentRepository(db);

  return {
    /**
     * Admins: always. Teachers: only if the student is actively enrolled in one of their groups.
     * Anything else looks like a missing student (404).
     */
    assertCanAccessStudent(auth: AuthContext, studentId: number): void {
      if (auth.role === "ADMIN") return;
      const teacher = teachers.findByUserId(auth.userId);
      const active = enrollments.findActiveByStudent(studentId);
      if (!teacher || !active || !links.isAssigned(teacher.id, active.groupId)) {
        throw new NotFoundError("Student not found", "STUDENT_NOT_FOUND");
      }
    },
  };
}