import type { AgentPresence } from "@prisma/client";
import { prisma } from "../config/prisma";
import { HttpError } from "../lib/http-error";
import { emitRealtimeEvent } from "../realtime";

const activeCallStatuses = ["DIALING", "RINGING", "ACTIVE", "ON_HOLD", "TRANSFERRING"] as const;

export type AgentCallLock = {
  agentId: string;
  previousStatus: AgentPresence;
  previousCurrentCallId: string | null;
};

export async function acquireAgentCallLock(agentId: string): Promise<AgentCallLock> {
  const activeCall = await prisma.call.findFirst({
    where: { agentId, status: { in: [...activeCallStatuses] } },
    select: { id: true }
  });

  if (activeCall) {
    throw new HttpError(409, "This agent is already assigned to an active call.");
  }

  const existing = await prisma.agentStatus.findUnique({ where: { agentId } });
  if (!existing) {
    const created = await prisma.agentStatus.create({
      data: { agentId, status: "BUSY", currentCallId: null }
    });

    emitRealtimeEvent("agent_status_changed", created);
    return { agentId, previousStatus: "AVAILABLE", previousCurrentCallId: null };
  }

  if (existing.currentCallId) {
    const currentCall = await prisma.call.findUnique({
      where: { id: existing.currentCallId },
      select: { status: true }
    });

    if (currentCall && activeCallStatuses.includes(currentCall.status as (typeof activeCallStatuses)[number])) {
      throw new HttpError(409, "This agent is already on a call.");
    }
  }

  if (existing.status === "BUSY" && !existing.currentCallId) {
    throw new HttpError(409, "This agent is already taking another call.");
  }

  const updated = await prisma.agentStatus.updateMany({
    where: {
      agentId,
      OR: [{ currentCallId: null }, { currentCallId: existing.currentCallId }],
      status: { not: "BUSY" }
    },
    data: { status: "BUSY", currentCallId: null }
  });

  if (!updated.count) {
    throw new HttpError(409, "This agent is already taking another call.");
  }

  const locked = await prisma.agentStatus.findUnique({ where: { agentId } });
  if (locked) {
    emitRealtimeEvent("agent_status_changed", locked);
  }

  return {
    agentId,
    previousStatus: existing.status,
    previousCurrentCallId: existing.currentCallId
  };
}

export async function attachAgentToCall(agentId: string, callId: string) {
  const agentStatus = await prisma.agentStatus.upsert({
    where: { agentId },
    create: { agentId, status: "ON_CALL", currentCallId: callId },
    update: { status: "ON_CALL", currentCallId: callId }
  });

  emitRealtimeEvent("agent_status_changed", agentStatus);
  return agentStatus;
}

export async function releaseAgentCallLock(lock: AgentCallLock) {
  const agentStatus = await prisma.agentStatus.upsert({
    where: { agentId: lock.agentId },
    create: { agentId: lock.agentId, status: lock.previousStatus, currentCallId: lock.previousCurrentCallId },
    update: { status: lock.previousStatus, currentCallId: lock.previousCurrentCallId }
  });

  emitRealtimeEvent("agent_status_changed", agentStatus);
}

export async function releaseAgentFromCall(agentId: string, callId?: string | null) {
  const where = callId ? { agentId, currentCallId: callId } : { agentId };
  const updated = await prisma.agentStatus.updateMany({
    where,
    data: { status: "AVAILABLE", currentCallId: null }
  });

  if (!updated.count && callId) {
    await prisma.agentStatus.updateMany({
      where: { agentId },
      data: { status: "AVAILABLE", currentCallId: null }
    });
  }

  const agentStatus = await prisma.agentStatus.findUnique({ where: { agentId } });
  if (agentStatus) {
    emitRealtimeEvent("agent_status_changed", agentStatus);
  }
}
