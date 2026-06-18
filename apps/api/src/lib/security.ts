import type { Request } from "express";
import { env } from "../config/env";

const sensitivePatterns = [
  /\b(?:\d[ -]*?){13,19}\b/g,
  /\b(?:cvv|cvc|otp|one[-\s]?time password|upi\s*pin|password|passcode|banking credentials?|net\s*banking|internet banking|seed phrase|private key)\s*[:\-]?\s*[^\n,.]+/gi,
  /\b(?:card number|full card|debit card|credit card)\s*[:\-]?\s*(?:\d[ -]*?){8,19}\b/gi
];

const sensitiveCredentialPattern =
  /\b(?:cvv|cvc|otp|one[-\s]?time password|upi\s*pin|password|passcode|banking credentials?|net\s*banking|internet banking|seed phrase|private key|full card|card number|debit card|credit card)\b/i;

const allowedTwilioProviderPayloadKeys = new Set([
  "sid",
  "callsid",
  "parentcallsid",
  "recordingsid",
  "transcriptionsid",
  "providercallid",
  "callstatus",
  "providerstatus",
  "status",
  "normalizedstatus",
  "direction",
  "calldirection",
  "provider",
  "timestamp",
  "datecreated",
  "dateupdated",
  "starttime",
  "endtime",
  "callduration",
  "duration",
  "recordingduration",
  "recordingstatus",
  "transcriptionstatus",
  "voicepromptid",
  "voicepromptlanguage",
  "voiceprompttitle",
  "conversationturn",
  "lastspeechconfidence",
  "confidence",
  "sensitivecredentialdetected"
]);

const maskedTwilioProviderPayloadKeys = new Set(["from", "to", "accountsid"]);

export function redactSensitiveText(input?: string | null) {
  if (!input) {
    return input ?? undefined;
  }

  return sensitivePatterns.reduce((value, pattern) => value.replace(pattern, "[REDACTED]"), input);
}

export function containsSensitiveCredential(input?: string | null) {
  if (!input) {
    return false;
  }

  return sensitiveCredentialPattern.test(input) || /\b(?:\d[ -]*?){13,19}\b/.test(input);
}

export function sanitizeTwilioProviderPayload(payload: Record<string, unknown>) {
  const sanitized: Record<string, string | number | boolean> = {};

  for (const [key, value] of Object.entries(payload)) {
    const normalizedKey = key.toLowerCase();
    if (maskedTwilioProviderPayloadKeys.has(normalizedKey)) {
      if (typeof value === "string" && value.trim()) {
        sanitized[key] = maskProviderIdentifier(value);
      }
      continue;
    }

    if (!allowedTwilioProviderPayloadKeys.has(normalizedKey)) {
      continue;
    }

    if (typeof value === "string") {
      const redacted = redactSensitiveText(value.trim());
      if (redacted) {
        sanitized[key] = redacted;
      }
      continue;
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      sanitized[key] = value;
      continue;
    }

    if (typeof value === "boolean") {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

export function verifyWebhookSecret(request: Request) {
  const token =
    request.header("x-omnidimension-webhook-secret") ??
    request.header("x-webhook-secret") ??
    request.header("authorization")?.replace(/^Bearer\s+/i, "");

  return Boolean(token && token === env.OMNIDIMENSION_WEBHOOK_SECRET);
}

export const welcomeMessage =
  "Thank you for calling Customer Support Team. My name is Natasha, your AI Support Assistant. I can help you with service inquiries, project support, billing queries, complaints, or connect you with the right department. How may I assist you today?";

export const ivrPrompt =
  "Thank you for calling Customer Support Team. For Sales, press 1. For Customer Support, press 2. For Billing, press 3. For Complaints, press 4. To speak with an agent, press 0.";

export const sensitiveDataWarning =
  "For your security, please do not share OTP, CVV, passwords, full card details, UPI PIN, seed phrases, private keys, or banking credentials.";

function maskProviderIdentifier(value: string) {
  const normalized = value.trim();
  return normalized.length > 4 ? `****${normalized.slice(-4)}` : "[MASKED]";
}
