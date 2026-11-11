import type { Response } from "express";

export interface SuccessBody<T> {
  success: true;
  data: T;
  message?: string;
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  options: { status?: number; message?: string } = {},
): Response {
  const body: SuccessBody<T> = { success: true, data };
  if (options.message) body.message = options.message;
  return res.status(options.status ?? 200).json(body);
}
