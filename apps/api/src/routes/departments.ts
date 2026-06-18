import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../lib/async-handler";
import { requiredParam } from "../lib/request";
import { authorize } from "../middleware/auth";

const departmentSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional().nullable(),
  transferNumber: z.string().optional().nullable(),
  fallbackNumber: z.string().optional().nullable(),
  workingHours: z.string().optional().nullable(),
  isActive: z.boolean().default(true)
});

export const departmentRouter = Router();

departmentRouter.get(
  "/",
  asyncHandler(async (_request, response) => {
    const departments = await prisma.department.findMany({
      include: { _count: { select: { users: true, calls: true, tickets: true } } },
      orderBy: { name: "asc" }
    });

    response.json({ departments });
  })
);

departmentRouter.post(
  "/",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const body = departmentSchema.parse(request.body);
    const department = await prisma.department.create({ data: body });
    response.status(201).json({ department });
  })
);

departmentRouter.get(
  "/:id",
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const department = await prisma.department.findUnique({
      where: { id },
      include: { users: true, tickets: true, calls: { orderBy: { createdAt: "desc" }, take: 20 } }
    });
    if (!department) {
      return response.status(404).json({ message: "Department not found." });
    }

    return response.json({ department });
  })
);

departmentRouter.put(
  "/:id",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    const body = departmentSchema.partial().parse(request.body);
    const department = await prisma.department.update({ where: { id }, data: body });
    response.json({ department });
  })
);

departmentRouter.delete(
  "/:id",
  authorize("SUPER_ADMIN", "ADMIN"),
  asyncHandler(async (request, response) => {
    const id = requiredParam(request);
    await prisma.department.update({ where: { id }, data: { isActive: false } });
    response.status(204).send();
  })
);
