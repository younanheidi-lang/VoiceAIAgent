import { prisma } from "../config/prisma";

export async function nextTicketNumber() {
  const year = new Date().getFullYear();
  const count = await prisma.ticket.count({
    where: {
      createdAt: {
        gte: new Date(`${year}-01-01T00:00:00.000Z`)
      }
    }
  });

  return `CST-${year}-${String(count + 1).padStart(5, "0")}`;
}
