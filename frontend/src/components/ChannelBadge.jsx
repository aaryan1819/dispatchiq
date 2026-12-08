import { BellRing, Mail, MessageSquare } from "lucide-react";

const CHANNEL_STYLES = {
  EMAIL: {
    bg: "bg-sky-500/10 text-sky-300 border-sky-500/25",
    icon: Mail,
    label: "EMAIL",
  },
  SMS: {
    bg: "bg-violet-500/10 text-violet-300 border-violet-500/25",
    icon: MessageSquare,
    label: "SMS",
  },
  PUSH: {
    bg: "bg-teal-500/10 text-teal-300 border-teal-500/25",
    icon: BellRing,
    label: "PUSH",
  },
};

export function ChannelBadge({ channel }) {
  const cfg = CHANNEL_STYLES[channel] || CHANNEL_STYLES.EMAIL;
  const Icon = cfg.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-mono font-medium ${cfg.bg}`}
    >
      <Icon className="h-3 w-3" />
      <span>{cfg.label}</span>
    </span>
  );
}
