import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: process.env.DOTENV_CONFIG_PATH });
dotenv.config({ path: "../../.env" });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().default("postgresql://postgres:postgres@localhost:5433/customer_support_team?schema=public"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  JWT_SECRET: z.string().min(16).default("development-only-change-before-production"),
  TELEPHONY_PROVIDER: z.enum(["twilio", "omnidimension"]).default("twilio"),
  TWILIO_ACCOUNT_SID: z.string().optional().default(""),
  TWILIO_AUTH_TOKEN: z.string().optional().default(""),
  TWILIO_PHONE_NUMBER: z.string().optional().default(""),
  PUBLIC_WEBHOOK_BASE_URL: z.string().optional().default(""),
  TELEPHONY_RECORD_CALLS: z
    .string()
    .optional()
    .default("false")
    .transform((value) => value.toLowerCase() === "true"),
  TELEPHONY_TRANSCRIBE_CALLS: z
    .string()
    .optional()
    .default("false")
    .transform((value) => value.toLowerCase() === "true"),
  OMNIDIMENSION_API_KEY: z.string().optional().default(""),
  OMNIDIMENSION_WEBHOOK_SECRET: z.string().min(8).default("development-webhook-secret"),
  OMNIDIMENSION_BASE_URL: z.string().url().default("https://backend.omnidim.io"),
  OMNIDIMENSION_AGENT_ID: z.string().optional().default(""),
  OMNIDIMENSION_PHONE_NUMBER_ID: z.string().optional().default(""),
  OMNIDIMENSION_TRANSFER_SUPPORT_NUMBER: z.string().default("+918750200543"),
  OMNIDIMENSION_TRANSFER_SALES_NUMBER: z.string().default("+918750200543"),
  OMNIDIMENSION_TRANSFER_BILLING_NUMBER: z.string().default("+918750200543"),
  OMNIDIMENSION_TRANSFER_COMPLAINT_NUMBER: z.string().default("+918750200543"),
  DEFAULT_COMPANY_NUMBER: z.string().default("+918750200543"),
  FRONTEND_ORIGIN: z.string().optional().default(""),
  ADDITIONAL_ALLOWED_ORIGINS: z.string().optional().default(""),
  APP_URL: z.string().url().default("http://localhost:3000"),
  API_URL: z.string().url().default("http://localhost:4000")
});

export const env = envSchema.parse(process.env);
