import { type RequestHandler, Router } from "express";
import { rateLimit } from "express-rate-limit";
import { env } from "../../config/env";
import { validate } from "../../middleware/validate";
import { AppError } from "../../shared/errors/AppError";
import type { AuthRepository } from "./auth.repository";
import { createAuthController } from "./auth.controller";
import { changePasswordSchema, loginSchema } from "./auth.schemas";
import { createAuthService } from "./auth.service";

interface AuthRouterDeps {
  repo: AuthRepository;
  authenticate: RequestHandler;
}

export function createAuthRouter({ repo, authenticate }: AuthRouterDeps): Router {
  const controller = createAuthController(createAuthService(repo, env.SESSION_DURATION_HOURS));

  // Only failed attempts count towards the limit.
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => env.NODE_ENV === "test",
    handler: (_req, _res, next) =>
      next(new AppError(429, "TOO_MANY_REQUESTS", "Too many login attempts, try again later")),
  });

  const router = Router();
  router.post("/login", loginLimiter, validate(loginSchema), controller.login);
  router.post("/logout", authenticate, controller.logout);
  router.get("/me", authenticate, controller.me);
  router.post(
    "/change-password",
    authenticate,
    validate(changePasswordSchema),
    controller.changePassword,
  );
  return router;
}