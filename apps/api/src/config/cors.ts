import type { CorsOptions } from "cors";
import { env } from "./env";

function normalizeOrigin(origin: string) {
  const trimmed = origin.trim();
  return trimmed.endsWith("/") ? trimmed.slice(0, -1) : trimmed;
}

function parseOriginList(value: string) {
  return value
    .split(",")
    .map(normalizeOrigin)
    .filter(Boolean);
}

export const allowedCorsOrigins = Array.from(
  new Set(
    ["http://localhost:3000", env.APP_URL, env.FRONTEND_ORIGIN, ...parseOriginList(env.ADDITIONAL_ALLOWED_ORIGINS)]
      .filter((origin): origin is string => Boolean(origin))
      .map(normalizeOrigin)
  )
);

export const corsOptions: CorsOptions = {
  origin(origin, callback) {
    if (!origin) {
      return callback(null, true);
    }

    const normalizedOrigin = normalizeOrigin(origin);
    return callback(null, allowedCorsOrigins.includes(normalizedOrigin));
  },
  credentials: true
};
