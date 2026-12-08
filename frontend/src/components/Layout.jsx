import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import {
  Activity,
  FileCode2,
  Layers,
  Radio,
  ShieldAlert,
  Zap,
} from "lucide-react";
import { api } from "../api/client";

export function Layout() {
  const [health, setHealth] = useState(null);
  const [chaos, setChaos] = useState([]);
  const [queueBadge, setQueueBadge] = useState({ retrying: 0, failed: 0 });

  useEffect(() => {
    let active = true;
    const pollSidebarStatus = async () => {
      try {
        const [h, c, s] = await Promise.all([
          api.getHealth().catch(() => null),
          api.getChaosConfigs().catch(() => []),
          api.getStats().catch(() => null),
        ]);
        if (!active) return;
        if (h) setHealth(h);
        if (Array.isArray(c)) setChaos(c);
        if (s) {
          setQueueBadge({
            retrying: s.retrying_count || 0,
            failed: s.failed_count || 0,
          });
        }
      } catch {
        // ignore transient polling errors
      }
    };

    pollSidebarStatus();
    const timer = setInterval(pollSidebarStatus, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const outages = chaos.filter((c) => c.is_outage);

  const navItems = [
    {
      to: "/",
      label: "Overview & Telemetry",
      icon: Activity,
      end: true,
    },
    {
      to: "/queue",
      label: "Queue & DLQ Inspector",
      icon: Layers,
      badge:
        queueBadge.failed + queueBadge.retrying > 0
          ? queueBadge.failed + queueBadge.retrying
          : null,
      badgeColor:
        queueBadge.failed > 0
          ? "bg-rose-500/20 text-rose-300 border-rose-500/30"
          : "bg-amber-500/20 text-amber-300 border-amber-500/30",
    },
    {
      to: "/templates",
      label: "Template Manager",
      icon: FileCode2,
    },
    {
      to: "/simulator",
      label: "Live Demo Simulator",
      icon: Zap,
      highlight: true,
    },
  ];

  return (
    <div className="flex min-h-screen bg-obsidian-950 text-slate-100">
      {/* Sidebar */}
      <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col border-r border-slate-800/80 bg-obsidian-900/95">
        <div className="border-b border-slate-800/80 px-5 py-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 shadow-lg shadow-sky-500/20">
              <Radio className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">
                DispatchIQ
              </h1>
              <p className="text-[11px] font-mono text-sky-400">
                Event-Driven Engine
              </p>
            </div>
          </div>
          <div className="mt-3 rounded-md border border-slate-800 bg-obsidian-950/70 px-2.5 py-1.5 text-[10px] font-mono text-slate-400">
            Ingest → Queue → Process → Retry
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? "border border-sky-500/30 bg-sky-500/10 text-sky-300 shadow-sm"
                      : item.highlight
                        ? "border border-transparent text-amber-300/90 hover:border-amber-500/20 hover:bg-amber-500/5"
                        : "border border-transparent text-slate-400 hover:bg-obsidian-800/70 hover:text-slate-200"
                  }`
                }
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.badge && (
                  <span
                    className={`rounded-full border px-1.5 py-0.5 text-[10px] font-mono ${item.badgeColor}`}
                  >
                    {item.badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* System Status Footer */}
        <div className="space-y-3 border-t border-slate-800/80 p-4">
          {outages.length > 0 && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-xs text-rose-200">
              <div className="flex items-center gap-1.5 font-semibold text-rose-300">
                <ShieldAlert className="h-3.5 w-3.5" />
                Chaos Active
              </div>
              <p className="mt-1 font-mono text-[11px] text-rose-200/90">
                Outage: {outages.map((o) => o.channel).join(", ")}
              </p>
            </div>
          )}

          <div className="rounded-lg border border-slate-800 bg-obsidian-950/80 p-3 text-xs">
            <div className="mb-2 flex items-center justify-between">
              <span className="font-medium text-slate-400">Cluster Health</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-emerald-400">
                <span
                  className={`h-2 w-2 rounded-full ${
                    health?.status === "healthy"
                      ? "bg-emerald-400 animate-pulse"
                      : "bg-amber-400"
                  }`}
                />
                {health ? health.status.toUpperCase() : "CONNECTING"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] text-slate-400">
              <div className="flex items-center justify-between rounded bg-obsidian-900 px-2 py-1">
                <span>PG16</span>
                <span
                  className={
                    health?.database === "up"
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }
                >
                  {health?.database || "..."}
                </span>
              </div>
              <div className="flex items-center justify-between rounded bg-obsidian-900 px-2 py-1">
                <span>Redis</span>
                <span
                  className={
                    health?.redis === "up"
                      ? "text-emerald-400"
                      : "text-rose-400"
                  }
                >
                  {health?.redis || "..."}
                </span>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-x-hidden">
        <div className="mx-auto max-w-7xl px-6 py-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
