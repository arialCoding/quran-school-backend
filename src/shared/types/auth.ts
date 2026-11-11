export type Role = "ADMIN" | "TEACHER";

export interface AuthContext {
  userId: number;
  username: string;
  role: Role;
  sessionId: number;
}