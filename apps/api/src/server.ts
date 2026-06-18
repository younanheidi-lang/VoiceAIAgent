import { createServer } from "http";
import { prisma } from "./config/prisma";
import { env } from "./config/env";
import { getRedis } from "./config/redis";
import { createApp } from "./app";
import { configureSocket } from "./socket";

async function bootstrap() {
  const app = createApp();
  const httpServer = createServer(app);
  configureSocket(httpServer);

  try {
    await getRedis().connect();
  } catch {
    console.warn("Continuing without Redis connection. Live state will use database and Socket.IO only.");
  }

  httpServer.listen(env.PORT, () => {
    console.log(`Customer Support Team API listening on ${env.API_URL} (port ${env.PORT})`);
  });

  const shutdown = async () => {
    await prisma.$disconnect();
    httpServer.close(() => process.exit(0));
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

bootstrap().catch((error) => {
  console.error(error);
  process.exit(1);
});
