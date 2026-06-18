import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../lib/async-handler";
import { isValidE164PhoneNumber, isValidPhoneNumber, normalizePhoneNumber, selectTransferNumber } from "../lib/calls";
import { requiredParam } from "../lib/request";
import { redactSensitiveText } from "../lib/security";
import { endCall, transferCall, updateOmniCallControl } from "../services/omnidimension.service";
import { completeProviderCall, createOutboundProviderCall } from "../services/call-orchestration.service";
import { releaseAgentFromCall } from "../services/agent-lock.service";
import { emitRealtimeEvent } from "../realtime";

export const callRouter = Router();

callRouter.get(
  "/",
  asyncHandler(async (request, response) => {
    const query = z
      .object({
        direction: z.enum(["INBOUND", "OUTBOUND"]).optional(),
        status: z.string().optional(),
        departmentId: z.string().optional(),
        agentId: z.string().optional(),
        phone: z.string().optional()
      })
      .parse(request.query);

    const calls = await prisma.call.findMany({
      where: {
        direction: query.direction,
        status: query.status ? (query.status as never) : undefined,
        departmentId: query.departmentId,
        agentId: query.agentId,
        OR: query.phone
          ? [{ fromNumber: { contains: query.phone } }, { toNumber: { contains: query.phone } }]
          : undefined
      },
      include: { customer: true, agent: true, department: true, ticket: true },
      orderBy: { createdAt: "desc" },
      take: 200
    });

    response.json({ calls });
  })
);

callRouter.get(
  "/:id",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const call = await prisma.call.findUnique({
      where: { id },
      include: {
        customer: true,
        agent: true,
        department: true,
        ticket: true,
        transfers: { include: { fromDepartment: true, toDepartment: true, fromAgent: true, toAgent: true } }
      }
    });

    if (!call) {
      return response.status(404).json({ message: "Call not found." });
    }

    return response.json({ call });
  })
);

callRouter.post(
  "/outbound",
  asyncHandler(async (request, response) => {
    const body = z
      .object({
        toNumber: z
          .string()
          .min(7)
          .transform(normalizePhoneNumber)
          .refine(isValidPhoneNumber, {
            message: "Enter a valid phone number."
          })
          .refine(isValidE164PhoneNumber, {
            message: "Enter a valid E.164 phone number with country code, for example +918750200543."
          }),
        fromNumber: z.string().optional().transform((value) => (value ? normalizePhoneNumber(value) : value)),
        customerId: z.string().optional(),
        departmentId: z.string().optional(),
        note: z.string().optional(),
        language: z.string().optional()
      })
      .parse(request.body);

    const call = await createOutboundProviderCall({
      number: body.toNumber,
      customerId: body.customerId,
      departmentId: body.departmentId ?? request.user?.departmentId,
      agentId: request.user?.id,
      note: body.note,
      language: body.language
    });

    emitRealtimeEvent("incoming_call", call);
    emitRealtimeEvent("dashboard_stats_updated", { callId: call.id });
    response.status(201).json({
      call,
      provider: { name: call.provider, callId: call.providerCallId, status: call.providerStatus },
      message: "Calling through Twilio."
    });
  })
);

callRouter.post(
  "/:id/transfer",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = z
      .object({
        toDepartmentId: z.string().optional(),
        toAgentId: z.string().optional(),
        transferNumber: z
          .string()
          .optional()
          .transform((value) => (value ? normalizePhoneNumber(value) : value))
          .refine((value) => !value || isValidPhoneNumber(value), {
            message: "Enter a valid transfer phone number."
          }),
        reason: z.string().optional()
      })
      .parse(request.body);

    const call = await prisma.call.findUnique({ where: { id }, include: { department: true } });
    if (!call) {
      return response.status(404).json({ message: "Call not found." });
    }
    if (call.provider === "twilio") {
      return response.status(501).json({ message: "Twilio transfer is not implemented in this adapter version." });
    }

    const department = body.toDepartmentId
      ? await prisma.department.findUnique({ where: { id: body.toDepartmentId } })
      : call.department;
    const transferNumber = selectTransferNumber({
      explicitNumber: body.transferNumber,
      departmentName: department?.name,
      departmentTransferNumber: department?.transferNumber,
      departmentFallbackNumber: department?.fallbackNumber
    });

    const transfer = await prisma.callTransfer.create({
      data: {
        callId: call.id,
        fromDepartmentId: call.departmentId,
        toDepartmentId: department?.id,
        fromAgentId: call.agentId,
        toAgentId: body.toAgentId,
        transferNumber,
        reason: redactSensitiveText(body.reason)
      }
    });

    const omni = await transferCall({ omniCallId: call.omniCallId, transferNumber, reason: body.reason });
    if (omni.configured && !omni.ok) {
      const failedTransfer = await prisma.callTransfer.update({ where: { id: transfer.id }, data: { status: "FAILED" } });
      emitRealtimeEvent("dashboard_stats_updated", { callId: call.id });
      return response.status(502).json({
        message: `OmniDimension transfer failed: ${omni.message}`,
        transfer: failedTransfer,
        omni
      });
    }

    if (!omni.configured) {
      emitRealtimeEvent("dashboard_stats_updated", { callId: call.id, transferId: transfer.id });
      return response.json({ call, transfer, omni, success: false, message: omni.message });
    }

    const updatedCall = await prisma.call.update({
      where: { id: call.id },
      data: { status: "TRANSFERRING", departmentId: department?.id ?? call.departmentId },
      include: { customer: true, agent: true, department: true, ticket: true }
    });

    emitRealtimeEvent("call_transferred", { call: updatedCall, transfer });
    emitRealtimeEvent("dashboard_stats_updated", { callId: updatedCall.id });
    response.json({ call: updatedCall, transfer, omni, success: true, message: omni.message });
  })
);

callRouter.post(
  "/:id/end",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = z.object({ outcome: z.string().optional() }).parse(request.body);
    const existing = await prisma.call.findUnique({ where: { id } });
    if (!existing) {
      return response.status(404).json({ message: "Call not found." });
    }

    if (existing.provider === "twilio") {
      if (!existing.providerCallId && !existing.omniCallId) {
        return response.status(409).json({ message: "This Twilio call does not have a provider call ID." });
      }

      if (existing.providerCallId) {
        const call = await completeProviderCall(existing.id);
        emitRealtimeEvent("call_ended", call);
        return response.json({ call });
      }
    }

    const omni = await endCall(existing.omniCallId);
    if (omni.configured && !omni.ok) {
      return response.status(502).json({ message: `OmniDimension call end failed: ${omni.message}`, call: existing, omni });
    }

    const endTime = new Date();
    const duration = Math.round((endTime.getTime() - existing.startTime.getTime()) / 1000);
    const call = await prisma.call.update({
      where: { id: existing.id },
      data: {
        status: "COMPLETED",
        outcome: body.outcome ? (body.outcome as never) : existing.outcome,
        endTime,
        duration
      },
      include: { customer: true, agent: true, department: true, ticket: true }
    });

    emitRealtimeEvent("call_ended", call);
    if (call.agentId) {
      await releaseAgentFromCall(call.agentId, call.id);
    }
    response.json({ call });
  })
);

callRouter.post(
  "/:id/hold",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const existing = await prisma.call.findUnique({ where: { id } });
    if (!existing) {
      return response.status(404).json({ message: "Call not found." });
    }
    if (existing.provider === "twilio") {
      return response.status(501).json({ message: "Twilio hold is not implemented in this adapter version." });
    }

    const omni = await updateOmniCallControl(existing.omniCallId, "hold");
    if (omni.configured && !omni.ok) {
      return response.status(502).json({ message: `OmniDimension hold failed: ${omni.message}`, call: existing, omni });
    }

    const call = await prisma.call.update({ where: { id: existing.id }, data: { status: "ON_HOLD" } });
    emitRealtimeEvent("call_on_hold", call);
    response.json({ call });
  })
);

callRouter.post(
  "/:id/resume",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const existing = await prisma.call.findUnique({ where: { id } });
    if (!existing) {
      return response.status(404).json({ message: "Call not found." });
    }
    if (existing.provider === "twilio") {
      return response.status(501).json({ message: "Twilio resume is not implemented in this adapter version." });
    }

    const omni = await updateOmniCallControl(existing.omniCallId, "resume");
    if (omni.configured && !omni.ok) {
      return response.status(502).json({ message: `OmniDimension resume failed: ${omni.message}`, call: existing, omni });
    }

    const call = await prisma.call.update({ where: { id: existing.id }, data: { status: "ACTIVE" } });
    emitRealtimeEvent("call_answered", call);
    response.json({ call });
  })
);

callRouter.post(
  "/:id/notes",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = z.object({ note: z.string().min(2) }).parse(request.body);
    const existing = await prisma.call.findUnique({ where: { id } });
    if (!existing) {
      return response.status(404).json({ message: "Call not found." });
    }

    const line = `[${new Date().toISOString()}] ${request.user?.name ?? "Agent"}: ${redactSensitiveText(body.note)}`;
    const call = await prisma.call.update({
      where: { id: existing.id },
      data: { notes: [existing.notes, line].filter(Boolean).join("\n") }
    });

    response.json({ call });
  })
);
