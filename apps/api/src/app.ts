import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import morgan from "morgan";
import { corsOptions } from "./config/cors";
import { env } from "./config/env";
import { authenticate } from "./middleware/auth";
import { errorHandler, notFoundHandler } from "./middleware/error";
import { authRouter } from "./routes/auth";
import { dashboardRouter } from "./routes/dashboard";
import { customerRouter } from "./routes/customers";
import { ticketRouter } from "./routes/tickets";
import { callRouter } from "./routes/calls";
import { dialpadRouter } from "./routes/dialpad";
import { departmentRouter } from "./routes/departments";
import { agentRouter } from "./routes/agents";
import { ivrRouter } from "./routes/ivr";
import { reportsRouter } from "./routes/reports";
import { webhookRouter } from "./routes/webhooks";
import { twilioWebhookRouter } from "./routes/twilio-webhooks";
import { voiceAgentPromptRouter } from "./routes/voice-agent-prompts";

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" }
    })
  );
  app.use(cors(corsOptions));
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));

  app.get("/health", (_request, response) => {
    response.json({ status: "ok", service: "customer-support-team-api", timestamp: new Date().toISOString() });
  });

  app.use(
    "/api/auth/login",
    rateLimit({
      windowMs: 60 * 1000,
      limit: 8,
      standardHeaders: true,
      legacyHeaders: false
    })
  );

  app.use("/api/auth", authRouter);
  app.use("/api/webhooks/omnidimension", webhookRouter);
  app.use("/api/webhooks/twilio", twilioWebhookRouter);

  app.use("/api/dashboard", authenticate, dashboardRouter);
  app.use("/api/customers", authenticate, customerRouter);
  app.use("/api/tickets", authenticate, ticketRouter);
  app.use("/api/calls", authenticate, callRouter);
  app.use("/api/dialpad", authenticate, dialpadRouter);
  app.use("/api/departments", authenticate, departmentRouter);
  app.use("/api/agents", authenticate, agentRouter);
  app.use("/api/ivr", authenticate, ivrRouter);
  app.use("/api/voice-agent-prompts", authenticate, voiceAgentPromptRouter);
  app.use("/api/reports", authenticate, reportsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
