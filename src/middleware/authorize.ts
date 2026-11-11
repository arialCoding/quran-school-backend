import type { RequestHandler } from "express";
import { ForbiddenError, UnauthorizedError } from "../shared/errors/AppError";
import type { Role } from "../shared/types/auth";

export function authorize(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.auth) return next(new UnauthorizedError());
    if (!roles.includes(req.auth.role)) return next(new ForbiddenError());
    next();
  };
}