import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../lib/async-handler";
import { redactSensitiveText, sanitizeTwilioProviderPayload } from "../lib/security";
import { emitRealtimeEvent } from "../realtime";
import { getTelephonyProvider } from "../services/telephony.provider";
import { releaseAgentFromCall } from "../services/agent-lock.service";
import { generateVoiceAgentReply } from "../services/voice-conversation.service";
import { findActiveVoiceAgentPrompt, normalizePromptLanguage } from "../services/voice-agent-prompts.service";

export const twilioWebhookRouter = Router();

twilioWebhookRouter.use((request, response, next) => {
  if (!getTelephonyProvider().verifyWebhookSignature(request)) {
    return response.status(401).json({ ok: false, message: "Invalid Twilio webhook signature." });
  }

  return next();
});

twilioWebhookRouter.post(
  "/voice",
  asyncHandler(async (request, response) => {
    const payload = asRecord(request.body);
    const provider = getTelephonyProvider();
    const normalized = provider.normalizeStatusWebhook({
      ...payload,
      CallStatus: firstString(payload.CallStatus, payload.CallStatusCallback, payload.CallStatusLegacy) ?? "ringing",
      Direction: firstString(payload.Direction, payload.direction) ?? "inbound"
    });
    const departmentId = firstString(request.query.departmentId);
    const language = normalizePromptLanguage(firstString(request.query.language));
    const prompt = await findActiveVoiceAgentPrompt({ departmentId, language });
    const customer = normalized.fromNumber
      ? await prisma.customer.findFirst({ where: { phone: normalized.fromNumber } })
      : null;

    const call = await prisma.call.upsert({
      where: { providerCallId: normalized.providerCallId },
      create: {
        provider: normalized.provider,
        providerCallId: normalized.providerCallId,
        providerStatus: normalized.providerStatus,
        providerPayload: callProviderPayload(normalized, prompt) as Prisma.InputJsonObject,
        direction: "INBOUND",
        fromNumber: normalized.fromNumber ?? "UNKNOWN",
        toNumber: normalized.toNumber ?? env.TWILIO_PHONE_NUMBER ?? "UNKNOWN",
        customerId: customer?.id,
        departmentId: prompt?.departmentId ?? departmentId,
        status: normalized.status
      },
      update: {
        providerStatus: normalized.providerStatus,
        providerPayload: callProviderPayload(normalized, prompt) as Prisma.InputJsonObject,
        fromNumber: normalized.fromNumber ?? undefined,
        toNumber: normalized.toNumber ?? undefined,
        customerId: customer?.id,
        departmentId: prompt?.departmentId ?? departmentId,
        status: normalized.status
      },
      include: { customer: true, agent: true, department: true, ticket: true }
    });

    emitRealtimeEvent("incoming_call", call);
    emitRealtimeEvent("dashboard_stats_updated", { callId: call.id });

    response.type("text/xml").send(provider.buildVoiceResponse(prompt));
  })
);

twilioWebhookRouter.post(
  "/conversation",
  asyncHandler(async (request, response) => {
    const payload = asRecord(request.body);
    const provider = getTelephonyProvider();
    const providerCallId = firstString(payload.CallSid, payload.callSid);
    if (!providerCallId) {
      return response.status(422).type("text/xml").send(provider.buildConversationResponse({
        prompt: null,
        message: "We could not identify this call. Please try again later.",
        turn: 1,
        shouldEnd: true
      }));
    }

    const turn = parseTurn(firstString(request.query.turn));
    const speech = firstString(payload.SpeechResult, payload.UnstableSpeechResult, payload.speechResult);
    const language = normalizePromptLanguage(firstString(request.query.language));
    const existing = await prisma.call.findUnique({ where: { providerCallId } });
    const prompt = await findPromptForConversation(existing, language);
    const reply = generateVoiceAgentReply({ prompt, customerSpeech: speech, turn });
    const nextTranscript = appendConversationTurn(existing?.transcript, reply.customerTranscript, reply.aiTranscript);
    const shouldEnd = reply.shouldEnd || turn >= 5;
    const providerPayload = sanitizeTwilioProviderPayload(mergeProviderPayload(existing?.providerPayload, {
      ...payload,
      provider: "twilio",
      providerCallId,
      normalizedStatus: "ACTIVE",
      callDirection: existing?.direction ?? "INBOUND",
      lastSpeechConfidence: firstString(payload.Confidence),
      sensitiveCredentialDetected: reply.sensitiveCredentialDetected,
      voicePromptId: prompt?.id,
      voicePromptLanguage: prompt?.language,
      voicePromptTitle: prompt?.title,
      conversationTurn: turn
    }));

    const call = await prisma.call.upsert({
      where: { providerCallId },
      create: {
        provider: "twilio",
        providerCallId,
        providerStatus: "in-progress",
        providerPayload: providerPayload as Prisma.InputJsonObject,
        direction: "INBOUND",
        fromNumber: firstString(payload.From, payload.from) ?? "UNKNOWN",
        toNumber: (firstString(payload.To, payload.to) ?? env.TWILIO_PHONE_NUMBER) || "UNKNOWN",
        departmentId: prompt?.departmentId,
        status: "ACTIVE",
        transcript: nextTranscript
      },
      update: {
        providerStatus: "in-progress",
        providerPayload: providerPayload as Prisma.InputJsonObject,
        status: "ACTIVE",
        transcript: nextTranscript
      },
      include: { customer: true, agent: true, department: true, ticket: true }
    });

    emitRealtimeEvent("transcript_updated", {
      callId: call.id,
      providerCallId: call.providerCallId,
      transcript: call.transcript,
      isFinal: shouldEnd
    });
    emitRealtimeEvent("call_status_updated", call);
    emitRealtimeEvent("dashboard_stats_updated", { callId: call.id });

    return response
      .type("text/xml")
      .send(provider.buildConversationResponse({ prompt, message: reply.aiTranscript, turn, shouldEnd }));
  })
);

twilioWebhookRouter.post(
  "/status",
  asyncHandler(async (request, response) => {
    const provider = getTelephonyProvider();
    const normalized = provider.normalizeStatusWebhook(asRecord(request.body));
    const call = await upsertStatusCall(normalized);

    emitRealtimeEvent("dashboard_stats_updated", { callId: call.id });
    emitRealtimeEvent("call_status_updated", call);
    if (["COMPLETED", "FAILED", "MISSED"].includes(call.status)) {
      if (call.agentId) {
        await releaseAgentFromCall(call.agentId, call.id);
      }
      emitRealtimeEvent("call_ended", call);
    }

    response.json({ ok: true, callId: call.id });
  })
);

twilioWebhookRouter.post(
  "/recording",
  asyncHandler(async (request, response) => {
    const payload = asRecord(request.body);
    const providerCallId = firstString(payload.CallSid, payload.callSid);
    if (!providerCallId) {
      return response.status(422).json({ ok: false, message: "Twilio recording webhook did not include CallSid." });
    }

    const duration = firstNumber(payload.RecordingDuration);
    const recordingUrl = firstString(payload.RecordingUrl);
    const call = await prisma.call.upsert({
      where: { providerCallId },
      create: {
        provider: "twilio",
        providerCallId,
        providerStatus: firstString(payload.RecordingStatus),
        providerPayload: sanitizeTwilioProviderPayload({
          ...payload,
          provider: "twilio",
          providerCallId
        }) as Prisma.InputJsonObject,
        direction: "INBOUND",
        fromNumber: "UNKNOWN",
        toNumber: env.TWILIO_PHONE_NUMBER || "UNKNOWN",
        status: "ACTIVE",
        duration,
        recordingUrl
      },
      update: {
        providerStatus: firstString(payload.RecordingStatus),
        providerPayload: sanitizeTwilioProviderPayload({
          ...payload,
          provider: "twilio",
          providerCallId
        }) as Prisma.InputJsonObject,
        duration,
        recordingUrl
      },
      include: { customer: true, agent: true, department: true, ticket: true }
    });

    emitRealtimeEvent("call_status_updated", call);
    emitRealtimeEvent("dashboard_stats_updated", { callId: call.id });
    response.json({ ok: true, callId: call.id });
  })
);

twilioWebhookRouter.post(
  "/transcription",
  asyncHandler(async (request, response) => {
    const payload = asRecord(request.body);
    const providerCallId = firstString(payload.CallSid, payload.callSid);
    if (!providerCallId) {
      return response.status(422).json({ ok: false, message: "Twilio transcription webhook did not include CallSid." });
    }

    const transcript = redactSensitiveText(firstString(payload.TranscriptionText, payload.transcript)) ?? "";
    const existing = await prisma.call.findUnique({ where: { providerCallId } });
    const call = existing
      ? await prisma.call.update({
          where: { id: existing.id },
          data: {
            transcript: appendTranscript(existing.transcript, transcript),
            providerStatus: firstString(payload.TranscriptionStatus),
            providerPayload: sanitizeTwilioProviderPayload({
              ...payload,
              provider: "twilio",
              providerCallId
            }) as Prisma.InputJsonObject
          },
          include: { customer: true, agent: true, department: true, ticket: true }
        })
      : await prisma.call.create({
          data: {
            provider: "twilio",
            providerCallId,
            providerStatus: firstString(payload.TranscriptionStatus),
            providerPayload: sanitizeTwilioProviderPayload({
              ...payload,
              provider: "twilio",
              providerCallId
            }) as Prisma.InputJsonObject,
            direction: "INBOUND",
            fromNumber: "UNKNOWN",
            toNumber: env.TWILIO_PHONE_NUMBER || "UNKNOWN",
            status: "ACTIVE",
            transcript
          },
          include: { customer: true, agent: true, department: true, ticket: true }
        });

    emitRealtimeEvent("transcript_updated", {
      callId: call.id,
      providerCallId: call.providerCallId,
      transcript: call.transcript,
      isFinal: true
    });
    emitRealtimeEvent("dashboard_stats_updated", { callId: call.id });
    response.json({ ok: true, callId: call.id });
  })
);

type NormalizedTwilioWebhook = ReturnType<ReturnType<typeof getTelephonyProvider>["normalizeStatusWebhook"]>;

async function upsertStatusCall(normalized: NormalizedTwilioWebhook) {
  const endTime = ["COMPLETED", "FAILED", "MISSED"].includes(normalized.status) ? new Date() : undefined;

  return prisma.call.upsert({
    where: { providerCallId: normalized.providerCallId },
    create: {
      provider: normalized.provider,
      providerCallId: normalized.providerCallId,
      providerStatus: normalized.providerStatus,
      providerPayload: statusProviderPayload(normalized) as Prisma.InputJsonObject,
      direction: normalized.direction ?? "INBOUND",
      fromNumber: normalized.fromNumber ?? "UNKNOWN",
      toNumber: normalized.toNumber ?? env.TWILIO_PHONE_NUMBER ?? "UNKNOWN",
      status: normalized.status,
      duration: normalized.duration,
      recordingUrl: normalized.recordingUrl,
      transcript: redactSensitiveText(normalized.transcript),
      endTime
    },
    update: {
      providerStatus: normalized.providerStatus,
      providerPayload: statusProviderPayload(normalized) as Prisma.InputJsonObject,
      fromNumber: normalized.fromNumber ?? undefined,
      toNumber: normalized.toNumber ?? undefined,
      status: normalized.status,
      duration: normalized.duration,
      recordingUrl: normalized.recordingUrl,
      transcript: redactSensitiveText(normalized.transcript),
      endTime
    },
    include: { customer: true, agent: true, department: true, ticket: true }
  });
}

async function findPromptForConversation(
  call: { departmentId: string | null; providerPayload: Prisma.JsonValue | null } | null,
  language: string
) {
  const payload = asRecord(call?.providerPayload);
  const promptId = firstString(payload.voicePromptId);
  if (promptId) {
    const prompt = await prisma.voiceAgentPrompt.findUnique({ where: { id: promptId } });
    if (prompt?.isActive) {
      return prompt;
    }
  }

  return findActiveVoiceAgentPrompt({ departmentId: call?.departmentId, language });
}

function callProviderPayload(
  normalized: NormalizedTwilioWebhook,
  prompt: { id: string; language: string; title: string } | null
) {
  return sanitizeTwilioProviderPayload({
    ...normalized.payload,
    provider: normalized.provider,
    providerCallId: normalized.providerCallId,
    normalizedStatus: normalized.status,
    callDirection: normalized.direction,
    voicePromptId: prompt?.id,
    voicePromptLanguage: prompt?.language,
    voicePromptTitle: prompt?.title
  });
}

function appendConversationTurn(existing: string | null | undefined, customerSpeech: string, aiReply: string) {
  const lines = [
    customerSpeech ? `Customer: ${customerSpeech}` : "Customer: [No speech detected]",
    `AI: ${aiReply}`
  ];

  return [existing, lines.join("\n")].filter(Boolean).join("\n");
}

function appendTranscript(existing: string | null | undefined, next: string) {
  if (!next.trim()) {
    return existing ?? "";
  }

  return [existing, next].filter(Boolean).join("\n");
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function mergeProviderPayload(existing: unknown, next: Record<string, unknown>) {
  return {
    ...asRecord(existing),
    ...next
  };
}

function statusProviderPayload(normalized: NormalizedTwilioWebhook) {
  return sanitizeTwilioProviderPayload({
    ...normalized.payload,
    provider: normalized.provider,
    providerCallId: normalized.providerCallId,
    normalizedStatus: normalized.status,
    callDirection: normalized.direction
  });
}

function firstString(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function firstNumber(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === "string" && value.trim()) {
      const numeric = Number(value);
      if (Number.isFinite(numeric)) {
        return numeric;
      }
    }
  }

  return undefined;
}

function parseTurn(value?: string) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 1) {
    return 1;
  }

  return Math.min(Math.round(numeric), 10);
}
