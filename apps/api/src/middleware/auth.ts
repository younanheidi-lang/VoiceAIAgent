import type { NextFunction, Request, Response } from "express";
import type { Role, User } from "@prisma/client";
import { prisma } from "../config/prisma";
import { verifyAccessToken } from "../lib/auth";

declare global {
  namespace Express {
    interface Request {
      user?: Pick<User, "id" | "email" | "name" | "role" | "departmentId" | "status">;
    }
  }
}

export async function authenticate(request: Request, response: Response, next: NextFunction) {
  const authorization = request.header("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : undefined;

  if (!token) {
    return response.status(401).json({ message: "Authentication token is required." });
  }

  try {
    const payload = verifyAccessToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, name: true, role: true, departmentId: true, status: true }
    });

    if (!user || user.status !== "ACTIVE") {
      return response.status(401).json({ message: "User is not active." });
    }

    request.user = user;
    return next();
  } catch {
    return response.status(401).json({ message: "Invalid or expired token." });
  }
}

export function authorize(...roles: Role[]) {
  return (request: Request, response: Response, next: NextFunction) => {
    if (!request.user) {
      return response.status(401).json({ message: "Authentication required." });
    }

    if (!roles.includes(request.user.role)) {
      return response.status(403).json({ message: "You do not have permission for this action." });
    }

    return next();
  };
}
