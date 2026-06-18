import type { Prisma, VoiceAgentPrompt } from "@prisma/client";
import { prisma } from "../config/prisma";

export type PromptScope = {
  departmentId?: string | null;
  language?: string | null;
};

export function normalizePromptLanguage(language?: string | null) {
  const normalized = language?.trim().toLowerCase();
  return normalized || "en";
}

export async function findActiveVoiceAgentPrompt(scope: PromptScope) {
  const language = normalizePromptLanguage(scope.language);
  const departmentId = scope.departmentId ?? null;

  if (departmentId) {
    const departmentPrompt = await prisma.voiceAgentPrompt.findFirst({
      where: { departmentId, language, isActive: true },
      include: { department: true },
      orderBy: { updatedAt: "desc" }
    });

    if (departmentPrompt) {
      return departmentPrompt;
    }
  }

  const globalPrompt = await prisma.voiceAgentPrompt.findFirst({
    where: { departmentId: null, language, isActive: true },
    include: { department: true },
    orderBy: { updatedAt: "desc" }
  });

  if (globalPrompt) {
    return globalPrompt;
  }

  if (language !== "en") {
    return prisma.voiceAgentPrompt.findFirst({
      where: { departmentId: null, language: "en", isActive: true },
      include: { department: true },
      orderBy: { updatedAt: "desc" }
    });
  }

  return null;
}

export async function activateVoiceAgentPrompt(prompt: VoiceAgentPrompt) {
  return prisma.$transaction(async (tx) => {
    await deactivateMatchingPrompts(tx, prompt.departmentId, prompt.language, prompt.id);
    return tx.voiceAgentPrompt.update({
      where: { id: prompt.id },
      data: { isActive: true },
      include: { department: true }
    });
  });
}

export async function createVoiceAgentPrompt(data: Prisma.VoiceAgentPromptUncheckedCreateInput) {
  return prisma.$transaction(async (tx) => {
    if (data.isActive) {
      await deactivateMatchingPrompts(tx, data.departmentId ?? null, data.language ?? "en");
    }

    return tx.voiceAgentPrompt.create({
      data,
      include: { department: true }
    });
  });
}

export async function updateVoiceAgentPrompt(id: string, data: Prisma.VoiceAgentPromptUncheckedUpdateInput) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.voiceAgentPrompt.findUnique({ where: { id } });
    if (!existing) {
      return null;
    }

    const nextDepartmentId = typeof data.departmentId === "string" || data.departmentId === null ? data.departmentId : existing.departmentId;
    const nextLanguage = typeof data.language === "string" ? normalizePromptLanguage(data.language) : existing.language;
    const willBeActive = typeof data.isActive === "boolean" ? data.isActive : existing.isActive;

    if (willBeActive) {
      await deactivateMatchingPrompts(tx, nextDepartmentId ?? null, nextLanguage, id);
    }

    return tx.voiceAgentPrompt.update({
      where: { id },
      data: {
        ...data,
        language: typeof data.language === "string" ? normalizePromptLanguage(data.language) : data.language
      },
      include: { department: true }
    });
  });
}

async function deactivateMatchingPrompts(
  tx: Prisma.TransactionClient,
  departmentId: string | null,
  language: string,
  excludeId?: string
) {
  await tx.voiceAgentPrompt.updateMany({
    where: {
      id: excludeId ? { not: excludeId } : undefined,
      departmentId,
      language: normalizePromptLanguage(language),
      isActive: true
    },
    data: { isActive: false }
  });
}
