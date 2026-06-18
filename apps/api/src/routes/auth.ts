import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { env } from "../config/env";
import { asyncHandler } from "../lib/async-handler";
import { signAccessToken, verifyPassword } from "../lib/auth";
import { authenticate } from "../middleware/auth";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
});

export const authRouter = Router();

authRouter.post(
  "/login",
  asyncHandler(async (request, response) => {
    const body = loginSchema.parse(request.body);
    const user = await prisma.user.findUnique({
      where: { email: body.email.toLowerCase() },
      include: { department: true, agentStatus: true }
    });

    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      return response.status(401).json({ message: "Invalid email or password." });
    }

    if (user.status !== "ACTIVE") {
      return response.status(403).json({ message: "User account is not active." });
    }

    const token = signAccessToken(user);
    return response.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        department: user.department,
        agentStatus: user.agentStatus
      },
      forcePasswordChange: env.NODE_ENV === "production" && user.email === "admin@customersupportteam.com"
    });
  })
);

authRouter.post("/logout", authenticate, (_request, response) => {
  response.json({ message: "Logged out." });
});

authRouter.get(
  "/me",
  authenticate,
  asyncHandler(async (request, response) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user?.id },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        department: true,
        agentStatus: true,
        createdAt: true
      }
    });

    response.json({ user });
  })
);
