# Vercel Frontend Deployment Guide

This guide prepares the Customer Support Team AI Voice Platform frontend for Vercel. The backend API, Socket.IO server, Twilio webhooks, staged Debby AI Voice Agent call flow, PostgreSQL, and Redis must be deployed separately on a long-running Node host.

## Vercel Project Settings

Import the GitHub repository into Vercel and use these settings:

```text
Root Directory: .
Framework Preset: Next.js
Install Command: npm install
Build Command: npm run build --workspace apps/web
Output Directory: apps/web/.next
Node.js Version: 22.x LTS
Production Branch: main
```

If the repository uses a production branch other than `main`, select that branch instead.

The root `vercel.json` mirrors these settings:

```json
{
  "framework": "nextjs",
  "installCommand": "npm install",
  "buildCommand": "npm run build --workspace apps/web",
  "outputDirectory": "apps/web/.next"
}
```

## Required Vercel Environment Variables

Add only frontend-safe public variables to the Vercel frontend project:

```text
NEXT_PUBLIC_API_URL=https://YOUR_BACKEND_PUBLIC_URL
NEXT_PUBLIC_SOCKET_URL=https://YOUR_BACKEND_PUBLIC_URL
```

Do not add backend secrets to Vercel frontend environment variables. Do not add `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, Twilio credentials, OmniDimension keys, webhook secrets, or provider tokens to the frontend project.

## Why The Backend Must Be Separate

`apps/api` is a long-running Express and Socket.IO backend. It owns authenticated APIs, realtime call events, Prisma database access, Redis-backed behavior, Twilio webhook routes, and the staged Twilio Gather/Say voice conversation flow.

Deploy the backend separately on a long-running Node host such as Render, Railway, Fly.io, or a VPS. Do not force it into Vercel serverless unless the backend is intentionally redesigned for that runtime.

## Required Backend Environment Variables

Configure these on the backend host, not in the Vercel frontend project:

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
OMNIDIMENSION_BASE_URL=
OMNIDIMENSION_AGENT_ID=
OMNIDIMENSION_WEBHOOK_SECRET=
```

Keep any remaining legacy OmniDimension transfer or phone-number settings on the backend if the deployed environment still uses those legacy routes.

## Database And Redis

Local Docker Postgres and Redis are only for local development.

Production requires an external PostgreSQL provider such as Neon, Supabase, Render PostgreSQL, Railway PostgreSQL, or another managed PostgreSQL service.

Production also requires an external Redis provider such as Upstash, Render Redis, Railway Redis, or another managed Redis service if Redis-backed behavior is enabled or required by the deployment topology.

Run production migrations against the production database before serving traffic. Seed only production-safe records, such as departments, the first admin, and approved voice prompts.

## CORS Setup

The backend allows browser requests from:

```text
http://localhost:3000
APP_URL
FRONTEND_ORIGIN
ADDITIONAL_ALLOWED_ORIGINS
```

Set `FRONTEND_ORIGIN` to the deployed Vercel frontend URL. Set `ADDITIONAL_ALLOWED_ORIGINS` to a comma-separated list for production custom domains when needed.

Do not use `*` for credentialed browser requests.

## Twilio Production Webhook

Twilio must call the public backend API URL, not the Vercel frontend URL.

```text
Voice Webhook URL: {PUBLIC_BACKEND_URL}/api/webhooks/twilio/voice
Method: POST
```

Set backend `PUBLIC_WEBHOOK_BASE_URL` to the same `{PUBLIC_BACKEND_URL}` value.

Do not claim production calling is live until the deployed backend URL, Twilio signature validation, inbound calls, outbound calls, and staged Gather/Say conversation webhooks are tested end to end.

## GitHub And Vercel Deployment Flow

1. Review changed files and commit only safe files.
2. Confirm `.env` is not committed.
3. Push the branch to GitHub.
4. Import the GitHub repository in Vercel.
5. Use the Vercel project settings from this guide.
6. Add `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SOCKET_URL`.
7. Deploy the frontend.
8. Check Vercel build logs.
9. Open the Vercel frontend URL and verify the app loads.

## Vercel CLI

Check whether the Vercel CLI is installed:

```bash
vercel --version
```

If it is not installed:

```bash
npm i -g vercel
```

Do not run an interactive Vercel deployment from the CLI unless the operator is logged in and intentionally starts that deployment.

## Common Errors And Fixes

`NEXT_PUBLIC_API_URL` still points to localhost:
Set it in Vercel to the deployed backend URL and redeploy the frontend.

CORS blocks requests from the Vercel domain:
Set backend `FRONTEND_ORIGIN` to the exact Vercel frontend URL. Add custom domains to `ADDITIONAL_ALLOWED_ORIGINS`.

Socket.IO does not connect:
Set `NEXT_PUBLIC_SOCKET_URL` to the deployed backend URL and confirm the backend host supports WebSocket upgrades.

Twilio inbound calls do not reach the app:
Set the Twilio Voice webhook to `{PUBLIC_BACKEND_URL}/api/webhooks/twilio/voice` with method `POST`. Confirm `PUBLIC_WEBHOOK_BASE_URL` matches the backend URL.

Twilio signature validation fails:
Confirm the backend uses the same public URL that Twilio calls and that the Twilio auth token is configured only on the backend host.

Prisma cannot connect in production:
Use an external PostgreSQL `DATABASE_URL`, run migrations, and confirm the backend host can reach the database.

Redis connection fails:
Use an external Redis URL if Redis is required by the deployment topology, and confirm the provider allows connections from the backend host.

Backend secrets appear in Vercel frontend settings:
Remove them from the frontend project immediately and rotate any exposed secrets.

## Production Verification Checklist

- Vercel frontend URL opens.
- Login page loads.
- Frontend calls the backend public API, not localhost.
- Dashboard loads after login.
- Dialpad page loads.
- Live Calls page loads.
- AI Voice Agent page loads.
- Browser console has no localhost API errors.
- CORS allows the Vercel frontend domain.
- Socket connection works from Vercel to the deployed backend.
- Twilio outbound call returns the expected provider result after Twilio env vars are set.
- Twilio inbound call hits the backend webhook.
- Live Calls and Call Logs update.

