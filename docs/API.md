# API Documentation

Base URL: `http://localhost:4000/api`

Authenticated routes require:

```http
Authorization: Bearer <jwt>
```

## Auth

| Method | Path | Description |
| --- | --- | --- |
| POST | `/auth/login` | Login with email and password. Rate limited. |
| POST | `/auth/logout` | Client logout acknowledgement. |
| GET | `/auth/me` | Current authenticated user. |

## Dashboard

| Method | Path | Description |
| --- | --- | --- |
| GET | `/dashboard/stats` | Calls today, active calls, open/resolved complaints, callbacks, agents, average duration, department volume. |
| GET | `/dashboard/live-calls` | Realtime call queue for ringing, active, hold, and transfer states. |

## Customers

| Method | Path | Description |
| --- | --- | --- |
| GET | `/customers?q=` | Search customer CRM records. |
| POST | `/customers` | Create or upsert by phone. |
| GET | `/customers/:id` | Customer profile with calls and tickets. |
| PUT | `/customers/:id` | Update profile. |
| GET | `/customers/search?phone=` | Lookup by phone. |

## Tickets

| Method | Path | Description |
| --- | --- | --- |
| GET | `/tickets` | List and filter tickets. |
| POST | `/tickets` | Create manual or AI-origin ticket. |
| GET | `/tickets/:id` | Ticket detail. |
| PUT | `/tickets/:id` | Update ticket fields. |
| POST | `/tickets/:id/notes` | Append internal note after sensitive-data redaction. |
| POST | `/tickets/:id/escalate` | Mark urgent and escalated. |
| POST | `/tickets/:id/close` | Close ticket. |
| POST | `/tickets/:id/reopen` | Reopen ticket. |

## Calls

| Method | Path | Description |
| --- | --- | --- |
| GET | `/calls` | List call logs with filters. |
| GET | `/calls/:id` | Call detail with transfers and ticket link. |
| POST | `/calls/outbound` | Start outbound OmniDimension call. |
| POST | `/calls/:id/transfer` | Transfer to department, agent, or phone number. |
| POST | `/calls/:id/end` | End call and compute duration. |
| POST | `/calls/:id/hold` | Hold call. |
| POST | `/calls/:id/resume` | Resume call. |
| POST | `/calls/:id/notes` | Append call note after redaction. |

## Dialpad

| Method | Path | Description |
| --- | --- | --- |
| POST | `/dialpad/call` | Start outbound call from web dialpad. |
| POST | `/dialpad/hangup` | Hang up dialpad call. |
| POST | `/dialpad/transfer` | Transfer active dialpad call. |
| GET | `/dialpad/recent` | Recent outbound calls for current agent. |

## Departments

| Method | Path | Description |
| --- | --- | --- |
| GET | `/departments` | List departments. |
| POST | `/departments` | Create department. Admin only. |
| GET | `/departments/:id` | Department detail. |
| PUT | `/departments/:id` | Update transfer/fallback/working-hours settings. Admin only. |
| DELETE | `/departments/:id` | Soft-disable department. Admin only. |

## Agents

| Method | Path | Description |
| --- | --- | --- |
| GET | `/agents` | List agents and availability. |
| POST | `/agents` | Create agent. Admin only. |
| GET | `/agents/:id` | Agent detail with calls and tickets. |
| PUT | `/agents/:id` | Update agent. Admin only. |
| POST | `/agents/:id/status` | Set availability state. |

## IVR

| Method | Path | Description |
| --- | --- | --- |
| GET | `/ivr` | List IVR menus and options. |
| POST | `/ivr` | Create IVR menu. Admin only. |
| PUT | `/ivr/:id` | Update IVR menu. Admin only. |
| POST | `/ivr/:id/options` | Add IVR option. Admin only. |
| PUT | `/ivr/options/:id` | Update IVR option. Admin only. |
| DELETE | `/ivr/options/:id` | Delete IVR option. Admin only. |

## Reports

| Method | Path | Description |
| --- | --- | --- |
| GET | `/reports/calls` | Total, inbound, outbound, missed, average handling time, status and department distribution. |
| GET | `/reports/tickets` | Open, resolved, escalated, status, priority, and category distribution. |
| GET | `/reports/agents` | Agent load and availability. |
| GET | `/reports/departments` | Department call, ticket, and user counts. |

## WebSocket Events

Server emits:

`incoming_call`, `call_answered`, `call_ended`, `call_transferred`, `call_on_hold`, `transcript_updated`, `ticket_created`, `ticket_updated`, `agent_status_changed`, `dashboard_stats_updated`.

Client emits:

`agent_accept_call`, `agent_reject_call`, `agent_transfer_call`, `agent_end_call`, `agent_create_ticket`, `agent_update_status`.
