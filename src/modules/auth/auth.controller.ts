import { getAuth } from "../../middleware/authenticate";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { sendSuccess } from "../../shared/utils/response";
import type { ChangePasswordInput, LoginInput } from "./auth.schemas";
import type { AuthService } from "./auth.service";

export function createAuthController(service: AuthService) {
  return {
    login: asyncHandler(async (req, res) => {
      const { username, password } = req.body as LoginInput;
      sendSuccess(res, await service.login(username, password), { message: "Login successful" });
    }),

    logout: asyncHandler(async (req, res) => {
      service.logout(getAuth(req).sessionId);
      res.status(204).send();
    }),

    me: asyncHandler(async (req, res) => {
      const { userId, username, role } = getAuth(req);
      sendSuccess(res, { id: userId, username, role });
    }),

    changePassword: asyncHandler(async (req, res) => {
      const { currentPassword, newPassword } = req.body as ChangePasswordInput;
      await service.changePassword(getAuth(req), currentPassword, newPassword);
      sendSuccess(res, null, { message: "Password changed successfully" });
    }),
  };
}