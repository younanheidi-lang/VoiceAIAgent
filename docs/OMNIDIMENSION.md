# OmniDimension Integration

All OmniDimension webhooks are under:

```text
POST /api/webhooks/omnidimension/*
```

Local webhook URLs:

```text
http://localhost:4000/api/webhooks/omnidimension/incoming-call
http://localhost:4000/api/webhooks/omnidimension/call-status
http://localhost:4000/api/webhooks/omnidimension/transcript
http://localhost:4000/api/webhooks/omnidimension/post-call
http://localhost:4000/api/webhooks/omnidimension/transfer-status
```

Public webhook testing:

```bash
ngrok http 4000
```

Then use:

```text
https://YOUR-NGROK-URL/api/webhooks/omnidimension/incoming-call
https://YOUR-NGROK-URL/api/webhooks/omnidimension/call-status
https://YOUR-NGROK-URL/api/webhooks/omnidimension/transcript
https://YOUR-NGROK-URL/api/webhooks/omnidimension/post-call
https://YOUR-NGROK-URL/api/webhooks/omnidimension/transfer-status
```

Required header:

```http
x-omnidimension-webhook-secret: development-webhook-secret
```

Webhook handlers acknowledge malformed or incomplete provider payloads with `200 OK` and `ok: true` after validating the webhook secret. Valid payloads are stored in PostgreSQL when the database is available.

## Backend Environment Variables

```env
OMNIDIMENSION_API_KEY=
OMNIDIMENSION_WEBHOOK_SECRET=development-webhook-secret
OMNIDIMENSION_BASE_URL=https://backend.omnidim.io
OMNIDIMENSION_AGENT_ID=
OMNIDIMENSION_PHONE_NUMBER_ID=
OMNIDIMENSION_TRANSFER_SUPPORT_NUMBER=+918750200543
OMNIDIMENSION_TRANSFER_SALES_NUMBER=+918750200543
OMNIDIMENSION_TRANSFER_BILLING_NUMBER=+918750200543
OMNIDIMENSION_TRANSFER_COMPLAINT_NUMBER=+918750200543
DEFAULT_COMPANY_NUMBER=+918750200543
API_URL=http://localhost:4000
APP_URL=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:4000
```

`OMNIDIMENSION_API_KEY` is read only by the backend service in `apps/api/src/services/omnidimension.service.ts`. Do not add this key to any `NEXT_PUBLIC_*` variable.

## Outbound And Transfer Adapter

OmniDimension's current official API reference lists:

```text
Base URL: https://backend.omnidim.io/api/v1
Auth: Authorization: Bearer <YOUR_API_KEY>
Outbound dispatch: POST /calls/dispatch
```

The local adapter accepts `OMNIDIMENSION_BASE_URL` from `.env` and sends outbound calls to:

```text
POST /api/v1/calls/dispatch
```

The request body uses OmniDimension's documented outbound fields:

```json
{
  "agent_id": 186266,
  "to_number": "+15551234567",
  "from_number_id": 23,
  "call_context": {
    "customerName": "Jane Doe"
  }
}
```

Use `OMNIDIMENSION_BASE_URL=https://backend.omnidim.io` with the adapter path `/api/v1/calls/dispatch` so the final outbound dispatch URL is `https://backend.omnidim.io/api/v1/calls/dispatch`.

These endpoints still need provider confirmation before they can be treated as production-ready:

```text
POST /v1/calls/transfer
POST /v1/calls/{omniCallId}/end
GET  /v1/calls/{omniCallId}
POST /v1/calls/{omniCallId}/hold
POST /v1/calls/{omniCallId}/resume
```

## Incoming Call

`POST /api/webhooks/omnidimension/incoming-call`

```json
{
  "omniCallId": "omni_123",
  "fromNumber": "+919999111222",
  "toNumber": "+918750200543",
  "customerName": "Priya Kapoor",
  "department": "Complaint",
  "reason": "Website issue"
}
```

Creates or updates the customer, creates a ringing inbound call, broadcasts `incoming_call`, and returns Natasha's welcome message and IVR prompt.

## Call Status

`POST /api/webhooks/omnidimension/call-status`

```json
{
  "omniCallId": "omni_123",
  "status": "ACTIVE",
  "startedAt": "2026-06-15T10:30:00.000Z"
}
```

Allowed status values: `RINGING`, `DIALING`, `ACTIVE`, `ON_HOLD`, `TRANSFERRING`, `COMPLETED`, `MISSED`, `FAILED`, `CALLBACK_REQUESTED`.

## Transcript

`POST /api/webhooks/omnidimension/transcript`

```json
{
  "omniCallId": "omni_123",
  "transcript": "Customer says the website form is not working.",
  "isFinal": false
}
```

Transcript text is redacted before storage. The API emits `transcript_updated`.

## Post-Call Summary

`POST /api/webhooks/omnidimension/post-call`

```json
{
  "omniCallId": "omni_123",
  "recordingUrl": "https://secure-recordings.example/call.mp3",
  "aiSummary": "Customer complaint about website form failure.",
  "structuredData": {
    "customerName": "Priya Kapoor",
    "phone": "+919999111222",
    "email": "priya@example.com",
    "businessName": "Kapoor Interiors",
    "businessType": "Interior Design",
    "city": "Delhi",
    "department": "Complaint",
    "reasonForCall": "Complaint",
    "complaintCategory": "Website issue",
    "complaintDetails": "Contact form is not sending leads.",
    "requiredService": "Website development",
    "urgency": "High",
    "preferredCallbackTime": "Today after 4 PM",
    "transferStatus": "Not requested",
    "callSummary": "Customer complaint about website form failure.",
    "leadQuality": "Warm"
  }
}
```

Updates the call, stores recording and AI summary, creates a ticket when complaint data is present, then emits `ticket_created`, `call_ended`, and `dashboard_stats_updated`.

## Transfer Status

`POST /api/webhooks/omnidimension/transfer-status`

```json
{
  "omniCallId": "omni_123",
  "status": "CONNECTED",
  "transferNumber": "+918750200543",
  "reason": "Customer requested support team"
}
```

Allowed status values: `REQUESTED`, `CONNECTED`, `FAILED`, `CANCELLED`.

## Transfer Logic

1. Route by IVR option or AI classification.
2. Use department `transferNumber`.
3. If unavailable, use department `fallbackNumber`.
4. If fallback unavailable, use `DEFAULT_COMPANY_NUMBER`.
5. If transfer fails, create or update a callback ticket.

Default company contact: `+91 87502 00543`.
