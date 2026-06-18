import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../lib/async-handler";
import { requiredParam } from "../lib/request";
import { redactSensitiveText } from "../lib/security";

const customerSchema = z.object({
  name: z.string().min(2),
  phone: z.string().min(7),
  whatsapp: z.string().optional().nullable(),
  email: z.string().email().optional().nullable(),
  businessName: z.string().optional().nullable(),
  businessType: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  serviceType: z.string().optional().nullable(),
  status: z.string().optional(),
  notes: z.string().optional().nullable()
});

export const customerRouter = Router();

customerRouter.get(
  "/",
  asyncHandler(async (request, response) => {
    const query = z
      .object({
        q: z.string().optional(),
        page: z.coerce.number().min(1).default(1),
        pageSize: z.coerce.number().min(1).max(100).default(25)
      })
      .parse(request.query);

    const where = query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: "insensitive" as const } },
            { phone: { contains: query.q } },
            { email: { contains: query.q, mode: "insensitive" as const } },
            { businessName: { contains: query.q, mode: "insensitive" as const } }
          ]
        }
      : {};

    const [customers, total] = await Promise.all([
      prisma.customer.findMany({
        where,
        include: { _count: { select: { calls: true, tickets: true } } },
        orderBy: { updatedAt: "desc" },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize
      }),
      prisma.customer.count({ where })
    ]);

    response.json({ customers, total, page: query.page, pageSize: query.pageSize });
  })
);

customerRouter.post(
  "/",
  asyncHandler(async (request, response) => {
    const body = customerSchema.parse(request.body);
    const customer = await prisma.customer.upsert({
      where: { phone: body.phone },
      create: { ...body, notes: redactSensitiveText(body.notes) },
      update: { ...body, notes: redactSensitiveText(body.notes) }
    });

    response.status(201).json({ customer });
  })
);

customerRouter.get(
  "/search",
  asyncHandler(async (request, response) => {
    const query = z.object({ phone: z.string().min(4) }).parse(request.query);
    const customer = await prisma.customer.findFirst({
      where: { phone: { contains: query.phone } },
      include: { calls: { orderBy: { createdAt: "desc" }, take: 5 }, tickets: { orderBy: { createdAt: "desc" }, take: 5 } }
    });

    response.json({ customer });
  })
);

customerRouter.get(
  "/:id",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const customer = await prisma.customer.findUnique({
      where: { id },
      include: {
        calls: { include: { department: true, agent: true }, orderBy: { createdAt: "desc" } },
        tickets: { include: { department: true, assignedAgent: true }, orderBy: { createdAt: "desc" } }
      }
    });

    if (!customer) {
      return response.status(404).json({ message: "Customer not found." });
    }

    return response.json({ customer });
  })
);

customerRouter.put(
  "/:id",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = customerSchema.partial().parse(request.body);
    const customer = await prisma.customer.update({
      where: { id },
      data: { ...body, notes: redactSensitiveText(body.notes) }
    });

    response.json({ customer });
  })
);
