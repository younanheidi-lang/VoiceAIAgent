import type { Call, Customer, DashboardStats, Department, Ticket, User, VoiceAgentPrompt } from "@/lib/types";

const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export const API_URL = configuredApiUrl.replace(/\/+$/, "").endsWith("/api")
  ? configuredApiUrl.replace(/\/+$/, "")
  : `${configuredApiUrl.replace(/\/+$/, "")}/api`;

type ApiOptions = RequestInit & {
  skipAuth?: boolean;
};

export function getToken() {
  if (typeof window === "undefined") {
    return null;
  }

  return window.localStorage.getItem("customer_support_team_token");
}

export function setToken(token: string) {
  window.localStorage.setItem("customer_support_team_token", token);
}

export function clearToken() {
  window.localStorage.removeItem("customer_support_team_token");
}

export async function apiFetch<T>(path: string, options: ApiOptions = {}) {
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");

  const token = getToken();
  if (token && !options.skipAuth) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message ?? `API request failed with ${response.status}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export const api = {
  login: (email: string, password: string) =>
    apiFetch<{ token: string; user: User; forcePasswordChange: boolean }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
      skipAuth: true
    }),
  me: () => apiFetch<{ user: User }>("/auth/me"),
  dashboard: () => apiFetch<DashboardStats>("/dashboard/stats"),
  liveCalls: () => apiFetch<{ calls: Call[] }>("/dashboard/live-calls"),
  priorityTickets: () => apiFetch<{ tickets: Ticket[] }>("/dashboard/priority-tickets"),
  calls: () => apiFetch<{ calls: Call[] }>("/calls"),
  customers: (q = "") => apiFetch<{ customers: Customer[]; total: number }>(`/customers${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  customer: (id: string) => apiFetch<{ customer: Customer }>(`/customers/${id}`),
  tickets: (q = "") => apiFetch<{ tickets: Ticket[] }>(`/tickets${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  ticket: (id: string) => apiFetch<{ ticket: Ticket }>(`/tickets/${id}`),
  agents: () => apiFetch<{ agents: User[] }>("/agents"),
  departments: () => apiFetch<{ departments: Department[] }>("/departments"),
  ivr: () => apiFetch<{ menus: Array<Record<string, unknown>>; defaultPrompt: string }>("/ivr"),
  reportsCalls: () => apiFetch<Record<string, unknown>>("/reports/calls"),
  reportsTickets: () => apiFetch<Record<string, unknown>>("/reports/tickets"),
  dial: (number: string, note?: string) =>
    apiFetch<{ call: Call; provider?: { name?: string; callId?: string | null; status?: string | null }; message?: string }>("/dialpad/call", {
      method: "POST",
      body: JSON.stringify({ number, note })
    }),
  hangup: (callId: string) =>
    apiFetch<{ call: Call }>("/dialpad/hangup", {
      method: "POST",
      body: JSON.stringify({ callId })
    }),
  createTicket: (payload: Record<string, unknown>) =>
    apiFetch<{ ticket: Ticket }>("/tickets", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  updateAgentStatus: (agentId: string, status: string) =>
    apiFetch<{ agentStatus: unknown }>(`/agents/${agentId}/status`, {
      method: "POST",
      body: JSON.stringify({ status })
    }),
  voiceAgentPrompts: () => apiFetch<{ prompts: VoiceAgentPrompt[] }>("/voice-agent-prompts"),
  createVoiceAgentPrompt: (payload: Partial<VoiceAgentPrompt>) =>
    apiFetch<{ prompt: VoiceAgentPrompt }>("/voice-agent-prompts", {
      method: "POST",
      body: JSON.stringify(payload)
    }),
  updateVoiceAgentPrompt: (id: string, payload: Partial<VoiceAgentPrompt>) =>
    apiFetch<{ prompt: VoiceAgentPrompt }>(`/voice-agent-prompts/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload)
    }),
  deleteVoiceAgentPrompt: (id: string) =>
    apiFetch<void>(`/voice-agent-prompts/${id}`, {
      method: "DELETE"
    }),
  activateVoiceAgentPrompt: (id: string) =>
    apiFetch<{ prompt: VoiceAgentPrompt }>(`/voice-agent-prompts/${id}/activate`, {
      method: "POST",
      body: JSON.stringify({})
    }),
  deactivateVoiceAgentPrompt: (id: string) =>
    apiFetch<{ prompt: VoiceAgentPrompt }>(`/voice-agent-prompts/${id}/deactivate`, {
      method: "POST",
      body: JSON.stringify({})
    })
};
