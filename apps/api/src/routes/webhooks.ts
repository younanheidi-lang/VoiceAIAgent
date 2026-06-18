import { randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { prisma } from "../config/prisma";
import { env } from "../config/env";
import { asyncHandler } from "../lib/async-handler";
import { toCallStatus } from "../lib/calls";
import { nextTicketNumber } from "../lib/ticket-number";
import { ivrPrompt, redactSensitiveText, sensitiveDataWarning, welcomeMessage } from "../lib/security";
import {
  normalizeWebhookPayload,
  verifyWebhookSecret,
  type NormalizedStructuredData
} from "../services/omnidimension.service";
import { emitRealtimeEvent } from "../realtime";

export const webhookRouter = Router();

webhookRouter.use((request, response, next) => {
  if (!verifyWebhookSecret(request)) {
    return response.status(401).json({ ok: false, message: "Invalid OmniDimension webhook secret." });
  }

  return next();
});

webhookRouter.post(
  "/incoming-call",
  asyncHandler(async (request, response) => {
    const payload = normalizeWebhookPayload(request.body ?? {});
    const omniCallId = payload.omniCallId ?? localWebhookId();
    const fromNumber = payload.fromNumber ?? payload.structuredData.phone ?? "UNKNOWN";

    try {
      const customer = await findOrCreateCustomer(fromNumber, payload.structuredData);
      const department = await findDepartment(payload.department ?? payload.structuredData.department);
      const agent = await findAgent(payload.agent);
      const structuredData = compactStructuredData(payload.structuredData);

      const call = await prisma.call.upsert({
        where: { omniCallId },
        create: {
          omniCallId,
          direction: "INBOUND",
          fromNumber,
          toNumber: payload.toNumber ?? env.DEFAULT_COMPANY_NUMBER,
          customerId: customer?.id,
          departmentId: department?.id,
          agentId: agent?.id,
          status: toCallStatus(payload.status, "RINGING"),
          intent: redactSensitiveText(payload.intent ?? payload.reason),
          aiSummary: redactSensitiveText(payload.reason),
          structuredData
        },
        update: {
          fromNumber,
          toNumber: payload.toNumber ?? undefined,
          customerId: customer?.id,
          departmentId: department?.id,
          agentId: agent?.id,
          status: toCallStatus(payload.status, "RINGING"),
          intent: redactSensitiveText(payload.intent ?? payload.reason),
          aiSummary: redactSensitiveText(payload.reason),
          structuredData
        },
        include: { customer: true, department: true, agent: true, ticket: true }
      });

      emitRealtimeEvent("incoming_call", call);
      emitRealtimeEvent("dashboard_stats_updated", { callId: call.id });
      return response.json(
        webhookAck({
          stored: true,
          callId: call.id,
          ai: { welcomeMessage, ivrPrompt, sensitiveDataWarning }
        })
      );
    } catch (error) {
      logWebhookError("incoming-call", error);
      return response.json(webhookAck({ stored: false, message: "Incoming-call webhook acknowledged; database write failed." }));
    }
  })
);

webhookRouter.post(
  "/call-status",
  asyncHandler(async (request, response) => {
    const payload = normalizeWebhookPayload(request.body ?? {});
    if (!payload.omniCallId) {
      return response.json(webhookAck({ stored: false, message: "Call-status webhook acknowledged; omniCallId was missing." }));
    }

    const status = toCallStatus(payload.status, "ACTIVE");

    try {
      const call = await prisma.call.upsert({
        where: { omniCallId: payload.omniCallId },
        create: {
          omniCallId: payload.omniCallId,
          direction: "INBOUND",
          fromNumber: payload.fromNumber ?? "UNKNOWN",
          toNumber: payload.toNumber ?? env.DEFAULT_COMPANY_NUMBER,
          status,
          startTime: payload.startedAt ?? new Date(),
          endTime: payload.endedAt ?? (status === "COMPLETED" ? new Date() : undefined),
          duration: payload.duration,
          intent: redactSensitiveText(payload.intent)
        },
        update: {
          fromNumber: payload.fromNumber ?? undefined,
          toNumber: payload.toNumber ?? undefined,
          status,
          startTime: payload.startedAt,
          endTime: payload.endedAt ?? (status === "COMPLETED" ? new Date() : undefined),
          duration: payload.duration,
          intent: redactSensitiveText(payload.intent)
        },
        include: { customer: true, agent: true, department: true, ticket: true }
      });

      emitRealtimeEvent("dashboard_stats_updated", { callId: call.id });
      emitRealtimeEvent("call_status_updated", call);
      if (["COMPLETED", "FAILED", "MISSED"].includes(status)) {
        emitRealtimeEvent("call_ended", call);
      }

      return response.json(webhookAck({ stored: true, call }));
    } catch (error) {
      logWebhookError("call-status", error);
      return response.json(webhookAck({ stored: false, message: "Call-status webhook acknowledged; database write failed." }));
    }
  })
);

webhookRouter.post(
  "/transcript",
  asyncHandler(async (request, response) => {
    const payload = normalizeWebhookPayload(request.body ?? {});
    if (!payload.omniCallId) {
      return response.json(webhookAck({ stored: false, message: "Transcript webhook acknowledged; omniCallId was missing." }));
    }

    const redactedTranscript = redactSensitiveText(payload.transcript) ?? "";

    try {
      const existing = await prisma.call.findUnique({ where: { omniCallId: payload.omniCallId } });
      const call = existing
        ? await prisma.call.update({
            where: { id: existing.id },
            data: {
              transcript: appendTranscript(existing.transcript, redactedTranscript),
              status: payload.isFinal ? "COMPLETED" : existing.status
            },
            include: { customer: true, agent: true, department: true, ticket: true }
          })
        : await prisma.call.create({
            data: {
              omniCallId: payload.omniCallId,
              direction: "INBOUND",
              fromNumber: payload.fromNumber ?? "UNKNOWN",
              toNumber: payload.toNumber ?? env.DEFAULT_COMPANY_NUMBER,
              status: payload.isFinal ? "COMPLETED" : "ACTIVE",
              transcript: redactedTranscript
            },
            include: { customer: true, agent: true, department: true, ticket: true }
          });

      emitRealtimeEvent("transcript_updated", {
        callId: call.id,
        omniCallId: call.omniCallId,
        transcript: call.transcript,
        isFinal: Boolean(payload.isFinal)
      });
      emitRealtimeEvent("dashboard_stats_updated", { callId: call.id });
      return response.json(webhookAck({ stored: true, callId: call.id }));
    } catch (error) {
      logWebhookError("transcript", error);
      return response.json(webhookAck({ stored: false, message: "Transcript webhook acknowledged; database write failed." }));
    }
  })
);

webhookRouter.post(
  "/post-call",
  asyncHandler(async (request, response) => {
    const payload = normalizeWebhookPayload(request.body ?? {});
    if (!payload.omniCallId) {
      return response.json(webhookAck({ stored: false, message: "Post-call webhook acknowledged; omniCallId was missing." }));
    }

    const structured = payload.structuredData;

    try {
      const existing = await prisma.call.findUnique({
        where: { omniCallId: payload.omniCallId },
        include: { customer: true, department: true, ticket: true }
      });

      const customerPhone = structured.phone ?? payload.fromNumber ?? existing?.customer?.phone ?? existing?.fromNumber;
      const customer = await findOrCreateCustomer(customerPhone, structured);
      const department = await findDepartment(structured.department ?? payload.department) ?? existing?.department ?? null;
      const structuredData = compactStructuredData(structured);
      const summary = redactSensitiveText(payload.aiSummary ?? structured.callSummary);
      const intent = redactSensitiveText(payload.intent ?? structured.reasonForCall ?? payload.reason);
      const outcome = mapOutcome(structured, summary);

      const call = existing
        ? await prisma.call.update({
            where: { id: existing.id },
            data: {
              customerId: customer?.id,
              departmentId: department?.id,
              recordingUrl: payload.recordingUrl,
              aiSummary: summary,
              intent,
              structuredData,
              outcome,
              status: "COMPLETED",
              endTime: payload.endedAt ?? new Date(),
              duration: payload.duration
            },
            include: { customer: true, department: true, agent: true, ticket: true }
          })
        : await prisma.call.create({
            data: {
              omniCallId: payload.omniCallId,
              direction: "INBOUND",
              fromNumber: customerPhone ?? "UNKNOWN",
              toNumber: payload.toNumber ?? env.DEFAULT_COMPANY_NUMBER,
              customerId: customer?.id,
              departmentId: department?.id,
              recordingUrl: payload.recordingUrl,
              aiSummary: summary,
              intent,
              structuredData,
              outcome,
              status: "COMPLETED",
              endTime: payload.endedAt ?? new Date(),
              duration: payload.duration
            },
            include: { customer: true, department: true, agent: true, ticket: true }
          });

      let ticket = call.ticket;
      if (shouldCreateTicket(structured, summary) && customer) {
        const ticketData = {
          customerId: customer.id,
          callId: call.id,
          departmentId: department?.id,
          category: mapComplaintCategory(structured.complaintCategory ?? structured.reasonForCall),
          priority: mapUrgency(structured.urgency),
          status: structured.preferredCallbackTime || structured.transferStatus ? "WAITING_FOR_CUSTOMER" as const : "OPEN" as const,
          subject: structured.reasonForCall ?? structured.complaintCategory ?? "Customer issue captured by Natasha AI",
          description:
            redactSensitiveText(structured.complaintDetails ?? structured.callSummary ?? summary ?? "Customer issue captured by AI.") ??
            "Customer issue captured by AI.",
          internalNotes: structuredNotes(structured)
        };

        if (ticket) {
          ticket = await prisma.ticket.update({
            where: { id: ticket.id },
            data: ticketData,
            include: { customer: true, department: true, assignedAgent: true, call: true }
          });
          emitRealtimeEvent("ticket_updated", ticket);
        } else {
          ticket = await prisma.ticket.create({
            data: {
              ...ticketData,
              ticketNumber: await nextTicketNumber()
            },
            include: { customer: true, department: true, assignedAgent: true, call: true }
          });
          emitRealtimeEvent("ticket_created", ticket);
        }
      }

      emitRealtimeEvent("call_ended", call);
      emitRealtimeEvent("dashboard_stats_updated", { callId: call.id, ticketId: ticket?.id });
      return response.json(webhookAck({ stored: true, call, ticket }));
    } catch (error) {
      logWebhookError("post-call", error);
      return response.json(webhookAck({ stored: false, message: "Post-call webhook acknowledged; database write failed." }));
    }
  })
);

webhookRouter.post(
  "/transfer-status",
  asyncHandler(async (request, response) => {
    const root = asRecord(request.body);
    const payload = normalizeWebhookPayload(request.body ?? {});
    const callId = firstString(root.callId, root.call_id, asRecord(root.data).callId, asRecord(root.data).call_id);
    const transferStatus = normalizeTransferStatus(firstString(root.status, asRecord(root.data).status));

    try {
      const call = callId
        ? await prisma.call.findUnique({ where: { id: callId } })
        : payload.omniCallId
          ? await prisma.call.findUnique({ where: { omniCallId: payload.omniCallId } })
          : null;

      if (!call) {
        return response.json(webhookAck({ stored: false, message: "Transfer-status webhook acknowledged; call was not found yet." }));
      }

      const transfer = await prisma.callTransfer.create({
        data: {
          callId: call.id,
          fromDepartmentId: call.departmentId,
          fromAgentId: call.agentId,
          transferNumber: payload.transferNumber ?? env.DEFAULT_COMPANY_NUMBER,
          status: transferStatus,
          reason: redactSensitiveText(payload.reason)
        }
      });

      emitRealtimeEvent("call_transferred", { call, transfer });
      emitRealtimeEvent("dashboard_stats_updated", { callId: call.id, transferId: transfer.id });
      return response.json(webhookAck({ stored: true, transfer }));
    } catch (error) {
      logWebhookError("transfer-status", error);
      return response.json(webhookAck({ stored: false, message: "Transfer-status webhook acknowledged; database write failed." }));
    }
  })
);

function webhookAck(payload: Record<string, unknown>) {
  return {
    ok: true,
    receivedAt: new Date().toISOString(),
    ...payload
  };
}

function localWebhookId() {
  return `local-${Date.now()}-${randomUUID()}`;
}

function logWebhookError(context: string, error: unknown) {
  const message = error instanceof Error ? error.message : "Unknown webhook error";
  console.warn(`OmniDimension ${context} webhook acknowledged but not fully stored: ${message}`);
}

async function findOrCreateCustomer(phone: string | undefined, data: NormalizedStructuredData) {
  if (!phone || phone === "UNKNOWN") {
    return null;
  }

  return prisma.customer.upsert({
    where: { phone },
    create: {
      name: data.customerName ?? "Unknown Caller",
      phone,
      email: data.email,
      businessName: data.businessName,
      businessType: data.businessType,
      city: data.city,
      serviceType: data.requiredService
    },
    update: {
      name: data.customerName ?? undefined,
      email: data.email,
      businessName: data.businessName,
      businessType: data.businessType,
      city: data.city,
      serviceType: data.requiredService
    }
  });
}

async function findDepartment(name: string | undefined) {
  if (!name) {
    return null;
  }

  return prisma.department.findFirst({ where: { name: { contains: name, mode: "insensitive" } } });
}

async function findAgent(value: string | undefined) {
  if (!value) {
    return null;
  }

  const byId = await prisma.user.findUnique({ where: { id: value } }).catch(() => null);
  if (byId) {
    return byId;
  }

  if (value.includes("@")) {
    const byEmail = await prisma.user.findUnique({ where: { email: value } }).catch(() => null);
    if (byEmail) {
      return byEmail;
    }
  }

  return prisma.user.findFirst({ where: { name: { contains: value, mode: "insensitive" } } });
}

function compactStructuredData(data: NormalizedStructuredData): Prisma.InputJsonObject | undefined {
  const entries = Object.entries(data)
    .map(([key, value]) => [key, redactSensitiveText(value)] as const)
    .filter(([, value]) => Boolean(value));

  return entries.length ? Object.fromEntries(entries) as Prisma.InputJsonObject : undefined;
}

function appendTranscript(existing: string | null | undefined, next: string) {
  if (!next.trim()) {
    return existing ?? "";
  }

  return [existing, next].filter(Boolean).join("\n");
}

function shouldCreateTicket(data: NormalizedStructuredData, summary?: string) {
  const text = [
    data.reasonForCall,
    data.complaintCategory,
    data.complaintDetails,
    data.requiredService,
    summary
  ]
    .filter(Boolean)
    .join(" ");

  return /complaint|support issue|billing issue|project issue|problem|not working|delay|urgent/i.test(text);
}

function structuredNotes(data: NormalizedStructuredData) {
  const lines = [
    noteLine("Business", data.businessName),
    noteLine("Business type", data.businessType),
    noteLine("City", data.city),
    noteLine("Required service", data.requiredService),
    noteLine("Urgency", data.urgency),
    noteLine("Preferred callback time", data.preferredCallbackTime),
    noteLine("Transfer status", data.transferStatus),
    noteLine("Lead quality", data.leadQuality),
    noteLine("Call summary", data.callSummary)
  ].filter(Boolean);

  return lines.length ? lines.join("\n") : undefined;
}

function noteLine(label: string, value?: string) {
  const redacted = redactSensitiveText(value);
  return redacted ? `${label}: ${redacted}` : null;
}

function mapOutcome(data: NormalizedStructuredData, summary?: string) {
  const text = `${data.reasonForCall ?? ""} ${data.complaintCategory ?? ""} ${summary ?? ""}`.toLowerCase();
  if (/complaint|issue|problem|not working|delay/.test(text)) return "COMPLAINT_CREATED" as const;
  if (text.includes("sales")) return "SALES_INQUIRY" as const;
  if (text.includes("billing")) return "BILLING_QUERY" as const;
  if (data.preferredCallbackTime) return "CALLBACK_REQUIRED" as const;
  return "PENDING" as const;
}

function mapComplaintCategory(value?: string) {
  const text = value?.toLowerCase() ?? "";
  if (text.includes("website")) return "WEBSITE_ISSUE" as const;
  if (text.includes("mobile") || text.includes("app")) return "MOBILE_APP_ISSUE" as const;
  if (text.includes("marketing")) return "DIGITAL_MARKETING_ISSUE" as const;
  if (text.includes("automation") || text.includes("ai")) return "AI_AUTOMATION_ISSUE" as const;
  if (text.includes("billing") || text.includes("payment")) return "BILLING_ISSUE" as const;
  if (text.includes("delay") || text.includes("project")) return "PROJECT_DELAY" as const;
  if (text.includes("technical") || text.includes("support")) return "TECHNICAL_SUPPORT" as const;
  if (text.includes("quality")) return "SERVICE_QUALITY_ISSUE" as const;
  if (text.includes("other")) return "OTHER" as const;
  return "GENERAL_COMPLAINT" as const;
}

function mapUrgency(value?: string) {
  const text = value?.toLowerCase() ?? "";
  if (text.includes("urgent") || text.includes("critical")) return "URGENT" as const;
  if (text.includes("high")) return "HIGH" as const;
  if (text.includes("low")) return "LOW" as const;
  return "MEDIUM" as const;
}

function normalizeTransferStatus(value?: string) {
  const normalized = value?.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (["CONNECTED", "FAILED", "CANCELLED"].includes(normalized ?? "")) {
    return normalized as "CONNECTED" | "FAILED" | "CANCELLED";
  }

  return "REQUESTED";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function firstString(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}
