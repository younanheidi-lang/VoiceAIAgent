import Redis from "ioredis";
import { env } from "./env";

let redisClient: Redis | null = null;

export function getRedis() {
  if (!redisClient) {
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 2,
      lazyConnect: true
    });

    redisClient.on("error", (error) => {
      console.warn("Redis unavailable:", error.message);
    });
  }

  return redisClient;
}
