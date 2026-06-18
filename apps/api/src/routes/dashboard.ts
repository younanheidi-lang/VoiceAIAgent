import { Router } from "express";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../lib/async-handler";

export const dashboardRouter = Router();

const activeCallStatuses = ["DIALING", "RINGING", "ACTIVE", "ON_HOLD", "TRANSFERRING"] as const;
const openTicketStatuses = ["OPEN", "IN_PROGRESS", "WAITING_FOR_CUSTOMER", "ESCALATED"] as const;
const priorityTicketWeights = {
  URGENT: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1
} as const;

function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function endOfToday() {
  const date = new Date();
  date.setHours(23, 59, 59, 999);
  return date;
}

dashboardRouter.get(
  "/stats",
  asyncHandler(async (_request, response) => {
    const today = startOfToday();
    const tonight = endOfToday();
    const todayRange = { gte: today, lte: tonight };

    const [
      totalCallsToday,
      activeCalls,
      missedCalls,
      openComplaints,
      resolvedComplaints,
      pendingCallbacks,
      availableAgents,
      escalatedTickets,
      averageDuration,
      departmentWiseCalls,
      departments
    ] = await Promise.all([
      prisma.call.count({ where: { createdAt: todayRange } }),
      prisma.call.count({ where: { status: { in: [...activeCallStatuses] } } }),
      prisma.call.count({ where: { createdAt: todayRange, status: "MISSED" } }),
      prisma.ticket.count({ where: { status: { in: [...openTicketStatuses] } } }),
      prisma.ticket.count({ where: { status: { in: ["RESOLVED", "CLOSED"] } } }),
      prisma.call.count({ where: { outcome: "CALLBACK_REQUIRED" } }),
      prisma.agentStatus.count({ where: { status: "AVAILABLE" } }),
      prisma.ticket.count({ where: { status: "ESCALATED" } }),
      prisma.call.aggregate({
        _avg: { duration: true },
        where: {
          createdAt: todayRange,
          status: "COMPLETED",
          duration: { not: null }
        }
      }),
      prisma.call.groupBy({
        by: ["departmentId"],
        _count: { _all: true },
        where: { createdAt: todayRange, departmentId: { not: null } }
      }),
      prisma.department.findMany({ where: { isActive: true }, orderBy: { name: "asc" } })
    ]);

    const callCountsByDepartment = new Map(departmentWiseCalls.map((item) => [item.departmentId, item._count._all]));

    response.json({
      totalCallsToday,
      activeCalls,
      missedCalls,
      openComplaints,
      resolvedComplaints,
      pendingCallbacks,
      availableAgents,
      averageCallDuration: Math.round(averageDuration._avg.duration ?? 0),
      escalatedTickets,
      departmentWiseCalls: departments.map((department) => ({
        departmentId: department.id,
        departmentName: department.name,
        calls: callCountsByDepartment.get(department.id) ?? 0
      }))
    });
  })
);

dashboardRouter.get(
  "/live-calls",
  asyncHandler(async (_request, response) => {
    const calls = await prisma.call.findMany({
      where: { status: { in: [...activeCallStatuses] } },
      include: { customer: true, agent: true, department: true, ticket: true },
      orderBy: { startTime: "desc" }
    });

    response.json({ calls });
  })
);

dashboardRouter.get(
  "/priority-tickets",
  asyncHandler(async (_request, response) => {
    const tickets = await prisma.ticket.findMany({
      where: {
        status: { in: [...openTicketStatuses] },
        OR: [{ priority: { in: ["HIGH", "URGENT"] } }, { status: "ESCALATED" }]
      },
      include: { customer: true, department: true, assignedAgent: true, call: true },
      orderBy: [{ updatedAt: "desc" }],
      take: 25
    });

    const sortedTickets = tickets.sort((left, right) => {
      const priorityDelta =
        priorityTicketWeights[right.priority as keyof typeof priorityTicketWeights] -
        priorityTicketWeights[left.priority as keyof typeof priorityTicketWeights];

      if (priorityDelta !== 0) {
        return priorityDelta;
      }

      return new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime();
    });

    response.json({ tickets: sortedTickets });
  })
);
