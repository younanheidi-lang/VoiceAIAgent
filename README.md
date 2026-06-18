# Customer Support Team

A production-oriented full-stack customer support call center for **Customer Support Team** using OmniDimension Voice AI, Express, Next.js, Prisma, PostgreSQL, Redis, Socket.IO, JWT auth, RBAC, and Tailwind.

This platform is scoped only to Customer Support Team. It does not impersonate any third-party brand and it explicitly avoids collecting OTP, CVV, full card numbers, passwords, UPI PINs, banking credentials, seed phrases, private keys, or login credentials.

## What Is Included

- Next.js admin and agent dashboard with pages for dashboard, live calls, dialpad, customers, tickets, call logs, agents, departments, IVR flow, OmniDimension settings, reports, and settings.
- Express API with JWT authentication, role-aware admin routes, Zod validation, security headers, rate-limited login, and Socket.IO realtime events.
- Prisma schema for users, departments, customers, calls, tickets, transfers, agent status, IVR menus/options, and audit logs.
- OmniDimension webhook endpoints for incoming calls, call status, transcript, post-call summary, and transfer status.
- Dialpad and call-control APIs for outbound calls, hold/resume/end, transfer, notes, and recent calls.
- Docker Compose for PostgreSQL, Redis, API, and web.
- Development seed data with default admin, departments, agents, sample customers, tickets, calls, and IVR options.

## Quick Start

1. Install dependencies:

```bash
npm install
```

2. Create environment file:

```bash
copy .env.example .env
```

3. Start PostgreSQL and Redis:

```bash
docker compose up -d postgres redis
```

4. Generate Prisma client, migrate, and seed:

```bash
npm run db:generate
npm run db:migrate -- --name init
npm run db:seed
```

5. Run the app:

```bash
npm run dev
```

Web: http://localhost:3000  
API: http://localhost:4000  
Health: http://localhost:4000/health

Default development admin:

- Email: `admin@customersupportteam.com`
- Password: `ChangeMe@123`

Force a password change before production use.

## Workspace

```text
apps/api     Express + Prisma + Socket.IO backend
apps/web     Next.js + TypeScript + Tailwind frontend
docs         API, OmniDimension, deployment, AI prompt, IVR, security docs
```

## Core Commands

```bash
npm run dev
npm run build
npm run typecheck
npm run db:generate
npm run db:migrate -- --name init
npm run db:seed
```

PowerShell users may need `npm.cmd` if script execution is disabled.

## Important Docs

- [API Documentation](docs/API.md)
- [OmniDimension Webhooks](docs/OMNIDIMENSION.md)
- [Natasha AI Prompt](docs/AI_PROMPT.md)
- [Sample IVR Flow](docs/IVR_FLOW.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Security Notes](docs/SECURITY.md)

## Environment Variables

See [.env.example](.env.example). Production must use strong secrets for `JWT_SECRET` and `OMNIDIMENSION_WEBHOOK_SECRET`, HTTPS termination, restricted CORS origins, and secure storage for call recordings.
