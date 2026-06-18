import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../lib/async-handler";
import { requiredParam } from "../lib/request";
import { nextTicketNumber } from "../lib/ticket-number";
import { redactSensitiveText } from "../lib/security";
import { emitRealtimeEvent } from "../realtime";

const ticketCreateSchema = z.object({
  customerId: z.string().optional(),
  customer: z
    .object({
      name: z.string().min(2),
      phone: z.string().min(7),
      email: z.string().email().optional().nullable(),
      businessName: z.string().optional().nullable(),
      serviceType: z.string().optional().nullable()
    })
    .optional(),
  callId: z.string().optional().nullable(),
  departmentId: z.string().optional().nullable(),
  assignedAgentId: z.string().optional().nullable(),
  category: z
    .enum([
      "WEBSITE_ISSUE",
      "MOBILE_APP_ISSUE",
      "DIGITAL_MARKETING_ISSUE",
      "AI_AUTOMATION_ISSUE",
      "BILLING_ISSUE",
      "PROJECT_DELAY",
      "TECHNICAL_SUPPORT",
      "SERVICE_QUALITY_ISSUE",
      "GENERAL_COMPLAINT",
      "OTHER"
    ])
    .default("GENERAL_COMPLAINT"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  status: z.enum(["OPEN", "IN_PROGRESS", "WAITING_FOR_CUSTOMER", "ESCALATED", "RESOLVED", "CLOSED"]).default("OPEN"),
  subject: z.string().min(3),
  description: z.string().min(5),
  internalNotes: z.string().optional().nullable(),
  dueDate: z.coerce.date().optional().nullable()
});

const ticketUpdateSchema = ticketCreateSchema
  .omit({ customer: true, customerId: true })
  .partial()
  .extend({ customerId: z.string().optional() });

async function resolveCustomer(body: z.infer<typeof ticketCreateSchema>) {
  if (body.customerId) {
    return body.customerId;
  }

  if (!body.customer) {
    throw Object.assign(new Error("customerId or customer details are required."), { status: 422 });
  }

  const customer = await prisma.customer.upsert({
    where: { phone: body.customer.phone },
    create: {
      name: body.customer.name,
      phone: body.customer.phone,
      email: body.customer.email,
      businessName: body.customer.businessName,
      serviceType: body.customer.serviceType
    },
    update: {
      name: body.customer.name,
      email: body.customer.email,
      businessName: body.customer.businessName,
      serviceType: body.customer.serviceType
    }
  });

  return customer.id;
}

export const ticketRouter = Router();

ticketRouter.get(
  "/",
  asyncHandler(async (request, response) => {
    const query = z
      .object({
        q: z.string().optional(),
        status: z.string().optional(),
        priority: z.string().optional(),
        departmentId: z.string().optional()
      })
      .parse(request.query);

    const tickets = await prisma.ticket.findMany({
      where: {
        status: query.status ? (query.status as never) : undefined,
        priority: query.priority ? (query.priority as never) : undefined,
        departmentId: query.departmentId,
        OR: query.q
          ? [
              { ticketNumber: { contains: query.q, mode: "insensitive" } },
              { subject: { contains: query.q, mode: "insensitive" } },
              { description: { contains: query.q, mode: "insensitive" } },
              { customer: { name: { contains: query.q, mode: "insensitive" } } },
              { customer: { phone: { contains: query.q } } }
            ]
          : undefined
      },
      include: { customer: true, department: true, assignedAgent: true, call: true },
      orderBy: { updatedAt: "desc" },
      take: 100
    });

    response.json({ tickets });
  })
);

ticketRouter.post(
  "/",
  asyncHandler(async (request, response) => {
    const body = ticketCreateSchema.parse(request.body);
    const customerId = await resolveCustomer(body);

    const ticket = await prisma.ticket.create({
      data: {
        ticketNumber: await nextTicketNumber(),
        customerId,
        callId: body.callId,
        departmentId: body.departmentId,
        assignedAgentId: body.assignedAgentId,
        category: body.category,
        priority: body.priority,
        status: body.status,
        subject: body.subject,
        description: redactSensitiveText(body.description) ?? body.description,
        internalNotes: redactSensitiveText(body.internalNotes),
        dueDate: body.dueDate
      },
      include: { customer: true, department: true, assignedAgent: true, call: true }
    });

    emitRealtimeEvent("ticket_created", ticket);
    response.status(201).json({ ticket });
  })
);

ticketRouter.get(
  "/:id",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const ticket = await prisma.ticket.findUnique({
      where: { id },
      include: { customer: true, department: true, assignedAgent: true, call: true }
    });

    if (!ticket) {
      return response.status(404).json({ message: "Ticket not found." });
    }

    return response.json({ ticket });
  })
);

ticketRouter.put(
  "/:id",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = ticketUpdateSchema.parse(request.body);
    const ticket = await prisma.ticket.update({
      where: { id },
      data: {
        ...body,
        description: redactSensitiveText(body.description),
        internalNotes: redactSensitiveText(body.internalNotes)
      },
      include: { customer: true, department: true, assignedAgent: true, call: true }
    });

    emitRealtimeEvent("ticket_updated", ticket);
    response.json({ ticket });
  })
);

ticketRouter.post(
  "/:id/notes",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = z.object({ note: z.string().min(2) }).parse(request.body);
    const existing = await prisma.ticket.findUnique({ where: { id } });

    if (!existing) {
      return response.status(404).json({ message: "Ticket not found." });
    }

    const noteLine = `[${new Date().toISOString()}] ${request.user?.name ?? "Agent"}: ${redactSensitiveText(body.note)}`;
    const ticket = await prisma.ticket.update({
      where: { id },
      data: { internalNotes: [existing.internalNotes, noteLine].filter(Boolean).join("\n") },
      include: { customer: true, department: true, assignedAgent: true, call: true }
    });

    emitRealtimeEvent("ticket_updated", ticket);
    return response.json({ ticket });
  })
);

ticketRouter.post(
  "/:id/escalate",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = z.object({ reason: z.string().optional() }).parse(request.body);
    const ticket = await prisma.ticket.update({
      where: { id },
      data: {
        status: "ESCALATED",
        priority: "URGENT",
        internalNotes: body.reason ? `Escalated: ${redactSensitiveText(body.reason)}` : undefined
      },
      include: { customer: true, department: true, assignedAgent: true, call: true }
    });

    emitRealtimeEvent("ticket_updated", ticket);
    response.json({ ticket });
  })
);

ticketRouter.post(
  "/:id/close",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const ticket = await prisma.ticket.update({
      where: { id },
      data: { status: "CLOSED" },
      include: { customer: true, department: true, assignedAgent: true, call: true }
    });

    emitRealtimeEvent("ticket_updated", ticket);
    response.json({ ticket });
  })
);

ticketRouter.post(
  "/:id/reopen",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const ticket = await prisma.ticket.update({
      where: { id },
      data: { status: "OPEN" },
      include: { customer: true, department: true, assignedAgent: true, call: true }
    });

    emitRealtimeEvent("ticket_updated", ticket);
    response.json({ ticket });
  })
);
