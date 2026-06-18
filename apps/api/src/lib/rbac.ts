import type { Role } from "@prisma/client";

export const roleAccess = {
  SUPER_ADMIN: ["*"],
  ADMIN: [
    "dashboard:read",
    "agents:manage",
    "departments:manage",
    "ivr:manage",
    "tickets:manage",
    "customers:manage",
    "calls:manage",
    "reports:read",
    "settings:manage"
  ],
  SUPPORT_MANAGER: ["dashboard:read", "calls:monitor", "tickets:manage", "customers:read", "reports:read"],
  SUPPORT_AGENT: ["calls:handle", "tickets:manage-own", "customers:read", "dialpad:use"],
  SALES_AGENT: ["calls:handle", "customers:read", "dialpad:use", "tickets:create"],
  BILLING_AGENT: ["calls:handle", "customers:read", "dialpad:use", "tickets:create"]
} satisfies Record<Role, string[]>;

export function hasPermission(role: Role, permission: string) {
  const permissions = roleAccess[role] ?? [];
  return permissions.includes("*") || permissions.includes(permission);
}

export const adminRoles: Role[] = ["SUPER_ADMIN", "ADMIN"];
export const managerRoles: Role[] = ["SUPER_ADMIN", "ADMIN", "SUPPORT_MANAGER"];
export const agentRoles: Role[] = ["SUPPORT_AGENT", "SALES_AGENT", "BILLING_AGENT"];
