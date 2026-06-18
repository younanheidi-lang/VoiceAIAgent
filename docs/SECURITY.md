# Security Notes

## Data Collection Boundaries

The platform must never request or store:

For your security, please do not share OTP, CVV, passwords, full card details, UPI PIN, seed phrases, private keys, or banking credentials.

Customer notes, transcripts, and AI summaries pass through redaction before storage.

## Authentication

- JWT access tokens are signed with `JWT_SECRET`.
- Login is rate-limited.
- Inactive or suspended users cannot authenticate.
- Production must replace the development admin password and use a strong random JWT secret.

## RBAC

Roles:

- `SUPER_ADMIN`
- `ADMIN`
- `SUPPORT_MANAGER`
- `SUPPORT_AGENT`
- `SALES_AGENT`
- `BILLING_AGENT`

Admin-only changes include departments, agents, and IVR configuration.

## Webhooks

OmniDimension webhooks require `OMNIDIMENSION_WEBHOOK_SECRET` through a header or bearer token. Rotate this secret if logs or provider settings are exposed.

## Production Checklist

- Enforce HTTPS at the load balancer or platform edge.
- Restrict CORS to the deployed frontend domain.
- Store call recordings in a private bucket with signed URLs.
- Encrypt database backups and restrict direct database access.
- Configure PostgreSQL and Redis with network isolation.
- Add centralized logging with secret redaction.
- Enable uptime checks for `/health`.
- Rotate `JWT_SECRET`, OmniDimension API keys, and webhook secrets regularly.
- Review npm audit findings before every deploy.

## Current npm Audit Note

At creation time, npm reports a moderate advisory for Next's nested PostCSS dependency. The direct project PostCSS dependency is overridden to a patched version, but Next bundles its own copy. Track Next release notes and upgrade when a patched release is available.
