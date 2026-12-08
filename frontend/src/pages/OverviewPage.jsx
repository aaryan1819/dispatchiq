import { useEffect, useState } from "react";
import {
  Activity,
  AlertOctagon,
  CheckCircle2,
  Pause,
  Play,
  RefreshCw,
  Send,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api/client";
import { ChannelBadge } from "../components/ChannelBadge";
import { NotificationDrawer } from "../components/NotificationDrawer";
import { StatusBadge } from "../components/StatusBadge";

function KpiCard({ title, value, subtitle, icon: Icon, accent }) {
  const accentStyles = {
    sky: "border-sky-500/20 bg-sky-500/10 text-sky-400",
    emerald: "border-emerald-500/20 bg-emerald-500/10 text-emerald-400",
    amber: "border-amber-500/20 bg-amber-500/10 text-amber-400",
    rose: "border-rose-500/20 bg-rose-500/10 text-rose-400",
  };

  return (
    <div className="telemetry-panel p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            {title}
          </p>
          <p className="mt-2 font-mono text-3xl font-bold tracking-tight text-white">
            {value}
          </p>
          <p className="mt-1.5 text-xs text-slate-400">{subtitle}</p>
        </div>
        <div className={`rounded-xl border p-2.5 ${accentStyles[accent]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

export function OverviewPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isLive, setIsLive] = useState(true);
  const [selectedNotification, setSelectedNotification] = useState(null);
  const [retryingId, setRetryingId] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchStats = async () => {
    try {
      const data = await api.getStats();
      setStats(data);
      setLastUpdated(new Date());
    } catch (err) {
      console.error("Failed to load stats:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  useEffect(() => {
    if (!isLive) return;
    const interval = setInterval(fetchStats, 2000);
    return () => clearInterval(interval);
  }, [isLive]);

  const handleRetry = async (id) => {
    setRetryingId(id);
    try {
      const updated = await api.retryNotification(id);
      setSelectedNotification(updated);
      await fetchStats();
    } catch (err) {
      console.error(err);
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Telemetry Overview
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Real-time distributed ingestion, Celery worker throughput, and retry pipeline observability
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {lastUpdated && (
            <span className="font-mono text-xs text-slate-500">
              Synced {lastUpdated.toLocaleTimeString()}
            </span>
          )}
          <button
            onClick={() => setIsLive((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              isLive
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-slate-700 bg-obsidian-800 text-slate-300"
            }`}
          >
            {isLive ? (
              <>
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                Live 2s Polling
                <Pause className="ml-1 h-3 w-3 opacity-75" />
              </>
            ) : (
              <>
                <Play className="h-3 w-3" />
                Resume Live
              </>
            )}
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          title="Total Dispatched"
          value={loading ? "—" : stats?.total_sent ?? 0}
          subtitle={`${stats?.delivered_count ?? 0} delivered across all channels`}
          icon={Send}
          accent="sky"
        />
        <KpiCard
          title="Delivery Rate"
          value={loading ? "—" : `${stats?.delivery_success_rate ?? 100}%`}
          subtitle="Settled delivery success ratio"
          icon={CheckCircle2}
          accent="emerald"
        />
        <KpiCard
          title="Active / Retrying Queue"
          value={loading ? "—" : stats?.active_queue_count ?? 0}
          subtitle={`${stats?.queued_count ?? 0} queued · ${stats?.processing_count ?? 0} active · ${stats?.retrying_count ?? 0} retrying`}
          icon={RefreshCw}
          accent="amber"
        />
        <KpiCard
          title="Failed (Dead-Letter)"
          value={loading ? "—" : stats?.failed_count ?? 0}
          subtitle="Exhausted exponential backoff retries"
          icon={AlertOctagon}
          accent="rose"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="telemetry-panel p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Notification Volume (30m Window)
              </h2>
              <p className="text-xs text-slate-400">
                2-minute telemetry buckets by pipeline outcome
              </p>
            </div>
            <span className="rounded border border-slate-800 bg-obsidian-950 px-2 py-0.5 font-mono text-[11px] text-sky-400">
              UTC
            </span>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={stats?.time_series || []}
                margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="gradDelivered" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradRetrying" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="gradFailed" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  dataKey="timestamp"
                  stroke="#64748b"
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  stroke="#64748b"
                  tick={{ fontSize: 11 }}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0b111d",
                    borderColor: "#1e2c47",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Area
                  type="monotone"
                  dataKey="delivered"
                  name="Delivered"
                  stroke="#10b981"
                  strokeWidth={2}
                  fill="url(#gradDelivered)"
                />
                <Area
                  type="monotone"
                  dataKey="retrying"
                  name="Retrying"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  fill="url(#gradRetrying)"
                />
                <Area
                  type="monotone"
                  dataKey="failed"
                  name="Failed"
                  stroke="#f43f5e"
                  strokeWidth={2}
                  fill="url(#gradFailed)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="telemetry-panel p-5 lg:col-span-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-white">
              Delivery Status by Channel
            </h2>
            <p className="text-xs text-slate-400">
              Breakdown across Email, SMS, and Push workers
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={stats?.channel_breakdown || []}
                margin={{ top: 10, right: 10, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  dataKey="channel"
                  stroke="#64748b"
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  stroke="#64748b"
                  tick={{ fontSize: 11 }}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0b111d",
                    borderColor: "#1e2c47",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Legend wrapperStyle={{ fontSize: "12px" }} />
                <Bar
                  dataKey="delivered"
                  name="Delivered"
                  stackId="a"
                  fill="#10b981"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="retrying"
                  name="Retrying"
                  stackId="a"
                  fill="#f59e0b"
                />
                <Bar
                  dataKey="queued"
                  name="Queued"
                  stackId="a"
                  fill="#38bdf8"
                />
                <Bar
                  dataKey="failed"
                  name="Failed"
                  stackId="a"
                  fill="#f43f5e"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Live Activity Feed */}
      <div className="telemetry-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-white">
              Live Pipeline Activity Feed
            </h2>
          </div>
          <span className="font-mono text-xs text-slate-500">
            Click any event to inspect payload & trace
          </span>
        </div>

        <div className="divide-y divide-slate-800/60">
          {(stats?.recent_activity || []).length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No notifications recorded yet.
            </div>
          ) : (
            (stats?.recent_activity || []).map((item) => (
              <button
                key={item.id}
                onClick={() => setSelectedNotification(item)}
                className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-3 text-left transition hover:bg-obsidian-800/60"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <ChannelBadge channel={item.channel} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-mono text-xs font-medium text-slate-200">
                        {item.recipient}
                      </span>
                      <span className="hidden font-mono text-[11px] text-slate-500 sm:inline">
                        ({item.idempotency_key})
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-400">
                      {item.rendered_content}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <StatusBadge
                    status={item.status}
                    retryCount={item.retry_count}
                    maxRetries={item.max_retries}
                    compact
                  />
                  <span className="w-20 text-right font-mono text-[11px] text-slate-500">
                    {new Date(item.updated_at).toLocaleTimeString()}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      <NotificationDrawer
        notification={selectedNotification}
        onClose={() => setSelectedNotification(null)}
        onRetry={handleRetry}
        retryingId={retryingId}
      />
    </div>
  );
}
