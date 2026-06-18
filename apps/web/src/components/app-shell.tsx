"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bot,
  Building2,
  ClipboardList,
  ContactRound,
  Gauge,
  Headphones,
  History,
  LayoutDashboard,
  LogOut,
  Phone,
  RadioTower,
  Route,
  Settings,
  SlidersHorizontal,
  UsersRound
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api, clearToken, getToken } from "@/lib/api";
import { Button, Select } from "@/components/ui";
import { cn, humanize } from "@/lib/utils";

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/live-calls", label: "Live Calls", icon: RadioTower },
  { href: "/dialpad", label: "Dialpad", icon: Phone },
  { href: "/customers", label: "Customers", icon: ContactRound },
  { href: "/tickets", label: "Complaints / Tickets", icon: ClipboardList },
  { href: "/call-logs", label: "Call Logs", icon: History },
  { href: "/agents", label: "Agents", icon: Headphones },
  { href: "/departments", label: "Departments", icon: Building2 },
  { href: "/ai-voice-agent", label: "AI Voice Agent", icon: Bot },
  { href: "/ivr-flow", label: "IVR Flow", icon: Route },
  { href: "/omnidimension-settings", label: "Legacy OmniDimension", icon: SlidersHorizontal },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings }
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const token = getToken();
  const { data } = useQuery({ queryKey: ["me"], queryFn: api.me, enabled: Boolean(token), retry: false });

  function logout() {
    clearToken();
    router.push("/login");
  }

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 border-r border-border bg-white lg:block">
        <div className="flex h-16 items-center gap-3 border-b border-border px-5">
          <div className="grid size-10 place-items-center rounded-md bg-primary text-sm font-bold text-white">CS</div>
          <div>
            <p className="font-semibold leading-tight">Customer Support Team</p>
            <p className="text-xs text-muted-foreground">Support & IVR Platform</p>
          </div>
        </div>
        <nav className="h-[calc(100vh-4rem)] overflow-y-auto p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "mb-1 flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground",
                  active && "bg-emerald-50 text-primary"
                )}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="lg:pl-72">
        <header className="sticky top-0 z-20 border-b border-border bg-white/95 backdrop-blur">
          <div className="flex min-h-16 flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between lg:px-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-primary">Customer Support Team</p>
              <h1 className="text-xl font-semibold text-foreground">{pageTitle(pathname)}</h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {data?.user ? (
                <div className="hidden text-right sm:block">
                  <p className="text-sm font-semibold">{data.user.name}</p>
                  <p className="text-xs text-muted-foreground">{humanize(data.user.role)}</p>
                </div>
              ) : null}
              {data?.user?.id ? (
                <Select
                  className="w-36"
                  defaultValue={data.user.agentStatus?.status ?? "AVAILABLE"}
                  onChange={(event) => api.updateAgentStatus(data.user.id, event.target.value).catch(() => undefined)}
                >
                  <option value="AVAILABLE">Available</option>
                  <option value="BUSY">Busy</option>
                  <option value="AWAY">Away</option>
                  <option value="OFFLINE">Offline</option>
                </Select>
              ) : null}
              <Button variant="secondary" onClick={logout} title="Logout">
                <LogOut size={16} />
                <span className="ml-2 hidden sm:inline">Logout</span>
              </Button>
            </div>
          </div>
          <div className="flex gap-2 overflow-x-auto border-t border-border px-4 py-2 lg:hidden">
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "whitespace-nowrap rounded-md px-3 py-2 text-xs font-semibold text-muted-foreground",
                  pathname === item.href && "bg-emerald-50 text-primary"
                )}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-5 lg:px-6">{children}</main>
      </div>
    </div>
  );
}

function pageTitle(pathname: string) {
  const exact = navItems.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  if (exact) {
    return exact.label;
  }

  if (pathname.startsWith("/customers/")) return "Customer Profile";
  if (pathname.startsWith("/tickets/")) return "Ticket Detail";
  return "Dashboard";
}
