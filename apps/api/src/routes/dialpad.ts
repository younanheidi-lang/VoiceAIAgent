import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../lib/async-handler";
import { isValidE164PhoneNumber, isValidPhoneNumber, normalizePhoneNumber } from "../lib/calls";
import { transferCall } from "../services/omnidimension.service";
import { completeProviderCall, createOutboundProviderCall } from "../services/call-orchestration.service";
import { emitRealtimeEvent } from "../realtime";

export const dialpadRouter = Router();

dialpadRouter.post(
  "/call",
  asyncHandler(async (request, response) => {
    const body = z
      .object({
        number: z
          .string()
          .min(7)
          .transform(normalizePhoneNumber)
          .refine(isValidPhoneNumber, {
            message: "Enter a valid phone number."
          })
          .refine(isValidE164PhoneNumber, {
            message: "Enter a valid E.164 phone number with country code, for example +918750200543."
          }),
        customerId: z.string().optional(),
        departmentId: z.string().optional(),
        callerId: z.string().optional().transform((value) => (value ? normalizePhoneNumber(value) : value)),
        note: z.string().optional(),
        language: z.string().optional()
      })
      .parse(request.body);

    const call = await createOutboundProviderCall({
      number: body.number,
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

dialpadRouter.post(
  "/hangup",
  asyncHandler(async (request, response) => {
    const body = z.object({ callId: z.string() }).parse(request.body);
    const call = await prisma.call.findUnique({ where: { id: body.callId } });
    if (!call) {
      return response.status(404).json({ message: "Call not found." });
    }

    const updated = await completeProviderCall(call.id);
    emitRealtimeEvent("call_ended", updated);
    response.json({ call: updated });
  })
);

dialpadRouter.post(
  "/transfer",
  asyncHandler(async (request, response) => {
    const body = z
      .object({
        callId: z.string(),
        number: z.string().min(7).transform(normalizePhoneNumber).refine(isValidPhoneNumber, {
          message: "Enter a valid transfer phone number."
        }),
        reason: z.string().optional()
      })
      .parse(request.body);
    const call = await prisma.call.findUnique({ where: { id: body.callId } });
    if (!call) {
      return response.status(404).json({ message: "Call not found." });
    }
    if (call.provider === "twilio") {
      return response.status(501).json({ message: "Twilio transfer is not implemented in this adapter version." });
    }

    const transfer = await prisma.callTransfer.create({
      data: {
        callId: call.id,
        fromDepartmentId: call.departmentId,
        fromAgentId: call.agentId,
        transferNumber: body.number,
        reason: body.reason
      }
    });
    const omni = await transferCall({ omniCallId: call.omniCallId, transferNumber: body.number, reason: body.reason });
    if (omni.configured && !omni.ok) {
      const failedTransfer = await prisma.callTransfer.update({ where: { id: transfer.id }, data: { status: "FAILED" } });
      return response.status(502).json({
        message: `OmniDimension transfer failed: ${omni.message}`,
        transfer: failedTransfer,
        omni
      });
    }

    if (!omni.configured) {
      emitRealtimeEvent("dashboard_stats_updated", { callId: call.id, transferId: transfer.id });
      return response.json({ transfer, omni, success: false, message: omni.message });
    }

    emitRealtimeEvent("call_transferred", { call, transfer });
    response.json({ transfer, omni, success: true, message: omni.message });
  })
);

dialpadRouter.get(
  "/recent",
  asyncHandler(async (request, response) => {
    const calls = await prisma.call.findMany({
      where: { direction: "OUTBOUND", agentId: request.user?.id },
      include: { customer: true, department: true },
      orderBy: { createdAt: "desc" },
      take: 20
    });

    response.json({ calls });
  })
);
