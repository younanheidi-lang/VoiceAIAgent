# Deployment Guide

This repository is an npm workspace monorepo:

- `apps/web`: Next.js frontend for Vercel.
- `apps/api`: long-running Express, Socket.IO, Prisma, Redis, and Twilio webhook backend.

Do not deploy the API backend as Vercel serverless functions unless it is intentionally redesigned for that runtime. The staged Twilio AI voice conversation flow depends on public backend webhooks and long-running API behavior.

## Frontend: Vercel

Use the repository root as the Vercel project root. The root `vercel.json` installs the workspace dependencies and builds only the web app.

For exact Vercel dashboard settings, GitHub deployment flow, CLI notes, common errors, and the production verification checklist, see `docs/DEPLOYMENT_VERCEL.md`.

```text
Root Directory: .
Install Command: npm install
Build Command: npm run build --workspace apps/web
Output Directory: apps/web/.next
Framework Preset: Next.js
```

Required Vercel environment variables:

```text
NEXT_PUBLIC_API_URL=https://YOUR_BACKEND_PUBLIC_URL
NEXT_PUBLIC_SOCKET_URL=https://YOUR_BACKEND_PUBLIC_URL
```

Only `NEXT_PUBLIC_*` values belong in the frontend environment. Do not add database URLs, JWT secrets, Twilio tokens, provider API keys, or webhook secrets to Vercel frontend variables.

Local frontend development still falls back to:

```text
NEXT_PUBLIC_API_URL=http://localhost:4000
NEXT_PUBLIC_SOCKET_URL=http://localhost:4000
```

## Backend: Render, Railway, Fly, Or A Node Host

Deploy `apps/api` as a Node service, not as the Vercel frontend. The backend must be publicly reachable over HTTPS for Twilio webhooks.

Production backend environment variables:

```text
DATABASE_URL=
REDIS_URL=
JWT_SECRET=
TELEPHONY_PROVIDER=twilio
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_PHONE_NUMBER=
PUBLIC_WEBHOOK_BASE_URL=https://YOUR_BACKEND_PUBLIC_URL
FRONTEND_ORIGIN=https://YOUR_VERCEL_FRONTEND_URL
ADDITIONAL_ALLOWED_ORIGINS=https://YOUR_CUSTOM_DOMAIN
TELEPHONY_RECORD_CALLS=false
TELEPHONY_TRANSCRIBE_CALLS=false
OMNIDIMENSION_API_KEY=
OMNIDIMENSION_WEBHOOK_SECRET=
OMNIDIMENSION_BASE_URL=
OMNIDIMENSION_AGENT_ID=
OMNIDIMENSION_PHONE_NUMBER_ID=
OMNIDIMENSION_TRANSFER_SUPPORT_NUMBER=
OMNIDIMENSION_TRANSFER_SALES_NUMBER=
OMNIDIMENSION_TRANSFER_BILLING_NUMBER=
OMNIDIMENSION_TRANSFER_COMPLAINT_NUMBER=
DEFAULT_COMPANY_NUMBER=
APP_URL=https://YOUR_VERCEL_FRONTEND_URL
API_URL=https://YOUR_BACKEND_PUBLIC_URL
```

`FRONTEND_ORIGIN` should be the deployed Vercel frontend URL. `ADDITIONAL_ALLOWED_ORIGINS` accepts a comma-separated list for custom production domains. Do not use `*` for credentialed browser requests.

Use an external PostgreSQL provider for `DATABASE_URL`, such as Neon, Supabase, Render PostgreSQL, Railway PostgreSQL, or a managed PostgreSQL service. Local Docker Postgres is only for local development.

Use an external Redis provider for `REDIS_URL` if Redis-backed behavior is enabled or required by the deployment topology, such as Upstash, Render Redis, Railway Redis, or a managed Redis service. Local Docker Redis is only for local development.

Typical backend commands:

```bash
npm install
npm run db:generate
npm run build --workspace apps/api
npm --workspace apps/api run start
```

Run database migrations against the production database before serving traffic. Seed only production-safe records such as departments, the first admin, and initial voice prompts.

The deployed backend must support the Express API, Socket.IO/WebSocket traffic, Twilio webhook routes, the staged Twilio AI voice conversation flow, PostgreSQL connectivity, and Redis connectivity if Redis is required.

## Twilio Webhooks

Twilio must call the public backend API URL, not the Vercel frontend URL.

```text
Voice Webhook URL: {PUBLIC_BACKEND_URL}/api/webhooks/twilio/voice
Method: POST
```

Set backend `PUBLIC_WEBHOOK_BASE_URL` to the same `{PUBLIC_BACKEND_URL}` value. Do not claim production calling is live until this deployed backend URL, Twilio signature validation, inbound calls, outbound calls, and staged Gather/Say conversation webhooks are tested end to end.

## Pre-Release Checks

Run from the repository root:

```bash
npm install
npm run typecheck
npm run build
npx prisma validate --schema apps/api/prisma/schema.prisma
npm run build --workspace apps/web
```

Smoke checks:

- `GET {PUBLIC_BACKEND_URL}/health`
- Login from the Vercel frontend.
- Dashboard and Live Calls load from the backend API.
- Socket.IO connects to `NEXT_PUBLIC_SOCKET_URL`.
- Twilio `/api/webhooks/twilio/voice` returns valid TwiML.
- A staged AI voice conversation saves a redacted transcript.
- Call status updates appear in Live Calls and Call Logs.

## Docker Compose

For local production-like execution:

```bash
cp .env.example .env
docker compose up --build
```

Then run local database commands:

```bash
npm run db:generate
npm run db:migrate -- --name init
npm run db:seed
```
