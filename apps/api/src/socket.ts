import type { Server as HttpServer } from "http";
import { Server } from "socket.io";
import { allowedCorsOrigins } from "./config/cors";
import { prisma } from "./config/prisma";
import { setRealtimeServer } from "./realtime";
import { verifyAccessToken } from "./lib/auth";
import {
  acquireAgentCallLock,
  attachAgentToCall,
  releaseAgentCallLock,
  releaseAgentFromCall,
  type AgentCallLock
} from "./services/agent-lock.service";

export function configureSocket(httpServer: HttpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: allowedCorsOrigins,
      credentials: true
    }
  });

  io.use(async (socket, next) => {
    const token =
      typeof socket.handshake.auth.token === "string"
        ? socket.handshake.auth.token
        : socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, "");

    if (!token) {
      return next();
    }

    try {
      const payload = verifyAccessToken(token);
      socket.data.user = payload;
      return next();
    } catch {
      return next(new Error("Invalid socket token."));
    }
  });

  io.on("connection", (socket) => {
    socket.on("agent_update_status", async ({ status }) => {
      const userId = socket.data.user?.sub;
      if (!userId || !status) {
        return;
      }

      const agentStatus = await prisma.agentStatus.upsert({
        where: { agentId: userId },
        create: { agentId: userId, status },
        update: { status }
      });

      io.emit("agent_status_changed", agentStatus);
    });

    socket.on("agent_accept_call", async ({ callId }) => {
      const userId = socket.data.user?.sub;
      if (!userId || !callId) {
        return;
      }

      const existing = await prisma.call.findUnique({ where: { id: callId } });
      if (!existing || (existing.agentId && existing.agentId !== userId)) {
        socket.emit("agent_call_lock_failed", { message: "This call is no longer available." });
        return;
      }

      let lock: AgentCallLock | null = null;
      try {
        lock = await acquireAgentCallLock(userId);
        const call = await prisma.call.update({
          where: { id: callId },
          data: { agentId: userId, status: "ACTIVE" },
          include: { customer: true, department: true, agent: true }
        });

        await attachAgentToCall(userId, call.id);

        io.emit("call_answered", call);
      } catch (error) {
        if (lock) {
          await releaseAgentCallLock(lock);
        }
        const message = error instanceof Error ? error.message : "This agent is already on another call.";
        socket.emit("agent_call_lock_failed", { message });
      }
    });

    socket.on("agent_reject_call", async ({ callId }) => {
      if (!callId) {
        return;
      }

      const call = await prisma.call.update({
        where: { id: callId },
        data: { status: "MISSED", outcome: "CALLBACK_REQUIRED" },
        include: { customer: true, department: true }
      });

      io.emit("call_ended", call);
    });

    socket.on("agent_end_call", async ({ callId, outcome }) => {
      if (!callId) {
        return;
      }

      const call = await prisma.call.update({
        where: { id: callId },
        data: {
          status: "COMPLETED",
          outcome: outcome ?? "PENDING",
          endTime: new Date()
        },
        include: { customer: true, department: true, agent: true }
      });

      if (call.agentId) {
        await releaseAgentFromCall(call.agentId, call.id);
      }

      io.emit("call_ended", call);
    });
  });

  setRealtimeServer(io);
  return io;
}
