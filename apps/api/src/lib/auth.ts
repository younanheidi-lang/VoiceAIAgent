import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Role, User } from "@prisma/client";
import { env } from "../config/env";

export type JwtPayload = {
  sub: string;
  email: string;
  role: Role;
  departmentId?: string | null;
};

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash);
}

export function signAccessToken(user: Pick<User, "id" | "email" | "role" | "departmentId">) {
  const payload: JwtPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    departmentId: user.departmentId
  };

  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: "8h",
    issuer: "customer-support-team-call-center"
  });
}

export function verifyAccessToken(token: string) {
  return jwt.verify(token, env.JWT_SECRET, {
    issuer: "customer-support-team-call-center"
  }) as JwtPayload;
}
