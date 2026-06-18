import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../lib/async-handler";
import { requiredParam } from "../lib/request";
import { authorize } from "../middleware/auth";
import {
  activateVoiceAgentPrompt,
  createVoiceAgentPrompt,
  normalizePromptLanguage,
  updateVoiceAgentPrompt
} from "../services/voice-agent-prompts.service";

const promptSchema = z.object({
  title: z.string().min(2),
  departmentId: z.string().optional().nullable().transform((value) => value || null),
  language: z.string().min(2).max(16).default("en").transform(normalizePromptLanguage),
  tone: z.string().min(2).max(80).default("Professional"),
  greetingMessage: z.string().min(5),
  systemPrompt: z.string().min(10),
  fallbackMessage: z.string().min(5),
  transferInstruction: z.string().optional().nullable().transform((value) => value || null),
  isActive: z.boolean().default(false)
});

export const voiceAgentPromptRouter = Router();

voiceAgentPromptRouter.get(
  "/",
  asyncHandler(async (request, response) => {
    const query = z
      .object({
        departmentId: z.string().optional(),
        language: z.string().optional(),
        active: z.string().optional()
      })
      .parse(request.query);

    const prompts = await prisma.voiceAgentPrompt.findMany({
      where: {
        departmentId: query.departmentId === "global" ? null : query.departmentId,
        language: query.language ? normalizePromptLanguage(query.language) : undefined,
        isActive: query.active === undefined ? undefined : query.active === "true"
      },
      include: { department: true },
      orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }]
    });

    response.json({ prompts });
  })
);

voiceAgentPromptRouter.post(
  "/",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const body = promptSchema.parse(request.body);
    const prompt = await createVoiceAgentPrompt(body);
    response.status(201).json({ prompt });
  })
);

voiceAgentPromptRouter.get(
  "/:id",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const prompt = await prisma.voiceAgentPrompt.findUnique({ where: { id }, include: { department: true } });
    if (!prompt) {
      return response.status(404).json({ message: "AI Voice Agent prompt not found." });
    }

    return response.json({ prompt });
  })
);

voiceAgentPromptRouter.put(
  "/:id",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = promptSchema.partial().parse(request.body);
    const prompt = await updateVoiceAgentPrompt(id, body);
    if (!prompt) {
      return response.status(404).json({ message: "AI Voice Agent prompt not found." });
    }

    return response.json({ prompt });
  })
);

voiceAgentPromptRouter.delete(
  "/:id",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const result = await prisma.voiceAgentPrompt.deleteMany({ where: { id } });
    if (!result.count) {
      return response.status(404).json({ message: "AI Voice Agent prompt not found." });
    }

    response.status(204).send();
  })
);

voiceAgentPromptRouter.post(
  "/:id/activate",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const existing = await prisma.voiceAgentPrompt.findUnique({ where: { id } });
    if (!existing) {
      return response.status(404).json({ message: "AI Voice Agent prompt not found." });
    }

    const prompt = await activateVoiceAgentPrompt(existing);
    return response.json({ prompt });
  })
);

voiceAgentPromptRouter.post(
  "/:id/deactivate",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const existing = await prisma.voiceAgentPrompt.findUnique({ where: { id } });
    if (!existing) {
      return response.status(404).json({ message: "AI Voice Agent prompt not found." });
    }

    const prompt = await prisma.voiceAgentPrompt.update({
      where: { id },
      data: { isActive: false },
      include: { department: true }
    });

    response.json({ prompt });
  })
);
