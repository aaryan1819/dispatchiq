import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
} from "lucide-react";
import { api } from "../api/client";
import { ChannelBadge } from "../components/ChannelBadge";
import { NotificationDrawer } from "../components/NotificationDrawer";
import { StatusBadge } from "../components/StatusBadge";

const STATUS_TABS = ["ALL", "DELIVERED", "RETRYING", "FAILED", "QUEUED", "PROCESSING"];
const CHANNEL_FILTERS = ["ALL", "EMAIL", "SMS", "PUSH"];

export function QueuePage() {
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [channelFilter, setChannelFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: 15,
    total_pages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [retryingId, setRetryingId] = useState(null);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await api.listNotifications({
        status: statusFilter,
        channel: channelFilter,
        search: search.trim() || undefined,
        page,
        page_size: 15,
      });
      setData(res);
    } catch (err) {
      console.error("Failed to load queue:", err);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, channelFilter, search, page]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    const timer = setInterval(loadNotifications, 3000);
    return () => clearInterval(timer);
  }, [loadNotifications]);

  const handleRetry = async (id, e) => {
    if (e) e.stopPropagation();
    setRetryingId(id);
    try {
      const updated = await api.retryNotification(id);
      if (selected?.id === id) setSelected(updated);
      await loadNotifications();
    } catch (err) {
      console.error("Manual retry failed:", err);
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Notification Queue & Dead-Letter Inspector
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Inspect payloads, idempotency keys, retry error traces, and manually re-drive failed jobs
          </p>
        </div>

        <button
          onClick={loadNotifications}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-obsidian-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-obsidian-700"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="telemetry-panel space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab}
                onClick={() => {
                  setStatusFilter(tab);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 font-mono text-xs font-medium transition ${
                  statusFilter === tab
                    ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                    : "border border-slate-800 bg-obsidian-950 text-slate-400 hover:text-slate-200"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border border-slate-800 bg-obsidian-950 p-0.5">
              {CHANNEL_FILTERS.map((ch) => (
                <button
                  key={ch}
                  onClick={() => {
                    setChannelFilter(ch);
                    setPage(1);
                  }}
                  className={`rounded-md px-2.5 py-1 font-mono text-xs transition ${
                    channelFilter === ch
                      ? "bg-obsidian-800 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search recipient or key..."
                className="w-56 rounded-lg border border-slate-800 bg-obsidian-950 py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="telemetry-panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-obsidian-950/70 font-mono uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Channel</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Idempotency Key</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Retries</th>
                <th className="px-4 py-3">Updated</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {loading && data.items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    Loading notifications...
                  </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No notifications match the selected filters.
                  </td>
                </tr>
              ) : (
                data.items.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelected(item)}
                    className="cursor-pointer transition hover:bg-obsidian-800/60"
                  >
                    <td className="px-4 py-3">
                      <ChannelBadge channel={item.channel} />
                    </td>
                    <td className="max-w-[200px] truncate px-4 py-3 font-mono text-slate-200">
                      {item.recipient}
                    </td>
                    <td className="max-w-[220px] truncate px-4 py-3 font-mono text-slate-400">
                      {item.idempotency_key}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={item.status}
                        retryCount={item.retry_count}
                        maxRetries={item.max_retries}
                        compact
                      />
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">
                      {item.retry_count} / {item.max_retries}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-400">
                      {new Date(item.updated_at).toLocaleTimeString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {item.status === "FAILED" ? (
                        <button
                          onClick={(e) => handleRetry(item.id, e)}
                          disabled={retryingId === item.id}
                          className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${
                              retryingId === item.id ? "animate-spin" : ""
                            }`}
                          />
                          Retry Now
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-500">Inspect</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-800 bg-obsidian-950/60 px-4 py-3 text-xs text-slate-400">
          <span>
            Showing page <strong className="text-slate-200">{data.page}</strong> of{" "}
            <strong className="text-slate-200">{data.total_pages}</strong> ({data.total}{" "}
            total records)
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-obsidian-900 px-2.5 py-1 text-slate-300 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
              disabled={page >= data.total_pages}
              className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-obsidian-900 px-2.5 py-1 text-slate-300 disabled:opacity-40"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <NotificationDrawer
        notification={selected}
        onClose={() => setSelected(null)}
        onRetry={(id) => handleRetry(id)}
        retryingId={retryingId}
      />
    </div>
  );
}
