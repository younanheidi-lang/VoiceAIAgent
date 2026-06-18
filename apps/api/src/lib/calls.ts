import type { CallStatus } from "@prisma/client";
import { env } from "../config/env";

const callStatuses = new Set<CallStatus>([
  "RINGING",
  "DIALING",
  "ACTIVE",
  "ON_HOLD",
  "TRANSFERRING",
  "COMPLETED",
  "MISSED",
  "FAILED",
  "CALLBACK_REQUESTED"
]);

export function normalizePhoneNumber(value: string) {
  const trimmed = value.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  return `${hasPlus ? "+" : ""}${digits}`;
}

export function isValidPhoneNumber(value: string) {
  return /^\+?[1-9]\d{6,14}$/.test(value);
}

export function isValidE164PhoneNumber(value: string) {
  return /^\+[1-9]\d{6,14}$/.test(value);
}

export function toCallStatus(value: string | undefined, fallback: CallStatus = "ACTIVE"): CallStatus {
  const normalized = value?.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (!normalized) {
    return fallback;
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

  return callStatuses.has(normalized as CallStatus) ? (normalized as CallStatus) : fallback;
}

export function selectTransferNumber(options: {
  explicitNumber?: string | null;
  departmentName?: string | null;
  departmentTransferNumber?: string | null;
  departmentFallbackNumber?: string | null;
}) {
  if (options.explicitNumber) {
    return normalizePhoneNumber(options.explicitNumber);
  }

  const departmentName = options.departmentName?.toLowerCase() ?? "";
  if (departmentName.includes("sales")) {
    return env.OMNIDIMENSION_TRANSFER_SALES_NUMBER;
  }
  if (departmentName.includes("support")) {
    return env.OMNIDIMENSION_TRANSFER_SUPPORT_NUMBER;
  }
  if (departmentName.includes("billing")) {
    return env.OMNIDIMENSION_TRANSFER_BILLING_NUMBER;
  }
  if (departmentName.includes("complaint")) {
    return env.OMNIDIMENSION_TRANSFER_COMPLAINT_NUMBER;
  }

  return options.departmentTransferNumber ?? options.departmentFallbackNumber ?? env.DEFAULT_COMPANY_NUMBER;
}
