export type Department = {
  id: string;
  name: string;
  description?: string | null;
  transferNumber?: string | null;
  fallbackNumber?: string | null;
  workingHours?: string | null;
  isActive?: boolean;
  _count?: Record<string, number>;
};

export type AgentStatus = {
  status: "AVAILABLE" | "BUSY" | "ON_CALL" | "AWAY" | "OFFLINE";
  currentCallId?: string | null;
};

export type User = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  status?: string;
  department?: Department | null;
  agentStatus?: AgentStatus | null;
  _count?: Record<string, number>;
};

export type Customer = {
  id: string;
  name: string;
  phone: string;
  whatsapp?: string | null;
  email?: string | null;
  businessName?: string | null;
  businessType?: string | null;
  city?: string | null;
  serviceType?: string | null;
  status?: string;
  notes?: string | null;
  calls?: Call[];
  tickets?: Ticket[];
  _count?: Record<string, number>;
};

export type Call = {
  id: string;
  omniCallId?: string | null;
  provider?: string | null;
  providerCallId?: string | null;
  providerStatus?: string | null;
  direction: "INBOUND" | "OUTBOUND";
  fromNumber: string;
  toNumber: string;
  status: string;
  startTime: string;
  endTime?: string | null;
  duration?: number | null;
  recordingUrl?: string | null;
  transcript?: string | null;
  aiSummary?: string | null;
  intent?: string | null;
  structuredData?: Record<string, unknown> | null;
  outcome?: string;
  customer?: Customer | null;
  agent?: User | null;
  department?: Department | null;
  ticket?: Ticket | null;
};

export type VoiceAgentPrompt = {
  id: string;
  title: string;
  departmentId?: string | null;
  department?: Department | null;
  language: string;
  tone: string;
  greetingMessage: string;
  systemPrompt: string;
  fallbackMessage: string;
  transferInstruction?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Ticket = {
  id: string;
  ticketNumber: string;
  category: string;
  priority: string;
  status: string;
  subject: string;
  description: string;
  internalNotes?: string | null;
  dueDate?: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: Customer;
  department?: Department | null;
  assignedAgent?: User | null;
  call?: Call | null;
};

export type DashboardStats = {
  totalCallsToday: number;
  activeCalls: number;
  missedCalls: number;
  openComplaints: number;
  resolvedComplaints: number;
  pendingCallbacks: number;
  availableAgents: number;
  averageCallDuration: number;
  escalatedTickets: number;
  departmentWiseCalls: Array<{ departmentId?: string | null; departmentName: string; calls: number }>;
};
