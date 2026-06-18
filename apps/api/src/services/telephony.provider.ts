import type { Request } from "express";
import twilio from "twilio";
import type { CallStatus, VoiceAgentPrompt } from "@prisma/client";
import { env } from "../config/env";
import { HttpError } from "../lib/http-error";
import { sensitiveDataWarning } from "../lib/security";

export type TelephonyProviderName = "twilio";

export type StartOutboundCallPayload = {
  toNumber: string;
  prompt: VoiceAgentPrompt;
};

export type StartOutboundCallResult = {
  provider: TelephonyProviderName;
  providerCallId: string;
  providerStatus?: string | null;
  fromNumber: string;
  toNumber: string;
  payload: Record<string, unknown>;
};

export type NormalizedTelephonyWebhook = {
  provider: TelephonyProviderName;
  providerCallId: string;
  providerStatus?: string;
  status: CallStatus;
  direction?: "INBOUND" | "OUTBOUND";
  fromNumber?: string;
  toNumber?: string;
  duration?: number;
  recordingUrl?: string;
  transcript?: string;
  payload: Record<string, unknown>;
};

export type TelephonyProvider = {
  name: TelephonyProviderName;
  isConfigured: () => boolean;
  startOutboundCall: (payload: StartOutboundCallPayload) => Promise<StartOutboundCallResult>;
  hangupCall: (providerCallId: string) => Promise<void>;
  normalizeStatusWebhook: (payload: Record<string, unknown>) => NormalizedTelephonyWebhook;
  buildVoiceResponse: (prompt: VoiceAgentPrompt | null) => string;
  buildConversationResponse: (payload: {
    prompt: VoiceAgentPrompt | null;
    message: string;
    turn: number;
    shouldEnd?: boolean;
  }) => string;
  verifyWebhookSignature: (request: Request) => boolean;
};

export function getTelephonyProvider(): TelephonyProvider {
  if (env.TELEPHONY_PROVIDER !== "twilio") {
    throw new HttpError(503, "Only the Twilio telephony provider is available for new calls.");
  }

  return twilioProvider;
}

export function twilioWebhookUrl(path: "voice" | "status" | "recording" | "transcription" | "conversation") {
  const baseUrl = env.PUBLIC_WEBHOOK_BASE_URL.replace(/\/+$/, "");
  return `${baseUrl}/api/webhooks/twilio/${path}`;
}

const twilioProvider: TelephonyProvider = {
  name: "twilio",
  isConfigured() {
    return Boolean(
      env.TWILIO_ACCOUNT_SID &&
        env.TWILIO_AUTH_TOKEN &&
        env.TWILIO_PHONE_NUMBER &&
        env.PUBLIC_WEBHOOK_BASE_URL
    );
  },
  async startOutboundCall(payload) {
    ensureTwilioConfigured();
    const client = twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
    const call = await client.calls.create({
      from: env.TWILIO_PHONE_NUMBER,
      to: payload.toNumber,
      twiml: this.buildVoiceResponse(payload.prompt),
      statusCallback: twilioWebhookUrl("status"),
      statusCallbackEvent: ["initiated", "ringing", "answered", "completed"]
    });

    return {
      provider: "twilio",
      providerCallId: call.sid,
      providerStatus: call.status,
      fromNumber: env.TWILIO_PHONE_NUMBER,
      toNumber: payload.toNumber,
      payload: compactRecord({
        sid: call.sid,
        status: call.status,
        direction: call.direction,
        from: call.from,
        to: call.to,
        dateCreated: call.dateCreated?.toISOString(),
        dateUpdated: call.dateUpdated?.toISOString()
      })
    };
  },
  async hangupCall(providerCallId) {
    ensureTwilioConfigured();
    const client = twilio(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN);
    await client.calls(providerCallId).update({ status: "completed" });
  },
  normalizeStatusWebhook(payload) {
    const providerCallId = firstString(payload.CallSid, payload.CallSidLegacy, payload.callSid, payload.call_sid);
    if (!providerCallId) {
      throw new HttpError(422, "Twilio webhook payload did not include CallSid.");
    }

    const providerStatus = firstString(payload.CallStatus, payload.CallStatusLegacy, payload.CallStatusCallback, payload.callStatus, payload.status);
    const duration = firstNumber(payload.CallDuration, payload.Duration, payload.RecordingDuration);
    const direction = normalizeDirection(firstString(payload.Direction, payload.direction));

    return {
      provider: "twilio",
      providerCallId,
      providerStatus,
      status: mapTwilioStatus(providerStatus),
      direction,
      fromNumber: firstString(payload.From, payload.from),
      toNumber: firstString(payload.To, payload.to),
      duration,
      recordingUrl: firstString(payload.RecordingUrl, payload.recordingUrl),
      transcript: firstString(payload.TranscriptionText, payload.transcript),
      payload: asSerializablePayload(payload)
    };
  },
  buildVoiceResponse(prompt) {
    const language = twilioSayLanguage(prompt?.language);
    const greeting = prompt?.greetingMessage ?? "We are unable to take your call right now. Please try again later.";
    const fallback = prompt?.fallbackMessage ?? "Please leave your message after the tone.";
    const sayAttributes = twilioSayAttributes(language);

    return `<?xml version="1.0" encoding="UTF-8"?><Response>${buildGather({
      prompt,
      turn: 1,
      innerTwiml: [
        `<Say ${sayAttributes}>${escapeXml(greeting)}</Say>`,
        "<Pause length=\"1\"/>",
        `<Say ${sayAttributes}>${escapeXml(shortSafetyWarning())}</Say>`
      ].join("")
    })}<Say ${sayAttributes}>${escapeXml(fallback)}</Say></Response>`;
  },
  buildConversationResponse({ prompt, message, turn, shouldEnd }) {
    const language = twilioSayLanguage(prompt?.language);
    const sayAttributes = twilioSayAttributes(language);
    const spokenMessage = `<Say ${sayAttributes}>${escapeXml(toSpeakablePrompt(message))}</Say>`;

    if (shouldEnd) {
      return `<?xml version="1.0" encoding="UTF-8"?><Response>${spokenMessage}<Hangup/></Response>`;
    }

    return `<?xml version="1.0" encoding="UTF-8"?><Response>${buildGather({
      prompt,
      turn: turn + 1,
      innerTwiml: spokenMessage
    })}<Say ${sayAttributes}>${escapeXml(prompt?.fallbackMessage ?? "I did not hear anything else. Goodbye.")}</Say><Hangup/></Response>`;
  },
  verifyWebhookSignature(request) {
    if (!env.TWILIO_AUTH_TOKEN) {
      return true;
    }

    const signature = request.header("x-twilio-signature");
    if (!signature || !env.PUBLIC_WEBHOOK_BASE_URL) {
      return false;
    }

    const webhookUrl = `${env.PUBLIC_WEBHOOK_BASE_URL.replace(/\/+$/, "")}${request.originalUrl}`;
    return twilio.validateRequest(env.TWILIO_AUTH_TOKEN, signature, webhookUrl, request.body ?? {});
  }
};

function ensureTwilioConfigured() {
  if (!twilioProvider.isConfigured()) {
    throw new HttpError(
      503,
      "Twilio calling is not configured. Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER, and PUBLIC_WEBHOOK_BASE_URL."
    );
  }
}

function mapTwilioStatus(status?: string): CallStatus {
  const normalized = status?.trim().toLowerCase();
  if (!normalized || normalized === "queued" || normalized === "initiated") return "DIALING";
  if (normalized === "ringing") return "RINGING";
  if (normalized === "in-progress" || normalized === "answered") return "ACTIVE";
  if (normalized === "completed") return "COMPLETED";
  if (normalized === "busy" || normalized === "no-answer" || normalized === "canceled") return "MISSED";
  if (normalized === "failed") return "FAILED";
  return "ACTIVE";
}

function normalizeDirection(value?: string): "INBOUND" | "OUTBOUND" | undefined {
  const normalized = value?.toLowerCase();
  if (!normalized) {
    return undefined;
  }

  return normalized.includes("outbound") ? "OUTBOUND" : "INBOUND";
}

function twilioSayLanguage(language?: string | null) {
  const normalized = language?.toLowerCase();
  if (normalized?.startsWith("hi")) return "hi-IN";
  if (normalized?.startsWith("en-gb")) return "en-GB";
  if (normalized?.startsWith("en")) return "en-US";
  return normalized ?? "en-US";
}

function twilioSayAttributes(language: string) {
  return `voice="alice" language="${escapeXml(language)}"`;
}

function toSpeakablePrompt(prompt: string) {
  return prompt
    .replace(/\s+/g, " ")
    .replace(/[`*_#>{}[\]()]/g, "")
    .slice(0, 900);
}

function buildGather(options: { prompt: VoiceAgentPrompt | null; turn: number; innerTwiml: string }) {
  const language = twilioSayLanguage(options.prompt?.language);
  const action = `${twilioWebhookUrl("conversation")}?turn=${options.turn}`;
  return [
    `<Gather input="speech" action="${escapeXml(action)}" method="POST" language="${escapeXml(language)}" speechTimeout="auto" timeout="6" actionOnEmptyResult="true">`,
    options.innerTwiml,
    "</Gather>"
  ].join("");
}

function shortSafetyWarning() {
  return sensitiveDataWarning.replace(
    "For your security, please do not share ",
    "For your security, do not share "
  );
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

function asSerializablePayload(payload: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(payload).filter(([, value]) => typeof value !== "function" && value !== undefined)
  );
}

function compactRecord(payload: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined && value !== null));
}

function escapeXml(value: string) {
  return value.replace(/[<>&'"]/g, (character) => {
    switch (character) {
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case "&":
        return "&amp;";
      case "'":
        return "&apos;";
      case "\"":
        return "&quot;";
      default:
        return character;
    }
  });
}
