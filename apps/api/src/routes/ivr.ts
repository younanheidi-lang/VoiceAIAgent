import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../lib/async-handler";
import { requiredParam } from "../lib/request";
import { authorize } from "../middleware/auth";
import { ivrPrompt, welcomeMessage } from "../lib/security";

const ivrMenuSchema = z.object({
  name: z.string().min(2),
  greetingMessage: z.string().min(10).default(welcomeMessage),
  noInputMessage: z.string().min(5).default("I did not hear your selection. Please say Sales, Support, Billing, Complaint, or Representative."),
  invalidInputMessage: z.string().min(5).default("I am sorry, that option is not available. Please choose from the menu."),
  isActive: z.boolean().default(true)
});

const ivrOptionSchema = z.object({
  digit: z.string().min(1).max(2),
  voiceKeyword: z.string().min(2),
  label: z.string().min(2),
  actionType: z.enum(["ROUTE_DEPARTMENT", "TRANSFER_NUMBER", "CREATE_CALLBACK", "HUMAN_QUEUE"]),
  targetDepartmentId: z.string().optional().nullable(),
  targetPhoneNumber: z.string().optional().nullable()
});

export const ivrRouter = Router();

ivrRouter.get(
  "/",
  asyncHandler(async (_request, response) => {
    const menus = await prisma.iVRMenu.findMany({
      include: { options: { include: { targetDepartment: true }, orderBy: { digit: "asc" } } },
      orderBy: { createdAt: "desc" }
    });

    response.json({ menus, defaultPrompt: ivrPrompt });
  })
);

ivrRouter.post(
  "/",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const body = ivrMenuSchema.parse(request.body);
    const menu = await prisma.iVRMenu.create({ data: body });
    response.status(201).json({ menu });
  })
);

ivrRouter.put(
  "/:id",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = ivrMenuSchema.partial().parse(request.body);
    const menu = await prisma.iVRMenu.update({ where: { id }, data: body });
    response.json({ menu });
  })
);

ivrRouter.post(
  "/:id/options",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = ivrOptionSchema.parse(request.body);
    const option = await prisma.iVROption.create({
      data: {
        ivrMenuId: id,
        digit: body.digit,
        voiceKeyword: body.voiceKeyword,
        label: body.label,
        actionType: body.actionType,
        targetDepartmentId: body.targetDepartmentId,
        targetPhoneNumber: body.targetPhoneNumber
      },
      include: { targetDepartment: true }
    });

    response.status(201).json({ option });
  })
);

ivrRouter.put(
  "/options/:id",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = ivrOptionSchema.partial().parse(request.body);
    const option = await prisma.iVROption.update({ where: { id }, data: body });
    response.json({ option });
  })
);

ivrRouter.delete(
  "/options/:id",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    await prisma.iVROption.delete({ where: { id } });
    response.status(204).send();
  })
);
