"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { io } from "socket.io-client";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock3,
  Edit3,
  Phone,
  PhoneCall,
  PhoneForwarded,
  Plus,
  Power,
  Search,
  TicketCheck,
  Trash2,
  UserCheck
} from "lucide-react";
import { api, apiFetch, getToken } from "@/lib/api";
import type { Call, Customer, DashboardStats, Department, Ticket, User, VoiceAgentPrompt } from "@/lib/types";
import { cn, formatDate, formatDuration, humanize } from "@/lib/utils";
import { Button, Card, EmptyState, Input, Select, Textarea } from "@/components/ui";
import { MetricCard } from "@/components/metric-card";
import { StatusBadge } from "@/components/status-badge";

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? "http://localhost:4000";

function SectionHeader({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

function useRealtimeInvalidation(keys: string[]) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const socket = io(SOCKET_URL, {
      auth: { token: getToken() ?? undefined },
      transports: ["websocket", "polling"]
    });

    const invalidate = () => {
      keys.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
    };

    ["incoming_call", "call_answered", "call_ended", "call_transferred", "transcript_updated", "ticket_created", "ticket_updated", "agent_status_changed", "dashboard_stats_updated"].forEach(
      (event) => socket.on(event, invalidate)
    );

    return () => {
      socket.close();
    };
  }, [keys, queryClient]);
}

function DataError({ message = "Unable to load live data from the API." }: { message?: string }) {
  return <p className="mb-4 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{message}</p>;
}

function LoadingState({ label = "Loading live data..." }: { label?: string }) {
  return <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">{label}</p>;
}

function metricValue(value: number | undefined, isLoading: boolean) {
  if (typeof value === "number") {
    return value;
  }

  return isLoading ? "..." : 0;
}

function durationMetricValue(stats: DashboardStats | undefined, isLoading: boolean) {
  if (stats) {
    return formatDuration(stats.averageCallDuration);
  }

  return isLoading ? "..." : "0:00";
}

function reportMetricValue(data: Record<string, unknown> | undefined, key: string, isLoading: boolean) {
  const value = data?.[key];
  if (typeof value === "number") {
    return value;
  }

  return isLoading ? "..." : 0;
}

export function DashboardPage() {
  useRealtimeInvalidation(["dashboard", "live-calls", "priority-tickets"]);
  const statsQuery = useQuery({ queryKey: ["dashboard"], queryFn: api.dashboard });
  const callsQuery = useQuery({ queryKey: ["live-calls"], queryFn: api.liveCalls });
  const priorityTicketsQuery = useQuery({ queryKey: ["priority-tickets"], queryFn: api.priorityTickets });
  const stats = statsQuery.data;
  const liveCalls = callsQuery.data?.calls ?? [];
  const priorityTickets = priorityTicketsQuery.data?.tickets ?? [];
  const maxDepartmentCalls = Math.max(1, ...(stats?.departmentWiseCalls.map((department) => department.calls) ?? []));

  return (
    <div className="space-y-5">
      {statsQuery.isError ? <DataError message="Unable to load dashboard metrics from the API." /> : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <MetricCard label="Total Calls Today" value={metricValue(stats?.totalCallsToday, statsQuery.isLoading)} icon={PhoneCall} helper="Inbound and outbound" />
        <MetricCard label="Active Calls" value={metricValue(stats?.activeCalls, statsQuery.isLoading)} icon={Activity} helper="Ringing, dialing, live, or on hold" />
        <MetricCard label="Open Complaints" value={metricValue(stats?.openComplaints, statsQuery.isLoading)} icon={TicketCheck} helper="Needs team attention" />
        <MetricCard label="Available Agents" value={metricValue(stats?.availableAgents, statsQuery.isLoading)} icon={UserCheck} helper="Ready to receive calls" />
        <MetricCard label="Avg Call Duration" value={durationMetricValue(stats, statsQuery.isLoading)} icon={Clock3} helper="Completed calls today" />
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <SectionHeader title="Live Call Queue" description="Realtime inbound, outbound, transfer, and hold state." />
          {callsQuery.isError ? <DataError message="Unable to load the live call queue from the API." /> : null}
          <CallTable calls={liveCalls.slice(0, 6)} compact />
        </Card>
        <Card>
          <SectionHeader title="Department Volume" description="Today by routed department." />
          {statsQuery.isLoading ? <LoadingState /> : null}
          {stats?.departmentWiseCalls.length ? (
            <div className="space-y-4">
              {stats.departmentWiseCalls.map((department) => (
                <div key={department.departmentId ?? department.departmentName}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium">{department.departmentName}</span>
                    <span className="text-muted-foreground">{department.calls} calls</span>
                  </div>
                  <div className="h-2 rounded-full bg-muted">
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${(department.calls / maxDepartmentCalls) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          ) : !statsQuery.isLoading ? (
            <EmptyState title="No department call volume" description="Calls routed to departments today will appear here." />
          ) : null}
        </Card>
      </div>
      <Card>
        <SectionHeader title="Priority Tickets" description="Newest complaints and follow-ups." action={<Link className="text-sm font-semibold text-primary" href="/tickets">View all</Link>} />
        {priorityTicketsQuery.isError ? <DataError message="Unable to load priority tickets from the API." /> : null}
        <TicketTable tickets={priorityTickets.slice(0, 6)} compact />
      </Card>
    </div>
  );
}

export function LiveCallsPage() {
  useRealtimeInvalidation(["live-calls", "dashboard"]);
  const queryClient = useQueryClient();
  const callsQuery = useQuery({ queryKey: ["live-calls"], queryFn: api.liveCalls });
  const calls = callsQuery.data?.calls ?? [];
  const control = useMutation({
    mutationFn: ({ callId, action }: { callId: string; action: "hold" | "resume" | "end" }) => apiFetch(`/calls/${callId}/${action}`, { method: "POST", body: JSON.stringify({}) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["live-calls"] })
  });

  return (
    <Card>
      <SectionHeader title="Live Call Monitoring" description="Supervisor view for active calls, transcripts, transfers, and call control." />
      {callsQuery.isError ? <DataError /> : null}
      <CallTable
        calls={calls}
        actions={(call) => (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => control.mutate({ callId: call.id, action: "hold" })}>Hold</Button>
            <Button variant="secondary" onClick={() => control.mutate({ callId: call.id, action: "resume" })}>Resume</Button>
            <Button variant="danger" onClick={() => control.mutate({ callId: call.id, action: "end" })}>End</Button>
          </div>
        )}
      />
    </Card>
  );
}

export function DialpadPage() {
  const [number, setNumber] = useState("");
  const [note, setNote] = useState("");
  const callsQuery = useQuery({ queryKey: ["calls"], queryFn: api.calls });
  const dial = useMutation({ mutationFn: () => api.dial(number, note) });
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
  const recent = (callsQuery.data?.calls ?? []).filter((call) => call.direction === "OUTBOUND");

  return (
    <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
      <Card>
        <SectionHeader title="Web Dialpad" description="Place real outbound calls through the configured telephony provider." />
        <Input value={number} onChange={(event) => setNumber(event.target.value)} placeholder="+91 phone number" />
        <div className="mt-4 grid grid-cols-3 gap-2">
          {keys.map((key) => (
            <button key={key} className="rounded-md border border-border bg-white py-4 text-xl font-semibold hover:bg-muted" onClick={() => setNumber((value) => value + key)}>
              {key}
            </button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={() => setNumber((value) => value.slice(0, -1))}>Backspace</Button>
          <Button variant="secondary" onClick={() => setNumber("")}>Clear</Button>
        </div>
        <Textarea className="mt-4" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add notes during call" />
        <Button className="mt-4 w-full" disabled={number.length < 7 || dial.isPending} onClick={() => dial.mutate()}>
          <Phone className="mr-2" size={18} />
          {dial.isPending ? "Calling..." : "Call"}
        </Button>
        {dial.data?.call ? (
          <div className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            {dial.data.message ?? "Call started."} Status: {humanize(dial.data.call.status)}
            {dial.data.provider?.callId ? <p className="mt-2 font-medium">Provider call ID: {dial.data.provider.callId}</p> : null}
          </div>
        ) : null}
        {dial.error ? <p className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-700">{dial.error.message}</p> : null}
      </Card>
      <Card>
        <SectionHeader title="Recent Outbound Calls" description="Calls placed from agent dashboards and customer profiles." />
        {callsQuery.isError ? <DataError message="Unable to load recent outbound calls from the API." /> : null}
        <CallTable calls={recent} compact />
      </Card>
    </div>
  );
}

export function CustomersPage() {
  const [query, setQuery] = useState("");
  const customersQuery = useQuery({ queryKey: ["customers", query], queryFn: () => api.customers(query) });
  const customers = customersQuery.data?.customers ?? [];

  return (
    <Card>
      <SectionHeader
        title="Customer Management"
        description="CRM-style records with call history, tickets, notes, and follow-up context."
        action={
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 text-muted-foreground" size={18} />
            <Input className="pl-9" placeholder="Search name or phone" value={query} onChange={(event) => setQuery(event.target.value)} />
          </div>
        }
      />
      {customersQuery.isError ? <DataError /> : null}
      <CustomerTable customers={customers} />
    </Card>
  );
}

export function CustomerDetailPage({ id }: { id: string }) {
  const customerQuery = useQuery({ queryKey: ["customer", id], queryFn: () => api.customer(id), retry: false });
  const customer = customerQuery.data?.customer;

  if (customerQuery.isLoading) {
    return (
      <Card>
        <LoadingState label="Loading customer profile..." />
      </Card>
    );
  }

  if (customerQuery.isError || !customer) {
    return (
      <Card>
        <EmptyState title="Customer not found" description="This customer profile is not available from the backend." />
      </Card>
    );
  }

  const tickets = customer.tickets ?? [];
  const calls = customer.calls ?? [];

  return (
    <div className="space-y-4">
      <Card>
        <SectionHeader title={customer.name} description={customer.businessName ?? "Customer profile"} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Info label="Phone" value={customer.phone} />
          <Info label="Email" value={customer.email} />
          <Info label="City" value={customer.city} />
          <Info label="Service" value={customer.serviceType} />
        </div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionHeader title="Complaint History" />
          <TicketTable tickets={tickets} compact />
        </Card>
        <Card>
          <SectionHeader title="Call History" />
          <CallTable calls={calls} compact />
        </Card>
      </div>
    </div>
  );
}

export function TicketsPage() {
  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const queryClient = useQueryClient();
  const ticketsQuery = useQuery({ queryKey: ["tickets", query], queryFn: () => api.tickets(query) });
  const createTicket = useMutation({
    mutationFn: (payload: Record<string, unknown>) => api.createTicket(payload),
    onSuccess: () => {
      setShowForm(false);
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
    }
  });
  const tickets = ticketsQuery.data?.tickets ?? [];

  return (
    <div className="space-y-4">
      <Card>
        <SectionHeader
          title="Complaints / Tickets"
          description="Create, assign, escalate, close, reopen, and link tickets to call logs."
          action={<Button onClick={() => setShowForm((value) => !value)}>{showForm ? "Close form" : "Create ticket"}</Button>}
        />
        <div className="relative mb-4 max-w-sm">
          <Search className="absolute left-3 top-2.5 text-muted-foreground" size={18} />
          <Input className="pl-9" placeholder="Search tickets" value={query} onChange={(event) => setQuery(event.target.value)} />
        </div>
        {showForm ? <TicketForm onSubmit={(payload) => createTicket.mutate(payload)} isSaving={createTicket.isPending} error={createTicket.error?.message} /> : null}
        {ticketsQuery.isError ? <DataError /> : null}
        <TicketTable tickets={tickets} />
      </Card>
    </div>
  );
}

export function TicketDetailPage({ id }: { id: string }) {
  const ticketQuery = useQuery({ queryKey: ["ticket", id], queryFn: () => api.ticket(id), retry: false });
  const ticket = ticketQuery.data?.ticket;

  if (ticketQuery.isLoading) {
    return (
      <Card>
        <LoadingState label="Loading ticket..." />
      </Card>
    );
  }

  if (ticketQuery.isError || !ticket) {
    return (
      <Card>
        <EmptyState title="Ticket not found" description="This complaint ticket is not available from the backend." />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <SectionHeader title={`${ticket.ticketNumber} - ${ticket.subject}`} description={ticket.customer?.name ?? "Complaint ticket"} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Info label="Status" value={<StatusBadge value={ticket.status} />} />
          <Info label="Priority" value={<StatusBadge value={ticket.priority} />} />
          <Info label="Category" value={humanize(ticket.category)} />
          <Info label="Department" value={ticket.department?.name} />
          <Info label="Assigned Agent" value={ticket.assignedAgent?.name} />
        </div>
        <div className="mt-5 rounded-md bg-muted p-4 text-sm leading-6">{ticket.description}</div>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionHeader title="Customer" />
          <CustomerTable customers={ticket.customer ? [ticket.customer] : []} />
        </Card>
        <Card>
          <SectionHeader title="AI Summary / Notes" />
          <pre className="whitespace-pre-wrap rounded-md bg-muted p-4 text-sm">{ticket.internalNotes ?? ticket.call?.aiSummary ?? "No internal notes yet."}</pre>
        </Card>
      </div>
    </div>
  );
}

export function CallLogsPage() {
  const callsQuery = useQuery({ queryKey: ["calls"], queryFn: api.calls });
  const calls = callsQuery.data?.calls ?? [];

  return (
    <Card>
      <SectionHeader title="Call Logs" description="Searchable records for inbound, outbound, missed, transferred, and completed calls." />
      {callsQuery.isError ? <DataError /> : null}
      <CallTable calls={calls} />
    </Card>
  );
}

export function AgentsPage() {
  const agentsQuery = useQuery({ queryKey: ["agents"], queryFn: api.agents });
  const agents = agentsQuery.data?.agents ?? [];

  return (
    <Card>
      <SectionHeader title="Agents" description="Manage support, sales, billing, and manager availability." />
      {agentsQuery.isError ? <DataError /> : null}
      {agents.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <div key={agent.id} className="rounded-lg border border-border bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{agent.name}</p>
                  <p className="text-sm text-muted-foreground">{agent.email}</p>
                </div>
                <StatusBadge value={agent.agentStatus?.status ?? agent.status} />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <Info label="Role" value={humanize(agent.role)} />
                <Info label="Department" value={agent.department?.name} />
                <Info label="Calls" value={agent._count?.calls ?? 0} />
                <Info label="Tickets" value={agent._count?.assignedTickets ?? 0} />
              </div>
            </div>
          ))}
        </div>
      ) : !agentsQuery.isLoading ? (
        <EmptyState title="No agents" description="Agents created in the backend will appear here." />
      ) : (
        <LoadingState />
      )}
    </Card>
  );
}

export function DepartmentsPage() {
  const departmentsQuery = useQuery({ queryKey: ["departments"], queryFn: api.departments });
  const departments = departmentsQuery.data?.departments ?? [];

  return (
    <Card>
      <SectionHeader title="Departments" description="Configure transfer numbers, fallback numbers, and working hours." />
      {departmentsQuery.isError ? <DataError /> : null}
      <DepartmentTable departments={departments} />
    </Card>
  );
}

export function IvrFlowPage() {
  const ivrQuery = useQuery({ queryKey: ["ivr"], queryFn: api.ivr });
  const defaultPrompt = ivrQuery.data?.defaultPrompt;
  const menus = ivrQuery.data?.menus ?? [];

  return (
    <div className="space-y-4">
      {ivrQuery.isError ? <DataError /> : null}
      <Card>
        <SectionHeader title="Default IVR Prompt" description="This prompt is returned by the backend and used as the baseline OmniDimension call flow." />
        {ivrQuery.isLoading ? <LoadingState /> : null}
        {defaultPrompt ? (
          <div className="rounded-md bg-muted p-4 text-sm leading-6">{defaultPrompt}</div>
        ) : !ivrQuery.isLoading ? (
          <EmptyState title="No IVR prompt" description="Configure an active IVR menu in the backend to show the default prompt." />
        ) : null}
      </Card>
      {menus.length ? menus.map((menu) => {
        const options = Array.isArray(menu.options) ? menu.options : [];
        return (
          <Card key={String(menu.id)}>
            <SectionHeader title={String(menu.name)} description="AI-driven IVR routing with voice keywords and keypad input." />
            <div className="rounded-md bg-muted p-4 text-sm leading-6">{String(menu.greetingMessage)}</div>
            <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
              {options.map((option) => (
                <div key={String((option as Record<string, unknown>).digit)} className="rounded-lg border border-border bg-white p-4">
                  <div className="mb-3 grid size-10 place-items-center rounded-md bg-emerald-50 text-lg font-bold text-primary">{String((option as Record<string, unknown>).digit)}</div>
                  <p className="font-semibold">{String((option as Record<string, unknown>).label)}</p>
                  <p className="mt-1 text-sm text-muted-foreground">Say "{String((option as Record<string, unknown>).voiceKeyword)}"</p>
                </div>
              ))}
            </div>
          </Card>
        );
      }) : !ivrQuery.isLoading ? (
        <Card>
          <EmptyState title="No IVR menus" description="IVR menus returned by the backend will appear here." />
        </Card>
      ) : null}
    </div>
  );
}

export function AiVoiceAgentPage() {
  const queryClient = useQueryClient();
  const promptsQuery = useQuery({ queryKey: ["voice-agent-prompts"], queryFn: api.voiceAgentPrompts });
  const departmentsQuery = useQuery({ queryKey: ["departments"], queryFn: api.departments });
  const prompts = promptsQuery.data?.prompts ?? [];
  const departments = departmentsQuery.data?.departments ?? [];
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<VoiceAgentPrompt | null>(null);

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
  };

  const refreshPrompts = () => queryClient.invalidateQueries({ queryKey: ["voice-agent-prompts"] });
  const createPrompt = useMutation({
    mutationFn: (payload: Partial<VoiceAgentPrompt>) => api.createVoiceAgentPrompt(payload),
    onSuccess: () => {
      closeForm();
      refreshPrompts();
    }
  });
  const updatePrompt = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<VoiceAgentPrompt> }) => api.updateVoiceAgentPrompt(id, payload),
    onSuccess: () => {
      closeForm();
      refreshPrompts();
    }
  });
  const deletePrompt = useMutation({
    mutationFn: api.deleteVoiceAgentPrompt,
    onSuccess: refreshPrompts
  });
  const activatePrompt = useMutation({ mutationFn: api.activateVoiceAgentPrompt, onSuccess: refreshPrompts });
  const deactivatePrompt = useMutation({ mutationFn: api.deactivateVoiceAgentPrompt, onSuccess: refreshPrompts });

  const mutationError =
    createPrompt.error?.message ??
    updatePrompt.error?.message ??
    deletePrompt.error?.message ??
    activatePrompt.error?.message ??
    deactivatePrompt.error?.message;

  return (
    <div className="space-y-4">
      <Card>
        <SectionHeader
          title="AI Voice Agent"
          description="Database-backed prompts used by inbound and outbound telephony flows."
          action={
            <Button
              onClick={() => {
                setEditing(null);
                setShowForm((value) => !value);
              }}
            >
              <Plus className="mr-2" size={16} />
              {showForm ? "Close" : "New prompt"}
            </Button>
          }
        />
        {promptsQuery.isError ? <DataError message="Unable to load AI Voice Agent prompts from the API." /> : null}
        {mutationError ? <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">{mutationError}</p> : null}
        {showForm ? (
          <VoiceAgentPromptForm
            departments={departments}
            initialPrompt={editing}
            isSaving={createPrompt.isPending || updatePrompt.isPending}
            error={createPrompt.error?.message ?? updatePrompt.error?.message}
            onCancel={closeForm}
            onSubmit={(payload) => {
              if (editing) {
                updatePrompt.mutate({ id: editing.id, payload });
              } else {
                createPrompt.mutate(payload);
              }
            }}
          />
        ) : null}
        {promptsQuery.isLoading ? <LoadingState label="Loading AI Voice Agent prompts..." /> : null}
        {!promptsQuery.isLoading && !prompts.length ? (
          <EmptyState title="No prompts" description="Create and activate a prompt before placing real Twilio calls." />
        ) : null}
        {prompts.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="border-b border-border text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="py-3 pr-4">Prompt</th>
                  <th className="py-3 pr-4">Department</th>
                  <th className="py-3 pr-4">Language</th>
                  <th className="py-3 pr-4">Tone</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Updated</th>
                  <th className="py-3 pr-4">Actions</th>
                </tr>
              </thead>
              <tbody>
                {prompts.map((prompt) => (
                  <tr key={prompt.id} className="border-b border-border last:border-0">
                    <td className="py-3 pr-4">
                      <div className="flex items-start gap-3">
                        <div className="grid size-9 shrink-0 place-items-center rounded-md bg-emerald-50 text-primary">
                          <Bot size={17} />
                        </div>
                        <div>
                          <p className="font-semibold">{prompt.title}</p>
                          <p className="max-w-lg truncate text-xs text-muted-foreground">{prompt.greetingMessage}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 pr-4">{prompt.department?.name ?? "Global"}</td>
                    <td className="py-3 pr-4">{prompt.language}</td>
                    <td className="py-3 pr-4">{prompt.tone}</td>
                    <td className="py-3 pr-4"><StatusBadge value={prompt.isActive ? "ACTIVE" : "INACTIVE"} /></td>
                    <td className="py-3 pr-4">{formatDate(prompt.updatedAt)}</td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          title="Edit prompt"
                          onClick={() => {
                            setEditing(prompt);
                            setShowForm(true);
                          }}
                        >
                          <Edit3 size={16} />
                        </Button>
                        <Button
                          variant="secondary"
                          title={prompt.isActive ? "Deactivate prompt" : "Activate prompt"}
                          onClick={() => (prompt.isActive ? deactivatePrompt.mutate(prompt.id) : activatePrompt.mutate(prompt.id))}
                        >
                          <Power size={16} />
                        </Button>
                        <Button
                          variant="danger"
                          title="Delete prompt"
                          onClick={() => {
                            if (window.confirm(`Delete "${prompt.title}"?`)) {
                              deletePrompt.mutate(prompt.id);
                            }
                          }}
                        >
                          <Trash2 size={16} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>
    </div>
  );
}

export function OmnidimensionSettingsPage() {
  const endpoints = [
    "/api/webhooks/omnidimension/incoming-call",
    "/api/webhooks/omnidimension/call-status",
    "/api/webhooks/omnidimension/transcript",
    "/api/webhooks/omnidimension/post-call",
    "/api/webhooks/omnidimension/transfer-status"
  ];

  return (
    <div className="space-y-4">
      <Card>
        <SectionHeader title="Legacy OmniDimension Settings" description="Legacy webhook endpoints and transfer behavior kept for existing integrations." />
        <div className="grid gap-4 lg:grid-cols-2">
          <div>
            <h3 className="font-semibold">Webhook Endpoints</h3>
            <div className="mt-3 space-y-2">
              {endpoints.map((endpoint) => (
                <code key={endpoint} className="block rounded-md bg-muted px-3 py-2 text-sm">{endpoint}</code>
              ))}
            </div>
          </div>
          <div>
            <h3 className="font-semibold">Transfer Numbers</h3>
            <div className="mt-3 grid gap-2 text-sm">
              <Info label="Default Company Contact" value="+91 87502 00543" />
              <Info label="Sales / Support / Billing / Complaint" value="Configurable via department settings and environment variables" />
              <Info label="Fallback" value="Create callback ticket if transfer fails" />
            </div>
          </div>
        </div>
      </Card>
      <Card>
        <SectionHeader title="Prompt Management" />
        <p className="rounded-md bg-muted p-4 text-sm leading-6">
          Active AI Voice Agent prompts are managed from the AI Voice Agent page and loaded from backend database records.
        </p>
      </Card>
    </div>
  );
}

export function ReportsPage() {
  const callsReport = useQuery({ queryKey: ["reports-calls"], queryFn: api.reportsCalls });
  const ticketsReport = useQuery({ queryKey: ["reports-tickets"], queryFn: api.reportsTickets });
  const callData = callsReport.data;
  const ticketData = ticketsReport.data;

  return (
    <div className="space-y-4">
      {(callsReport.isError || ticketsReport.isError) ? <DataError /> : null}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Total Calls" value={reportMetricValue(callData, "total", callsReport.isLoading)} icon={PhoneCall} />
        <MetricCard label="Inbound Calls" value={reportMetricValue(callData, "inbound", callsReport.isLoading)} icon={PhoneForwarded} />
        <MetricCard label="Open Complaints" value={reportMetricValue(ticketData, "open", ticketsReport.isLoading)} icon={AlertTriangle} />
        <MetricCard label="Resolved Complaints" value={reportMetricValue(ticketData, "resolved", ticketsReport.isLoading)} icon={CheckCircle2} />
      </div>
      <Card>
        <SectionHeader title="Operational Reports" description="Call volume, ticket distribution, agent load, and complaint resolution signals." />
        <div className="grid gap-4 lg:grid-cols-2">
          <ReportBlock title="Call Report" data={callData} isLoading={callsReport.isLoading} emptyDescription="Call report data will appear after calls are stored in the database." />
          <ReportBlock title="Ticket Report" data={ticketData} isLoading={ticketsReport.isLoading} emptyDescription="Ticket report data will appear after complaints are created." />
        </div>
      </Card>
    </div>
  );
}

export function SettingsPage() {
  const checks = [
    "Webhook requests require x-omnidimension-webhook-secret or bearer token.",
    "Customer notes and transcripts are redacted before persistence.",
    "For your security, please do not share OTP, CVV, passwords, full card details, UPI PIN, seed phrases, private keys, or banking credentials.",
    "JWT secrets, API keys, and transfer numbers are environment variables.",
    "RBAC separates super admin, admin, manager, support, sales, and billing users."
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <SectionHeader title="Security Settings" description="Production controls to review before deployment." />
        <div className="space-y-3">
          {checks.map((check) => (
            <div key={check} className="flex gap-3 rounded-md border border-border bg-white p-3 text-sm">
              <CheckCircle2 className="mt-0.5 text-primary" size={18} />
              <span>{check}</span>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <SectionHeader title="Environment Variables" />
        {[
          "DATABASE_URL",
          "REDIS_URL",
          "JWT_SECRET",
          "TELEPHONY_PROVIDER",
          "TWILIO_ACCOUNT_SID",
          "TWILIO_AUTH_TOKEN",
          "TWILIO_PHONE_NUMBER",
          "PUBLIC_WEBHOOK_BASE_URL",
          "TELEPHONY_RECORD_CALLS",
          "TELEPHONY_TRANSCRIBE_CALLS",
          "OMNIDIMENSION_API_KEY",
          "OMNIDIMENSION_WEBHOOK_SECRET",
          "OMNIDIMENSION_BASE_URL",
          "OMNIDIMENSION_AGENT_ID",
          "OMNIDIMENSION_PHONE_NUMBER_ID",
          "DEFAULT_COMPANY_NUMBER",
          "APP_URL",
          "API_URL"
        ].map((name) => (
          <code key={name} className="mb-2 block rounded-md bg-muted px-3 py-2 text-sm">{name}</code>
        ))}
      </Card>
    </div>
  );
}

function VoiceAgentPromptForm({
  departments,
  initialPrompt,
  isSaving,
  error,
  onCancel,
  onSubmit
}: {
  departments: Department[];
  initialPrompt: VoiceAgentPrompt | null;
  isSaving: boolean;
  error?: string;
  onCancel: () => void;
  onSubmit: (payload: Partial<VoiceAgentPrompt>) => void;
}) {
  const [form, setForm] = useState({
    title: initialPrompt?.title ?? "",
    departmentId: initialPrompt?.departmentId ?? "",
    language: initialPrompt?.language ?? "en",
    tone: initialPrompt?.tone ?? "Professional",
    greetingMessage: initialPrompt?.greetingMessage ?? "",
    systemPrompt: initialPrompt?.systemPrompt ?? "",
    fallbackMessage: initialPrompt?.fallbackMessage ?? "",
    transferInstruction: initialPrompt?.transferInstruction ?? "",
    isActive: initialPrompt?.isActive ?? false
  });

  useEffect(() => {
    setForm({
      title: initialPrompt?.title ?? "",
      departmentId: initialPrompt?.departmentId ?? "",
      language: initialPrompt?.language ?? "en",
      tone: initialPrompt?.tone ?? "Professional",
      greetingMessage: initialPrompt?.greetingMessage ?? "",
      systemPrompt: initialPrompt?.systemPrompt ?? "",
      fallbackMessage: initialPrompt?.fallbackMessage ?? "",
      transferInstruction: initialPrompt?.transferInstruction ?? "",
      isActive: initialPrompt?.isActive ?? false
    });
  }, [initialPrompt]);

  return (
    <form
      className="mb-5 rounded-lg border border-border bg-muted p-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          title: form.title,
          departmentId: form.departmentId || null,
          language: form.language,
          tone: form.tone,
          greetingMessage: form.greetingMessage,
          systemPrompt: form.systemPrompt,
          fallbackMessage: form.fallbackMessage,
          transferInstruction: form.transferInstruction || null,
          isActive: form.isActive
        });
      }}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Input placeholder="Prompt title" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required />
        <Select value={form.departmentId} onChange={(event) => setForm({ ...form, departmentId: event.target.value })}>
          <option value="">Global prompt</option>
          {departments.map((department) => (
            <option key={department.id} value={department.id}>{department.name}</option>
          ))}
        </Select>
        <Input placeholder="Language, for example en or hi" value={form.language} onChange={(event) => setForm({ ...form, language: event.target.value })} required />
        <Input placeholder="Tone" value={form.tone} onChange={(event) => setForm({ ...form, tone: event.target.value })} required />
      </div>
      <Textarea className="mt-3" placeholder="Greeting message" value={form.greetingMessage} onChange={(event) => setForm({ ...form, greetingMessage: event.target.value })} required />
      <Textarea className="mt-3 min-h-36" placeholder="System prompt" value={form.systemPrompt} onChange={(event) => setForm({ ...form, systemPrompt: event.target.value })} required />
      <Textarea className="mt-3" placeholder="Fallback message" value={form.fallbackMessage} onChange={(event) => setForm({ ...form, fallbackMessage: event.target.value })} required />
      <Textarea
        className="mt-3"
        placeholder="Transfer instruction"
        value={form.transferInstruction}
        onChange={(event) => setForm({ ...form, transferInstruction: event.target.value })}
      />
      <label className="mt-3 flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={form.isActive}
          onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
        />
        Active prompt
      </label>
      {error ? <p className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={isSaving}>{isSaving ? "Saving..." : initialPrompt ? "Update prompt" : "Create prompt"}</Button>
        <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function TicketForm({ onSubmit, isSaving, error }: { onSubmit: (payload: Record<string, unknown>) => void; isSaving: boolean; error?: string }) {
  const [form, setForm] = useState({
    customerName: "",
    phone: "",
    email: "",
    subject: "",
    description: "",
    category: "GENERAL_COMPLAINT",
    priority: "MEDIUM"
  });

  return (
    <form
      className="mb-5 rounded-lg border border-border bg-muted p-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          customer: {
            name: form.customerName,
            phone: form.phone,
            email: form.email || undefined
          },
          subject: form.subject,
          description: form.description,
          category: form.category,
          priority: form.priority
        });
      }}
    >
      <div className="grid gap-3 md:grid-cols-2">
        <Input placeholder="Customer name" value={form.customerName} onChange={(event) => setForm({ ...form, customerName: event.target.value })} required />
        <Input placeholder="Phone number" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} required />
        <Input placeholder="Email optional" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
        <Input placeholder="Subject" value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} required />
        <Select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
          <option value="GENERAL_COMPLAINT">General complaint</option>
          <option value="WEBSITE_ISSUE">Website issue</option>
          <option value="MOBILE_APP_ISSUE">Mobile app issue</option>
          <option value="BILLING_ISSUE">Billing issue</option>
          <option value="PROJECT_DELAY">Project delay</option>
          <option value="TECHNICAL_SUPPORT">Technical support</option>
        </Select>
        <Select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })}>
          <option value="LOW">Low</option>
          <option value="MEDIUM">Medium</option>
          <option value="HIGH">High</option>
          <option value="URGENT">Urgent</option>
        </Select>
      </div>
      <Textarea className="mt-3" placeholder="Complaint details" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} required />
      {error ? <p className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
      <Button className="mt-3" disabled={isSaving}>{isSaving ? "Creating..." : "Create complaint ticket"}</Button>
    </form>
  );
}

function Info({ label, value }: { label: string; value?: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="mt-1 text-sm font-medium">{value ?? "Not set"}</div>
    </div>
  );
}

function CustomerTable({ customers }: { customers: Customer[] }) {
  if (!customers.length) {
    return <EmptyState title="No customers" description="Customer records will appear here as calls and tickets are created." />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
          <tr>
            <th className="py-3 pr-4">Customer</th>
            <th className="py-3 pr-4">Phone</th>
            <th className="py-3 pr-4">Business</th>
            <th className="py-3 pr-4">Service</th>
            <th className="py-3 pr-4">Status</th>
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => (
            <tr key={customer.id} className="border-b border-border last:border-0">
              <td className="py-3 pr-4">
                <Link className="font-semibold text-primary" href={`/customers/${customer.id}`}>{customer.name}</Link>
                <p className="text-xs text-muted-foreground">{customer.email}</p>
              </td>
              <td className="py-3 pr-4">{customer.phone}</td>
              <td className="py-3 pr-4">{customer.businessName ?? "Not set"}</td>
              <td className="py-3 pr-4">{customer.serviceType ?? "Not set"}</td>
              <td className="py-3 pr-4"><StatusBadge value={customer.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TicketTable({ tickets, compact = false }: { tickets: Ticket[]; compact?: boolean }) {
  if (!tickets.length) {
    return <EmptyState title="No tickets" description="Complaint tickets will appear here after AI or agents create them." />;
  }

  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full text-left text-sm", compact ? "min-w-[720px]" : "min-w-[980px]")}>
        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
          <tr>
            <th className="py-3 pr-4">Ticket</th>
            <th className="py-3 pr-4">Customer</th>
            <th className="py-3 pr-4">Department</th>
            <th className="py-3 pr-4">Priority</th>
            <th className="py-3 pr-4">Status</th>
            {!compact ? <th className="py-3 pr-4">Updated</th> : null}
          </tr>
        </thead>
        <tbody>
          {tickets.map((ticket) => (
            <tr key={ticket.id} className="border-b border-border last:border-0">
              <td className="py-3 pr-4">
                <Link href={`/tickets/${ticket.id}`} className="font-semibold text-primary">{ticket.ticketNumber}</Link>
                <p className="max-w-sm truncate text-xs text-muted-foreground">{ticket.subject}</p>
              </td>
              <td className="py-3 pr-4">{ticket.customer?.name ?? "Unknown"}</td>
              <td className="py-3 pr-4">{ticket.department?.name ?? "Unassigned"}</td>
              <td className="py-3 pr-4"><StatusBadge value={ticket.priority} /></td>
              <td className="py-3 pr-4"><StatusBadge value={ticket.status} /></td>
              {!compact ? <td className="py-3 pr-4">{formatDate(ticket.updatedAt)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CallTable({ calls, compact = false, actions }: { calls: Call[]; compact?: boolean; actions?: (call: Call) => React.ReactNode }) {
  if (!calls.length) {
    return <EmptyState title="No calls" description="Live and historical call records will appear here." />;
  }

  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full text-left text-sm", compact ? "min-w-[860px]" : "min-w-[1240px]")}>
        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
          <tr>
            <th className="py-3 pr-4">Caller</th>
            <th className="py-3 pr-4">Direction</th>
            {!compact ? <th className="py-3 pr-4">Provider</th> : null}
            <th className="py-3 pr-4">Department</th>
            <th className="py-3 pr-4">Intent</th>
            <th className="py-3 pr-4">Agent</th>
            <th className="py-3 pr-4">Status</th>
            <th className="py-3 pr-4">Duration</th>
            {!compact ? <th className="py-3 pr-4">Transcript</th> : null}
            {!compact ? <th className="py-3 pr-4">Started</th> : null}
            {actions ? <th className="py-3 pr-4">Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {calls.map((call) => (
            <tr key={call.id} className="border-b border-border last:border-0">
              <td className="py-3 pr-4">
                <p className="font-semibold">{call.customer?.name ?? call.fromNumber}</p>
                <p className="text-xs text-muted-foreground">{call.fromNumber} -&gt; {call.toNumber}</p>
              </td>
              <td className="py-3 pr-4">{humanize(call.direction)}</td>
              {!compact ? (
                <td className="py-3 pr-4">
                  <p className="font-medium">{humanize(call.provider ?? (call.omniCallId ? "omnidimension" : undefined))}</p>
                  <p className="max-w-[180px] truncate text-xs text-muted-foreground">{call.providerCallId ?? call.omniCallId ?? "Not set"}</p>
                </td>
              ) : null}
              <td className="py-3 pr-4">{call.department?.name ?? "General"}</td>
              <td className="py-3 pr-4">{call.intent ?? humanize(call.outcome) ?? "Not set"}</td>
              <td className="py-3 pr-4">{call.agent?.name ?? "Natasha AI"}</td>
              <td className="py-3 pr-4"><StatusBadge value={call.status} /></td>
              <td className="py-3 pr-4">{formatDuration(call.duration)}</td>
              {!compact ? <td className="max-w-xs truncate py-3 pr-4">{call.transcript ?? call.aiSummary ?? "No transcript yet"}</td> : null}
              {!compact ? <td className="py-3 pr-4">{formatDate(call.startTime)}</td> : null}
              {actions ? <td className="py-3 pr-4">{actions(call)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DepartmentTable({ departments }: { departments: Department[] }) {
  if (!departments.length) {
    return <EmptyState title="No departments" description="Departments returned by the backend will appear here." />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead className="border-b border-border text-xs uppercase text-muted-foreground">
          <tr>
            <th className="py-3 pr-4">Department</th>
            <th className="py-3 pr-4">Transfer Number</th>
            <th className="py-3 pr-4">Fallback</th>
            <th className="py-3 pr-4">Working Hours</th>
            <th className="py-3 pr-4">Status</th>
          </tr>
        </thead>
        <tbody>
          {departments.map((department) => (
            <tr key={department.id} className="border-b border-border last:border-0">
              <td className="py-3 pr-4">
                <p className="font-semibold">{department.name}</p>
                <p className="text-xs text-muted-foreground">{department.description}</p>
              </td>
              <td className="py-3 pr-4">{department.transferNumber ?? "Not set"}</td>
              <td className="py-3 pr-4">{department.fallbackNumber ?? "Not set"}</td>
              <td className="py-3 pr-4">{department.workingHours ?? "Not set"}</td>
              <td className="py-3 pr-4"><StatusBadge value={department.isActive ? "ACTIVE" : "INACTIVE"} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReportBlock({
  title,
  data,
  isLoading,
  emptyDescription
}: {
  title: string;
  data?: Record<string, unknown>;
  isLoading?: boolean;
  emptyDescription: string;
}) {
  const entries = useMemo(() => Object.entries(data ?? {}).filter(([, value]) => typeof value === "number"), [data]);
  const max = Math.max(1, ...entries.map(([, value]) => Number(value)));

  return (
    <div className="rounded-lg border border-border bg-white p-4">
      <h3 className="font-semibold">{title}</h3>
      {isLoading ? <div className="mt-4"><LoadingState /></div> : null}
      {!isLoading && !entries.length ? <div className="mt-4"><EmptyState title="No report data" description={emptyDescription} /></div> : null}
      {!isLoading && entries.length ? <div className="mt-4 space-y-3">
        {entries.map(([key, value]) => (
          <div key={key}>
            <div className="mb-1 flex justify-between text-sm">
              <span>{humanize(key)}</span>
              <span className="font-semibold">{Number(value)}</span>
            </div>
            <div className="h-2 rounded-full bg-muted">
              <div className="h-2 rounded-full bg-primary" style={{ width: `${(Number(value) / max) * 100}%` }} />
            </div>
          </div>
        ))}
      </div> : null}
    </div>
  );
}
