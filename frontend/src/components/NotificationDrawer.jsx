import {
  AlertTriangle,
  Copy,
  Check,
  RefreshCw,
  X,
} from "lucide-react";
import { useState } from "react";
import { ChannelBadge } from "./ChannelBadge";
import { StatusBadge } from "./StatusBadge";

export function NotificationDrawer({ notification, onClose, onRetry, retryingId }) {
  const [copiedKey, setCopiedKey] = useState(false);

  if (!notification) return null;

  const copyIdempotency = async () => {
    try {
      await navigator.clipboard.writeText(notification.idempotency_key);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm">
      <div className="fixed inset-0" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-slate-800 bg-obsidian-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <p className="text-xs font-mono uppercase tracking-wider text-slate-400">
              Notification Inspector
            </p>
            <h2 className="mt-0.5 font-mono text-sm text-slate-100">
              {notification.id}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-800 bg-obsidian-800 p-1.5 text-slate-400 transition hover:border-slate-700 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-obsidian-950/70 p-4">
            <div className="flex items-center gap-2.5">
              <ChannelBadge channel={notification.channel} />
              <StatusBadge
                status={notification.status}
                retryCount={notification.retry_count}
                maxRetries={notification.max_retries}
              />
            </div>

            {notification.status === "FAILED" && onRetry && (
              <button
                onClick={() => onRetry(notification.id)}
                disabled={retryingId === notification.id}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    retryingId === notification.id ? "animate-spin" : ""
                  }`}
                />
                Retry Now
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg border border-slate-800/80 bg-obsidian-950/60 p-3">
              <p className="text-slate-500">Recipient</p>
              <p className="mt-1 break-all font-mono text-slate-200">
                {notification.recipient}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800/80 bg-obsidian-950/60 p-3">
              <p className="text-slate-500">Retry Budget</p>
              <p className="mt-1 font-mono text-slate-200">
                {notification.retry_count} / {notification.max_retries} attempts
              </p>
            </div>
            <div className="rounded-lg border border-slate-800/80 bg-obsidian-950/60 p-3">
              <p className="text-slate-500">Created At</p>
              <p className="mt-1 font-mono text-slate-300">
                {new Date(notification.created_at).toLocaleString()}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800/80 bg-obsidian-950/60 p-3">
              <p className="text-slate-500">Updated At</p>
              <p className="mt-1 font-mono text-slate-300">
                {new Date(notification.updated_at).toLocaleString()}
              </p>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-400">
                Idempotency Key (PostgreSQL Unique Index)
              </label>
              <button
                onClick={copyIdempotency}
                className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
              >
                {copiedKey ? (
                  <>
                    <Check className="h-3 w-3" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy
                  </>
                )}
              </button>
            </div>
            <div className="rounded-lg border border-slate-800 bg-obsidian-950 px-3 py-2 font-mono text-xs text-sky-300">
              {notification.idempotency_key}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-400">
              Rendered Message Content
            </label>
            {notification.payload?.subject && (
              <div className="mb-1.5 rounded-lg border border-slate-800 bg-obsidian-950 px-3 py-2 text-xs text-slate-300">
                <span className="font-semibold text-slate-500">Subject: </span>
                {notification.payload.subject}
              </div>
            )}
            <div className="rounded-lg border border-slate-800 bg-obsidian-950 p-3 text-sm leading-relaxed text-slate-200">
              {notification.rendered_content}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-400">
              JSON Payload (JSONB)
            </label>
            <pre className="max-h-48 overflow-auto rounded-lg border border-slate-800 bg-obsidian-950 p-3 font-mono text-xs text-emerald-300">
              {JSON.stringify(notification.payload, null, 2)}
            </pre>
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-400">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
              Retry & Error Trace
            </label>
            {notification.error_log ? (
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-rose-500/30 bg-rose-950/20 p-3 font-mono text-xs leading-relaxed text-rose-200">
                {notification.error_log}
              </pre>
            ) : (
              <div className="rounded-lg border border-slate-800 bg-obsidian-950 p-3 text-xs text-slate-500">
                No delivery errors recorded.
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
