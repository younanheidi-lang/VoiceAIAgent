# Sample IVR Flow

Welcome:

```text
Thank you for calling Customer Support Team. My name is Natasha, your AI Support Assistant. I can help you with service inquiries, project support, billing queries, complaints, or connect you with the right department. How may I assist you today?
```

Menu:

```text
Thank you for calling Customer Support Team. For Sales, press 1. For Customer Support, press 2. For Billing, press 3. For Complaints, press 4. To speak with an agent, press 0.
```

Routing:

| Input | Voice Keyword | Route |
| --- | --- | --- |
| 1 | Sales | Sales Department |
| 2 | Support | Customer Support Department |
| 3 | Billing | Billing Department |
| 4 | Complaints | Complaint Department |
| 0 | Representative | General Agent Queue |

No input:

1. Repeat the menu once.
2. If still no input, route to the general support queue or create a callback request.

Complaint trigger words:

`complaint`, `issue`, `problem`, `support`, `not working`, `delay`, `service issue`, `payment issue`, `project issue`.

Complaint script:

```text
I'm sorry to hear that. I'll help you register your complaint and forward it to the right team. May I know your full name, please?
```

Ask one question at a time until the required complaint fields are collected.
