import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from "../../shared/errors/AppError";
import type { AuthContext } from "../../shared/types/auth";
import { hashPassword, verifyPassword } from "../../shared/utils/password";
import { generateToken, hashToken } from "../../shared/utils/token";
import { passwordSchema, usernameSchema } from "./auth.schemas";
import type { AuthRepository } from "./auth.repository";

export function createAuthService(repo: AuthRepository, sessionHours: number) {
  // Verifying against a dummy hash for unknown usernames keeps timing similar.
  let dummyHash: Promise<string> | undefined;
  const getDummyHash = () => (dummyHash ??= hashPassword("not-a-real-password-1"));

  const userPayload = (user: { id: number; username: string; role: "ADMIN" | "TEACHER" }) => ({
    id: user.id,
    username: user.username,
    role: user.role,
    teacherId: user.role === "TEACHER" ? repo.findTeacherIdByUserId(user.id) ?? null : null,
  });

  return {
    async login(username: string, password: string) {
      const user = repo.findUserByUsername(username);
      const valid = await verifyPassword(user?.passwordHash ?? (await getDummyHash()), password);
      if (!user || !valid) {
        throw new UnauthorizedError("Invalid username or password", "INVALID_CREDENTIALS");
      }
      if (!user.isActive) {
        throw new ForbiddenError("This account is disabled", "ACCOUNT_DISABLED");
      }

      const token = generateToken();
      const expiresAt = new Date(Date.now() + sessionHours * 3_600_000).toISOString();
      repo.createSession({ userId: user.id, tokenHash: hashToken(token), expiresAt });

      return {
        token, // returned only once; only its hash is stored
        expiresAt,
        user: userPayload(user),
      };
    },

    currentUser(auth: AuthContext) {
      return userPayload({ id: auth.userId, username: auth.username, role: auth.role });
    },

    logout(sessionId: number): void {
      repo.revokeSession(sessionId, new Date().toISOString());
    },

    async changePassword(auth: AuthContext, currentPassword: string, newPassword: string) {
      const user = repo.findUserById(auth.userId);
      if (!user || !(await verifyPassword(user.passwordHash, currentPassword))) {
        throw new BadRequestError("Current password is incorrect", "INVALID_CURRENT_PASSWORD");
      }
      const now = new Date().toISOString();
      repo.updatePasswordHash(user.id, await hashPassword(newPassword), now);
      repo.revokeOtherSessions(user.id, auth.sessionId, now);
    },

    async createInitialAdmin(username: string, password: string) {
      const validUsername = usernameSchema.parse(username);
      const validPassword = passwordSchema.parse(password);
      if (repo.adminExists()) {
        throw new ConflictError("An administrator already exists", "ADMIN_ALREADY_EXISTS");
      }
      const user = repo.createUser({
        username: validUsername,
        passwordHash: await hashPassword(validPassword),
        role: "ADMIN",
      });
      return { id: user.id, username: user.username, role: user.role };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;