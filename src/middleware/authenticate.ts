import type { Request, RequestHandler } from "express";
import type { AuthRepository } from "../modules/auth/auth.repository";
import { UnauthorizedError } from "../shared/errors/AppError";
import type { AuthContext } from "../shared/types/auth";
import { hashToken } from "../shared/utils/token";

export function createAuthenticate(repo: AuthRepository): RequestHandler {
  return (req, _res, next) => {
    const [scheme, token] = req.headers.authorization?.split(" ") ?? [];
    if (scheme?.toLowerCase() !== "bearer" || !token) {
      return next(new UnauthorizedError());
    }
    const session = repo.findActiveSession(hashToken(token), new Date().toISOString());
    if (!session) {
      return next(new UnauthorizedError("Invalid or expired session", "INVALID_SESSION"));
    }
    req.auth = session;
    next();
  };
}

/** Use inside handlers that run after `authenticate`. */
export function getAuth(req: Request): AuthContext {
  if (!req.auth) throw new UnauthorizedError();
  return req.auth;
}