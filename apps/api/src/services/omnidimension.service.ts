import { timingSafeEqual } from "crypto";
import type { Request } from "express";
import { env } from "../config/env";

export const OMNIDIMENSION_NOT_CONFIGURED_MESSAGE =
  "OmniDimension API is not configured. Test call logged only.";

type OmniDimensionProvider = "omnidimension";

type OmniDimensionResultBase = {
  provider: OmniDimensionProvider;
  endpoint?: string;
  message?: string;
};

export type OmniDimensionSkippedResult = OmniDimensionResultBase & {
  ok: true;
  configured: false;
};

export type OmniDimensionSuccessResult = OmniDimensionResultBase & {
  ok: true;
  configured: true;
  statusCode: number;
  data: unknown;
  callId?: string;
  status?: string;
};

export type OmniDimensionFailureResult = OmniDimensionResultBase & {
  ok: false;
  configured: true;
  statusCode?: number;
  data?: unknown;
  message: string;
};

export type OmniDimensionResult =
  | OmniDimensionSkippedResult
  | OmniDimensionSuccessResult
  | OmniDimensionFailureResult;

export type StartOutboundCallPayload = {
  toNumber: string;
  fromNumber?: string;
  customerName?: string | null;
  localCallId?: string;
};

export type TransferCallPayload = {
  omniCallId?: string | null;
  transferNumber: string;
  reason?: string | null;
};

export type NormalizedStructuredData = {
  customerName?: string;
  phone?: string;
  email?: string;
  businessName?: string;
  businessType?: string;
  city?: string;
  department?: string;
  reasonForCall?: string;
  complaintCategory?: string;
  complaintDetails?: string;
  requiredService?: string;
  urgency?: string;
  preferredCallbackTime?: string;
  transferStatus?: string;
  callSummary?: string;
  leadQuality?: string;
};

export type NormalizedWebhookPayload = {
  omniCallId?: string;
  fromNumber?: string;
  toNumber?: string;
  status?: string;
  department?: string;
  intent?: string;
  agent?: string;
  transcript?: string;
  isFinal?: boolean;
  recordingUrl?: string;
  aiSummary?: string;
  startedAt?: Date;
  endedAt?: Date;
  duration?: number;
  transferNumber?: string;
  reason?: string;
  structuredData: NormalizedStructuredData;
};

export function isOutboundCallingConfigured() {
  return Boolean(env.OMNIDIMENSION_API_KEY.trim() && env.OMNIDIMENSION_AGENT_ID.trim());
}

export function isOmniDimensionApiConfigured() {
  return Boolean(env.OMNIDIMENSION_API_KEY.trim());
}

export async function startOutboundCall(payload: StartOutboundCallPayload): Promise<OmniDimensionResult> {
  if (!isOutboundCallingConfigured()) {
    return skippedResult(OMNIDIMENSION_NOT_CONFIGURED_MESSAGE);
  }

  return requestOmniDimension("/api/v1/calls/dispatch", {
    agent_id: parseEnvInteger(env.OMNIDIMENSION_AGENT_ID) ?? env.OMNIDIMENSION_AGENT_ID,
    to_number: payload.toNumber,
    from_number_id: parseEnvInteger(env.OMNIDIMENSION_PHONE_NUMBER_ID),
    call_context: {
      localCallId: payload.localCallId,
      fromNumber: payload.fromNumber ?? env.DEFAULT_COMPANY_NUMBER,
      customerName: payload.customerName ?? undefined,
      brand: "Customer Support Team"
    }
  });
}

export async function transferCall(payload: TransferCallPayload): Promise<OmniDimensionResult> {
  if (!isOmniDimensionApiConfigured() || !payload.omniCallId) {
    return skippedResult("OmniDimension call ID or API key is missing. Transfer attempt logged only.");
  }

  // TODO: Confirm OmniDimension's production transfer endpoint and exact payload names.
  return requestOmniDimension("/v1/calls/transfer", {
    call_id: payload.omniCallId,
    phone_number: payload.transferNumber,
    reason: payload.reason ?? undefined
  });
}

export async function endCall(omniCallId?: string | null): Promise<OmniDimensionResult> {
  if (!isOmniDimensionApiConfigured() || !omniCallId) {
    return skippedResult("OmniDimension call ID or API key is missing. Call ended locally only.");
  }

  // TODO: Confirm OmniDimension's production call-end endpoint and exact payload names.
  return requestOmniDimension(`/v1/calls/${encodeURIComponent(omniCallId)}/end`, {});
}

export async function getCallStatus(omniCallId?: string | null): Promise<OmniDimensionResult> {
  if (!isOmniDimensionApiConfigured() || !omniCallId) {
    return skippedResult("OmniDimension call ID or API key is missing. Call status was not requested.");
  }

  // TODO: Confirm OmniDimension's production call-status lookup endpoint.
  return requestOmniDimension(`/v1/calls/${encodeURIComponent(omniCallId)}`, undefined, "GET");
}

export async function updateOmniCallControl(
  omniCallId: string | null | undefined,
  action: "hold" | "resume" | "end"
): Promise<OmniDimensionResult> {
  if (action === "end") {
    return endCall(omniCallId);
  }

  if (!isOmniDimensionApiConfigured() || !omniCallId) {
    return skippedResult(`OmniDimension call ID or API key is missing. ${action} applied locally only.`);
  }

  // TODO: Confirm OmniDimension's production hold/resume endpoint and exact payload names.
  return requestOmniDimension(`/v1/calls/${encodeURIComponent(omniCallId)}/${action}`, {});
}

export function verifyWebhookSecret(request: Request) {
  const expected = env.OMNIDIMENSION_WEBHOOK_SECRET;
  const token =
    request.header("x-omnidimension-webhook-secret") ??
    request.header("x-webhook-secret") ??
    request.header("authorization")?.replace(/^Bearer\s+/i, "");

  if (!token || !expected) {
    return false;
  }

  const tokenBuffer = Buffer.from(token);
  const expectedBuffer = Buffer.from(expected);
  return tokenBuffer.length === expectedBuffer.length && timingSafeEqual(tokenBuffer, expectedBuffer);
}

export function normalizeWebhookPayload(input: unknown): NormalizedWebhookPayload {
  const root = asRecord(parseMaybeJson(input));
  const data = asRecord(root.data);
  const call = asRecord(root.call ?? data.call);
  const customer = asRecord(root.customer ?? data.customer ?? call.customer);
  const agent = asRecord(root.agent ?? data.agent ?? call.agent);
  const analysis = asRecord(root.analysis ?? root.ai ?? data.analysis ?? data.ai ?? call.analysis);
  const rawStructured = asRecord(
    root.structuredData ??
      root.structured_data ??
      root.extractedData ??
      root.extracted_data ??
      data.structuredData ??
      data.structured_data ??
      data.extractedData ??
      data.extracted_data ??
      analysis.structuredData
  );

  const structuredData: NormalizedStructuredData = {
    customerName: firstString(rawStructured.customerName, rawStructured.customer_name, root.customerName, customer.name),
    phone: firstString(
      rawStructured.phone,
      rawStructured.phoneNumber,
      rawStructured.phone_number,
      root.phone,
      root.phoneNumber,
      customer.phone
    ),
    email: firstString(rawStructured.email, root.email, customer.email),
    businessName: firstString(rawStructured.businessName, rawStructured.business_name, root.businessName, customer.businessName),
    businessType: firstString(rawStructured.businessType, rawStructured.business_type, root.businessType, customer.businessType),
    city: firstString(rawStructured.city, root.city, customer.city),
    department: firstString(rawStructured.department, root.department, analysis.department),
    reasonForCall: firstString(
      rawStructured.reasonForCall,
      rawStructured.reason_for_call,
      rawStructured.reason,
      root.reasonForCall,
      root.reason,
      analysis.intent
    ),
    complaintCategory: firstString(
      rawStructured.complaintCategory,
      rawStructured.complaint_category,
      root.complaintCategory
    ),
    complaintDetails: firstString(
      rawStructured.complaintDetails,
      rawStructured.complaint_details,
      root.complaintDetails
    ),
    requiredService: firstString(
      rawStructured.requiredService,
      rawStructured.required_service,
      rawStructured.serviceType,
      rawStructured.service_type,
      root.requiredService
    ),
    urgency: firstString(rawStructured.urgency, root.urgency),
    preferredCallbackTime: firstString(
      rawStructured.preferredCallbackTime,
      rawStructured.preferred_callback_time,
      root.preferredCallbackTime
    ),
    transferStatus: firstString(rawStructured.transferStatus, rawStructured.transfer_status, root.transferStatus),
    callSummary: firstString(rawStructured.callSummary, rawStructured.call_summary, root.callSummary, analysis.summary),
    leadQuality: firstString(rawStructured.leadQuality, rawStructured.lead_quality, root.leadQuality)
  };

  return {
    omniCallId: firstString(
      root.omniCallId,
      root.omni_call_id,
      root.callId,
      root.call_id,
      call.omniCallId,
      call.omni_call_id,
      call.callId,
      call.call_id,
      call.id,
      data.omniCallId,
      data.omni_call_id,
      data.callId,
      data.call_id
    ),
    fromNumber: firstString(
      root.fromNumber,
      root.from_number,
      root.callerNumber,
      root.caller_number,
      root.caller,
      root.from,
      call.fromNumber,
      call.from_number,
      call.from,
      data.fromNumber,
      data.from_number,
      data.from,
      structuredData.phone,
      customer.phone
    ),
    toNumber: firstString(
      root.toNumber,
      root.to_number,
      root.receiverNumber,
      root.receiver_number,
      root.calledNumber,
      root.called_number,
      root.to,
      call.toNumber,
      call.to_number,
      call.to,
      data.toNumber,
      data.to_number,
      data.to
    ),
    status: normalizeCallStatus(firstString(root.status, call.status, data.status, root.callStatus, data.callStatus)),
    department: firstString(root.department, data.department, call.department, structuredData.department, analysis.department),
    intent: firstString(
      root.intent,
      data.intent,
      call.intent,
      root.reasonForCall,
      root.reason,
      structuredData.reasonForCall,
      analysis.intent
    ),
    agent: firstString(root.agentId, root.agent, data.agentId, agent.id, agent.email, agent.name),
    transcript: firstString(root.transcript, root.text, data.transcript, data.text, call.transcript),
    isFinal: firstBoolean(root.isFinal, root.final, data.isFinal, data.final),
    recordingUrl: firstString(root.recordingUrl, root.recording_url, data.recordingUrl, data.recording_url, call.recordingUrl),
    aiSummary: firstString(root.aiSummary, root.ai_summary, root.summary, data.aiSummary, data.ai_summary, analysis.summary),
    startedAt: firstDate(root.startedAt, root.started_at, root.startTime, data.startedAt, call.startedAt),
    endedAt: firstDate(root.endedAt, root.ended_at, root.endTime, data.endedAt, call.endedAt),
    duration: firstNumber(root.duration, root.durationSeconds, root.duration_seconds, data.duration, call.duration),
    transferNumber: firstString(root.transferNumber, root.transfer_number, data.transferNumber, data.transfer_number),
    reason: firstString(root.reason, data.reason, structuredData.reasonForCall),
    structuredData
  };
}

async function requestOmniDimension(
  path: string,
  body?: unknown,
  method: "GET" | "POST" = "POST"
): Promise<OmniDimensionResult> {
  const endpoint = buildOmniDimensionUrl(path);

  try {
    const response = await fetch(endpoint, {
      method,
      headers: {
        Authorization: `Bearer ${env.OMNIDIMENSION_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: method === "GET" ? undefined : JSON.stringify(body ?? {})
    });
    const data = await parseResponseBody(response);

    if (!response.ok) {
      return {
        ok: false,
        configured: true,
        provider: "omnidimension",
        endpoint: path,
        statusCode: response.status,
        data: sanitizeProviderPayload(data),
        message: `OmniDimension request failed with HTTP ${response.status}.`
      };
    }

    return {
      ok: true,
      configured: true,
      provider: "omnidimension",
      endpoint: path,
      statusCode: response.status,
      data: sanitizeProviderPayload(data),
      callId: extractCallId(data),
      status: extractProviderStatus(data)
    };
  } catch (error) {
    const message = error instanceof Error ? formatProviderError(error) : "OmniDimension request failed.";
    return {
      ok: false,
      configured: true,
      provider: "omnidimension",
      endpoint: path,
      message: sanitizeProviderMessage(message)
    };
  }
}

function buildOmniDimensionUrl(path: string) {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  let baseUrl = env.OMNIDIMENSION_BASE_URL.replace(/\/+$/, "");

  if (baseUrl.endsWith("/api/v1") && normalizedPath.startsWith("/api/v1/")) {
    baseUrl = baseUrl.slice(0, -"/api/v1".length);
  }

  return `${baseUrl}${normalizedPath}`;
}

function skippedResult(message: string): OmniDimensionSkippedResult {
  return {
    ok: true,
    configured: false,
    provider: "omnidimension",
    message
  };
}

async function parseResponseBody(response: Response) {
  const text = await response.text();
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function extractCallId(data: unknown) {
  const root = asRecord(data);
  const nested = asRecord(root.data);
  const call = asRecord(root.call ?? nested.call);
  return firstString(
    root.call_id,
    root.callId,
    root.requestId,
    root.request_id,
    root.id,
    nested.call_id,
    nested.callId,
    nested.requestId,
    nested.request_id,
    nested.id,
    call.call_id,
    call.callId,
    call.requestId,
    call.request_id,
    call.id
  );
}

function extractProviderStatus(data: unknown) {
  const root = asRecord(data);
  const nested = asRecord(root.data);
  const call = asRecord(root.call ?? nested.call);
  return firstString(root.status, nested.status, call.status);
}

function sanitizeProviderPayload(value: unknown): unknown {
  if (typeof value === "string") {
    return sanitizeProviderMessage(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeProviderPayload(item));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, sanitizeProviderPayload(item)])
    );
  }

  return value;
}

function sanitizeProviderMessage(value: string) {
  const apiKey = env.OMNIDIMENSION_API_KEY.trim();
  return apiKey ? value.replaceAll(apiKey, "[REDACTED_OMNIDIMENSION_API_KEY]") : value;
}

function formatProviderError(error: Error) {
  const cause = (error as Error & { cause?: unknown }).cause;
  if (cause instanceof Error && cause.message) {
    return `${error.message}: ${cause.message}`;
  }

  if (cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string") {
    return `${error.message}: ${cause.message}`;
  }

  return error.message;
}

function parseEnvInteger(value: string) {
  if (!value.trim()) {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : undefined;
}

function parseMaybeJson(value: unknown) {
  if (typeof value !== "string") {
    return value;
  }

  try {
    return JSON.parse(value) as unknown;
  } catch {
    return {};
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function firstString(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }

    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }

  return undefined;
}

function firstBoolean(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "boolean") {
      return value;
    }

    if (typeof value === "string") {
      const normalized = value.toLowerCase();
      if (["true", "yes", "1", "final"].includes(normalized)) {
        return true;
      }
      if (["false", "no", "0", "partial"].includes(normalized)) {
        return false;
      }
    }
  }

  return undefined;
}

function firstNumber(...values: unknown[]) {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return Math.max(0, Math.round(value));
    }

    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return Math.max(0, Math.round(parsed));
      }
    }
  }

  return undefined;
}

function firstDate(...values: unknown[]) {
  for (const value of values) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value;
    }

    if (typeof value === "string" || typeof value === "number") {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) {
        return date;
      }
    }
  }

  return undefined;
}

function normalizeCallStatus(value?: string) {
  const normalized = value?.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (!normalized) {
    return undefined;
  }

  if (normalized === "ENDED" || normalized === "END" || normalized === "FINISHED") {
    return "COMPLETED";
  }

  if (normalized === "TRANSFERRED") {
    return "TRANSFERRING";
  }

  if (normalized === "IN_PROGRESS" || normalized === "CONNECTED") {
    return "ACTIVE";
  }

  if (normalized === "NO_ANSWER") {
    return "MISSED";
  }

  return normalized;
}
