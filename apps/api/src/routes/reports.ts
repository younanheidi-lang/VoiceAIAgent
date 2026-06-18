import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../lib/async-handler";

export const reportsRouter = Router();

function rangeFromQuery(query: unknown) {
  const parsed = z
    .object({
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional()
    })
    .parse(query);

  return {
    gte: parsed.from ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
    lte: parsed.to ?? new Date()
  };
}

reportsRouter.get(
  "/calls",
  asyncHandler(async (request, response) => {
    const createdAt = rangeFromQuery(request.query);
    const [total, inbound, outbound, missed, statusDistribution, departmentVolume, averageHandling] = await Promise.all([
      prisma.call.count({ where: { createdAt } }),
      prisma.call.count({ where: { createdAt, direction: "INBOUND" } }),
      prisma.call.count({ where: { createdAt, direction: "OUTBOUND" } }),
      prisma.call.count({ where: { createdAt, status: "MISSED" } }),
      prisma.call.groupBy({ by: ["status"], _count: { status: true }, where: { createdAt } }),
      prisma.call.groupBy({
        by: ["departmentId"],
        _count: { departmentId: true },
        where: { createdAt, departmentId: { not: null } }
      }),
      prisma.call.aggregate({ _avg: { duration: true }, where: { createdAt, duration: { not: null } } })
    ]);

    const departments = await prisma.department.findMany({
      where: { id: { in: departmentVolume.map((item) => item.departmentId).filter(Boolean) as string[] } }
    });

    response.json({
      total,
      inbound,
      outbound,
      missed,
      averageHandlingTime: Math.round(averageHandling._avg.duration ?? 0),
      statusDistribution,
      departmentVolume: departmentVolume.map((item) => ({
        departmentId: item.departmentId,
        departmentName: departments.find((department) => department.id === item.departmentId)?.name ?? "Unassigned",
        calls: item._count.departmentId
      }))
    });
  })
);

reportsRouter.get(
  "/tickets",
  asyncHandler(async (request, response) => {
    const createdAt = rangeFromQuery(request.query);
    const [open, resolved, escalated, byStatus, byPriority, byCategory] = await Promise.all([
      prisma.ticket.count({ where: { createdAt, status: { in: ["OPEN", "IN_PROGRESS", "WAITING_FOR_CUSTOMER"] } } }),
      prisma.ticket.count({ where: { createdAt, status: { in: ["RESOLVED", "CLOSED"] } } }),
      prisma.ticket.count({ where: { createdAt, status: "ESCALATED" } }),
      prisma.ticket.groupBy({ by: ["status"], _count: { status: true }, where: { createdAt } }),
      prisma.ticket.groupBy({ by: ["priority"], _count: { priority: true }, where: { createdAt } }),
      prisma.ticket.groupBy({ by: ["category"], _count: { category: true }, where: { createdAt } })
    ]);

    response.json({ open, resolved, escalated, byStatus, byPriority, byCategory });
  })
);

reportsRouter.get(
  "/agents",
  asyncHandler(async (_request, response) => {
    const agents = await prisma.user.findMany({
      where: { role: { in: ["SUPPORT_AGENT", "SALES_AGENT", "BILLING_AGENT", "SUPPORT_MANAGER"] } },
      select: {
        id: true,
        name: true,
        role: true,
        department: true,
        agentStatus: true,
        _count: { select: { calls: true, assignedTickets: true } }
      },
      orderBy: { name: "asc" }
    });

    response.json({ agents });
  })
);

reportsRouter.get(
  "/departments",
  asyncHandler(async (_request, response) => {
    const departments = await prisma.department.findMany({
      include: { _count: { select: { calls: true, tickets: true, users: true } } },
      orderBy: { name: "asc" }
    });

    response.json({ departments });
  })
);
