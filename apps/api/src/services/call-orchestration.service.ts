import type { Prisma } from "@prisma/client";
import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { isValidE164PhoneNumber } from "../lib/calls";
import { HttpError } from "../lib/http-error";
import { redactSensitiveText, sanitizeTwilioProviderPayload } from "../lib/security";
import { getTelephonyProvider } from "./telephony.provider";
import { findActiveVoiceAgentPrompt, normalizePromptLanguage } from "./voice-agent-prompts.service";
import {
  acquireAgentCallLock,
  attachAgentToCall,
  releaseAgentCallLock,
  releaseAgentFromCall,
  type AgentCallLock
} from "./agent-lock.service";

type CreateOutboundProviderCallInput = {
  number: string;
  customerId?: string | null;
  departmentId?: string | null;
  agentId?: string | null;
  note?: string | null;
  language?: string | null;
};

const callInclude = { customer: true, agent: true, department: true, ticket: true } satisfies Prisma.CallInclude;

export async function createOutboundProviderCall(input: CreateOutboundProviderCallInput) {
  if (!isValidE164PhoneNumber(input.number)) {
    throw new HttpError(422, "Enter a valid E.164 phone number, including the country code, for example +918750200543.");
  }

  const provider = getTelephonyProvider();
  if (!provider.isConfigured()) {
    throw new HttpError(
      503,
      "Twilio calling is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER, and PUBLIC_WEBHOOK_BASE_URL."
    );
  }

  const departmentId = input.departmentId ?? null;
  const language = normalizePromptLanguage(input.language);
  const prompt = await findActiveVoiceAgentPrompt({ departmentId, language });

  if (!prompt) {
    throw new HttpError(422, "Create and activate an AI Voice Agent prompt before placing real calls.");
  }

  const customer = input.customerId
    ? await prisma.customer.findUnique({ where: { id: input.customerId } })
    : await prisma.customer.findFirst({ where: { phone: input.number } });

  let lock: AgentCallLock | null = null;
  if (input.agentId) {
    lock = await acquireAgentCallLock(input.agentId);
  }

  try {
    const providerCall = await provider.startOutboundCall({
      toNumber: input.number,
      prompt
    });
    const normalized = provider.normalizeStatusWebhook({
      CallSid: providerCall.providerCallId,
      CallStatus: providerCall.providerStatus,
      Direction: "outbound-api",
      From: providerCall.fromNumber,
      To: providerCall.toNumber
    });

    const call = await prisma.call.create({
      data: {
        provider: providerCall.provider,
        providerCallId: providerCall.providerCallId,
        providerStatus: providerCall.providerStatus,
        providerPayload: sanitizeTwilioProviderPayload({
          ...providerCall.payload,
          provider: providerCall.provider,
          providerCallId: providerCall.providerCallId,
          normalizedStatus: normalized.status,
          callDirection: "OUTBOUND",
          voicePromptId: prompt.id,
          voicePromptLanguage: prompt.language,
          voicePromptTitle: prompt.title
        }) as Prisma.InputJsonObject,
        direction: "OUTBOUND",
        fromNumber: providerCall.fromNumber || env.TWILIO_PHONE_NUMBER,
        toNumber: providerCall.toNumber,
        customerId: customer?.id,
        departmentId,
        agentId: input.agentId,
        status: normalized.status,
        notes: redactSensitiveText(input.note)
      },
      include: callInclude
    });

    if (input.agentId) {
      await attachAgentToCall(input.agentId, call.id);
    }

    return call;
  } catch (error) {
    if (lock) {
      await releaseAgentCallLock(lock);
    }
    throw error;
  }
}

export async function completeProviderCall(callId: string) {
  const call = await prisma.call.findUnique({ where: { id: callId } });
  if (!call) {
    throw new HttpError(404, "Call not found.");
  }

  if (call.provider === "twilio") {
    if (!call.providerCallId) {
      throw new HttpError(409, "This Twilio call does not have a provider call ID.");
    }
    await getTelephonyProvider().hangupCall(call.providerCallId);
  }

  const endTime = new Date();
  const duration = Math.max(0, Math.round((endTime.getTime() - call.startTime.getTime()) / 1000));

  return prisma.call.update({
    where: { id: call.id },
    data: {
      status: "COMPLETED",
      endTime,
      duration: call.duration ?? duration
    },
    include: callInclude
  }).then(async (updated) => {
    if (updated.agentId) {
      await releaseAgentFromCall(updated.agentId, updated.id);
    }
    return updated;
  });
}
