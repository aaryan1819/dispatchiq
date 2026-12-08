import {
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";

const STATUS_STYLES = {
  DELIVERED: {
    bg: "bg-emerald-500/10 text-emerald-400 border-emerald-500/30",
    dot: "bg-emerald-400",
    icon: CheckCircle2,
  },
  QUEUED: {
    bg: "bg-sky-500/10 text-sky-400 border-sky-500/30",
    dot: "bg-sky-400",
    icon: Clock,
  },
  PROCESSING: {
    bg: "bg-indigo-500/10 text-indigo-400 border-indigo-500/30",
    dot: "bg-indigo-400 animate-pulse",
    icon: Loader2,
  },
  RETRYING: {
    bg: "bg-amber-500/10 text-amber-400 border-amber-500/30",
    dot: "bg-amber-400 animate-ping",
    icon: RefreshCw,
  },
  FAILED: {
    bg: "bg-rose-500/10 text-rose-400 border-rose-500/30",
    dot: "bg-rose-400",
    icon: XCircle,
  },
};

export function StatusBadge({ status, retryCount, maxRetries, compact = false }) {
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.QUEUED;
  const Icon = cfg.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-mono font-medium ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs"
      } ${cfg.bg}`}
    >
      <Icon
        className={`h-3 w-3 ${status === "PROCESSING" || status === "RETRYING" ? "animate-spin" : ""}`}
      />
      <span>{status}</span>
      {status === "RETRYING" && retryCount !== undefined && (
        <span className="opacity-80">
          ({retryCount}/{maxRetries ?? 3})
        </span>
      )}
    </span>
  );
}
