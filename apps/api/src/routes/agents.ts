import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../lib/async-handler";
import { hashPassword } from "../lib/auth";
import { requiredParam } from "../lib/request";
import { authorize } from "../middleware/auth";
import { emitRealtimeEvent } from "../realtime";

const agentSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional().nullable(),
  password: z.string().min(8).optional(),
  role: z.enum(["SUPPORT_MANAGER", "SUPPORT_AGENT", "SALES_AGENT", "BILLING_AGENT", "ADMIN"]).default("SUPPORT_AGENT"),
  departmentId: z.string().optional().nullable(),
  status: z.enum(["ACTIVE", "INACTIVE", "SUSPENDED"]).default("ACTIVE")
});

export const agentRouter = Router();

agentRouter.get(
  "/",
  asyncHandler(async (_request, response) => {
    const agents = await prisma.user.findMany({
      where: { role: { in: ["SUPPORT_MANAGER", "SUPPORT_AGENT", "SALES_AGENT", "BILLING_AGENT", "ADMIN"] } },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        department: true,
        agentStatus: true,
        _count: { select: { calls: true, assignedTickets: true } }
      },
      orderBy: { name: "asc" }
    });

    response.json({ agents });
  })
);

agentRouter.post(
  "/",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const body = agentSchema.parse(request.body);
    const user = await prisma.user.create({
      data: {
        name: body.name,
        email: body.email.toLowerCase(),
        phone: body.phone,
        role: body.role,
        departmentId: body.departmentId,
        status: body.status,
        passwordHash: await hashPassword(body.password ?? "ChangeMe@123"),
        agentStatus: { create: { status: "OFFLINE" } }
      },
      include: { department: true, agentStatus: true }
    });

    response.status(201).json({ agent: user });
  })
);

agentRouter.get(
  "/:id",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const agent = await prisma.user.findUnique({
      where: { id },
      include: {
        department: true,
        agentStatus: true,
        calls: { orderBy: { createdAt: "desc" }, take: 20 },
        assignedTickets: { orderBy: { updatedAt: "desc" }, take: 20 }
      }
    });

    if (!agent) {
      return response.status(404).json({ message: "Agent not found." });
    }

    return response.json({ agent });
  })
);

agentRouter.put(
  "/:id",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const body = agentSchema.partial().parse(request.body);
    const id = requiredParam(request);
    const user = await prisma.user.update({
      where: { id },
      data: {
        name: body.name,
        email: body.email?.toLowerCase(),
        phone: body.phone,
        role: body.role,
        departmentId: body.departmentId,
        status: body.status,
        passwordHash: body.password ? await hashPassword(body.password) : undefined
      },
      include: { department: true, agentStatus: true }
    });

    response.json({ agent: user });
  })
);

agentRouter.post(
  "/:id/status",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = z
      .object({
        status: z.enum(["AVAILABLE", "BUSY", "ON_CALL", "AWAY", "OFFLINE"]),
        currentCallId: z.string().optional().nullable()
      })
      .parse(request.body);

    const agentStatus = await prisma.agentStatus.upsert({
      where: { agentId: id },
      create: { agentId: id, status: body.status, currentCallId: body.currentCallId },
      update: { status: body.status, currentCallId: body.currentCallId }
    });

    emitRealtimeEvent("agent_status_changed", agentStatus);
    response.json({ agentStatus });
  })
);
