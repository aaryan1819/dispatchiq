import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BellRing,
  CheckCircle2,
  CopyCheck,
  Flame,
  Mail,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { api } from "../api/client";
import { ChannelBadge } from "../components/ChannelBadge";
import { StatusBadge } from "../components/StatusBadge";

function makeIdempotencyKey(prefix = "demo") {
  const rand = Math.random().toString(36).substring(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

const CHANNEL_META = {
  EMAIL: {
    label: "Email Provider",
    subtitle: "SMTP / SendGrid Adapter",
    icon: Mail,
  },
  SMS: {
    label: "SMS Gateway",
    subtitle: "Twilio / Carrier Relay",
    icon: MessageSquare,
  },
  PUSH: {
    label: "Push Service",
    subtitle: "FCM / APNs Dispatcher",
    icon: BellRing,
  },
};

export function SimulatorPage() {
  const [templates, setTemplates] = useState([]);
  const [chaosConfigs, setChaosConfigs] = useState([]);
  const [recentEvents, setRecentEvents] = useState([]);
  const [stats, setStats] = useState(null);

  // Single dispatch state
  const [channel, setChannel] = useState("SMS");
  const [recipient, setRecipient] = useState("+919876543210");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [variables, setVariables] = useState({ otp: "482910", minutes: "5" });
  const [customMessage, setCustomMessage] = useState(
    "DispatchIQ alert: Your OTP is 482910."
  );
  const [customSubject, setCustomSubject] = useState("DispatchIQ Alert");
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    makeIdempotencyKey("otp")
  );
  const [dispatching, setDispatching] = useState(false);
  const [singleResult, setSingleResult] = useState(null);
  const [singleError, setSingleError] = useState(null);

  // Bulk burst state
  const [bursting, setBursting] = useState(false);
  const [burstResult, setBurstResult] = useState(null);

  // Chaos toggle loading
  const [togglingChannel, setTogglingChannel] = useState(null);

  const loadSimulatorState = useCallback(async () => {
    try {
      const [chaos, statData] = await Promise.all([
        api.getChaosConfigs(),
        api.getStats(),
      ]);
      setChaosConfigs(chaos);
      setStats(statData);
      setRecentEvents(statData.recent_activity || []);
    } catch (err) {
      console.error("Simulator sync error:", err);
    }
  }, []);

  useEffect(() => {
    api
      .listTemplates()
      .then((list) => {
        setTemplates(list);
        const otpTmpl = list.find((t) => t.name === "otp_verification");
        if (otpTmpl) {
          setSelectedTemplateId(otpTmpl.id);
          setChannel(otpTmpl.channel);
        }
      })
      .catch(console.error);

    loadSimulatorState();
  }, [loadSimulatorState]);

  useEffect(() => {
    const timer = setInterval(loadSimulatorState, 1500);
    return () => clearInterval(timer);
  }, [loadSimulatorState]);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) || null,
    [templates, selectedTemplateId]
  );

  const applyPreset = (presetName) => {
    setSingleResult(null);
    setSingleError(null);
    if (presetName === "raw") {
      setSelectedTemplateId("");
      setChannel("EMAIL");
      setRecipient("devops@dispatchiq.io");
      setCustomSubject("System Health Alert");
      setCustomMessage("Worker cluster scaled to 4 concurrent Celery nodes.");
      setIdempotencyKey(makeIdempotencyKey("raw"));
      return;
    }

    const found = templates.find((t) => t.name === presetName);
    if (!found) return;
    setSelectedTemplateId(found.id);
    setChannel(found.channel);
    setIdempotencyKey(makeIdempotencyKey(presetName.split("_")[0]));

    if (presetName === "otp_verification") {
      setRecipient("+919876543210");
      setVariables({
        otp: String(Math.floor(100000 + Math.random() * 900000)),
        minutes: "5",
      });
    } else if (presetName === "payment_receipt") {
      setRecipient("ananya.sharma@example.com");
      setVariables({
        name: "Ananya",
        amount: "$49.00",
        plan: "DispatchIQ Pro",
        transaction_id: `TXN-${Math.floor(10000 + Math.random() * 89999)}`,
      });
    } else if (presetName === "security_alert") {
      setRecipient("rohan.verma@example.com");
      setVariables({
        name: "Rohan",
        location: "Bengaluru, IN",
        device: "Chrome on Windows 11",
      });
    } else if (presetName === "promo_blast") {
      setRecipient("device-token-ios-8812a");
      setVariables({
        title: "Flash Cloud Credits",
        name: "Priya",
        offer_text: "Claim 25% off worker clusters today.",
        promo_code: "IQFLASH25",
      });
    }
  };

  const sendSingle = async () => {
    setDispatching(true);
    setSingleError(null);
    try {
      const payload = {
        idempotency_key: idempotencyKey.trim(),
        channel,
        recipient: recipient.trim(),
        ...(selectedTemplateId
          ? { template_id: selectedTemplateId, variables }
          : { subject: customSubject, message: customMessage }),
      };
      const res = await api.dispatchNotification(payload);
      setSingleResult(res);
      await loadSimulatorState();
    } catch (err) {
      setSingleError(err.message);
    } finally {
      setDispatching(false);
    }
  };

  const handleBulkBurst = async () => {
    setBursting(true);
    setBurstResult(null);
    try {
      const batchId = Date.now().toString(36);
      const channels = ["EMAIL", "SMS", "PUSH"];
      const batch = Array.from({ length: 50 }, (_, idx) => {
        const ch = channels[idx % 3];
        const recip =
          ch === "EMAIL"
            ? `loadtest.${idx + 1}@example.com`
            : ch === "SMS"
              ? `+9198000${String(10000 + idx)}`
              : `fcm-device-${batchId}-${idx + 1}`;
        return {
          idempotency_key: `burst-${batchId}-${idx + 1}`,
          channel: ch,
          recipient: recip,
          subject: ch === "SMS" ? null : `Load Burst #${idx + 1}`,
          message: `DispatchIQ async burst job #${idx + 1}/50 (batch ${batchId})`,
        };
      });

      const res = await api.dispatchBulkNotifications(batch);
      setBurstResult(res);
      await loadSimulatorState();
    } catch (err) {
      setSingleError(err.message);
    } finally {
      setBursting(false);
    }
  };

  const handleChaosToggle = async (ch, patch) => {
    setTogglingChannel(ch);
    try {
      await api.toggleChaos({ channel: ch, ...patch });
      await loadSimulatorState();
    } catch (err) {
      console.error("Chaos toggle failed:", err);
    } finally {
      setTogglingChannel(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-mono text-amber-300">
            <Sparkles className="h-3 w-3" />
            Live Showcase Controls
          </div>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white">
            Interactive Demo & Chaos Simulator
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Demonstrate PostgreSQL idempotency, non-blocking bulk ingestion, and Celery exponential backoff recovery live
          </p>
        </div>

        {stats && (
          <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-obsidian-900 px-4 py-2.5 text-xs font-mono">
            <span className="text-slate-400">
              Active Queue:{" "}
              <strong className="text-amber-300">{stats.active_queue_count}</strong>
            </span>
            <span className="text-slate-700">|</span>
            <span className="text-slate-400">
              Delivered:{" "}
              <strong className="text-emerald-400">{stats.delivered_count}</strong>
            </span>
            <span className="text-slate-700">|</span>
            <span className="text-slate-400">
              Failed:{" "}
              <strong className="text-rose-400">{stats.failed_count}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Top Row: Single Dispatch + Bulk Burst & Chaos */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Single Dispatch + Idempotency Proof */}
        <div className="telemetry-panel space-y-4 p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Send className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-semibold text-white">
                Single Dispatch & Idempotency Guard
              </h2>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: "otp_verification", label: "OTP SMS" },
                { key: "payment_receipt", label: "Receipt Email" },
                { key: "security_alert", label: "Security Email" },
                { key: "raw", label: "Custom" },
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPreset(p.key)}
                  className="rounded-md border border-slate-800 bg-obsidian-950 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:border-sky-500/40 hover:text-sky-300"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-slate-400">Channel</label>
              <select
                value={channel}
                onChange={(e) => {
                  setChannel(e.target.value);
                  setSelectedTemplateId("");
                }}
                className="w-full rounded-lg border border-slate-800 bg-obsidian-950 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
              >
                <option value="EMAIL">EMAIL</option>
                <option value="SMS">SMS</option>
                <option value="PUSH">PUSH</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-slate-400">Recipient</label>
              <input
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                className="w-full rounded-lg border border-slate-800 bg-obsidian-950 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              Template (Optional)
            </label>
            <select
              value={selectedTemplateId}
              onChange={(e) => {
                const tid = e.target.value;
                setSelectedTemplateId(tid);
                const found = templates.find((t) => t.id === tid);
                if (found) {
                  setChannel(found.channel);
                  const nextVars = {};
                  (found.variables || []).forEach((v) => {
                    nextVars[v] = variables[v] || `sample_${v}`;
                  });
                  setVariables(nextVars);
                }
              }}
              className="w-full rounded-lg border border-slate-800 bg-obsidian-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
            >
              <option value="">-- Custom Raw Message --</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  [{t.channel}] {t.name}
                </option>
              ))}
            </select>
          </div>

          {activeTemplate ? (
            <div className="rounded-lg border border-slate-800/90 bg-obsidian-950/70 p-3 space-y-2.5">
              <p className="font-mono text-[11px] text-slate-400">
                Template Variables ({activeTemplate.name})
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(activeTemplate.variables || []).map((v) => (
                  <div key={v}>
                    <label className="mb-0.5 block font-mono text-[11px] text-sky-400">
                      {`{{${v}}}`}
                    </label>
                    <input
                      type="text"
                      value={variables[v] ?? ""}
                      onChange={(e) =>
                        setVariables({ ...variables, [v]: e.target.value })
                      }
                      className="w-full rounded border border-slate-800 bg-obsidian-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {channel !== "SMS" && (
                <input
                  type="text"
                  value={customSubject}
                  onChange={(e) => setCustomSubject(e.target.value)}
                  placeholder="Subject / Title"
                  className="w-full rounded-lg border border-slate-800 bg-obsidian-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                />
              )}
              <textarea
                rows={2}
                value={customMessage}
                onChange={(e) => setCustomMessage(e.target.value)}
                placeholder="Enter message body..."
                className="w-full rounded-lg border border-slate-800 bg-obsidian-950 p-3 text-xs text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}

          {/* Idempotency key input */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs text-slate-400">
                Idempotency Key
              </label>
              <button
                type="button"
                onClick={() => {
                  setIdempotencyKey(makeIdempotencyKey("demo"));
                  setSingleResult(null);
                }}
                className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300"
              >
                <RefreshCw className="h-3 w-3" /> Generate New Key
              </button>
            </div>
            <input
              type="text"
              value={idempotencyKey}
              onChange={(e) => setIdempotencyKey(e.target.value)}
              className="w-full rounded-lg border border-slate-800 bg-obsidian-950 px-3 py-2 font-mono text-xs text-sky-300 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={dispatching}
              onClick={sendSingle}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send Notification
            </button>

            <button
              type="button"
              disabled={dispatching}
              onClick={sendSingle}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:opacity-50"
            >
              <CopyCheck className="h-3.5 w-3.5" />
              Send Duplicate Request
            </button>
          </div>

          {singleError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
              {singleError}
            </div>
          )}

          {singleResult && (
            <div
              className={`rounded-xl border p-3.5 text-xs ${
                singleResult.data.duplicate_prevented
                  ? "border-amber-500/50 bg-amber-500/10 text-amber-200"
                  : "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold">
                  {singleResult.data.duplicate_prevented ? (
                    <>
                      <AlertTriangle className="h-4 w-4 text-amber-400" />
                      Duplicate Blocked by PostgreSQL! (HTTP {singleResult.status} OK)
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      Queued to Redis & Celery (HTTP {singleResult.status} Accepted)
                    </>
                  )}
                </span>
                <span className="rounded bg-black/30 px-2 py-0.5 font-mono text-[11px]">
                  {singleResult.durationMs} ms · duplicate_prevented:{" "}
                  {String(singleResult.data.duplicate_prevented)}
                </span>
              </div>
              <p className="mt-1.5 font-mono text-[11px] opacity-90">
                Notification ID: {singleResult.data.id} · Key:{" "}
                {singleResult.data.idempotency_key}
              </p>
            </div>
          )}
        </div>

        {/* Right Column: Bulk Burst + Chaos Toggles */}
        <div className="space-y-6 lg:col-span-5">
          {/* Bulk Load Burst */}
          <div className="telemetry-panel space-y-3 p-5">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-400" />
              <h2 className="text-sm font-semibold text-white">
                Non-Blocking Bulk Load Burst
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              Dispatches 50 mixed-channel notifications in a single API call. FastAPI commits to PostgreSQL, pushes 50 jobs to Redis, and returns{" "}
              <code className="font-mono text-sky-300">202 Accepted</code> immediately while Celery workers drain the queue asynchronously.
            </p>

            <button
              type="button"
              disabled={bursting}
              onClick={handleBulkBurst}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/15 transition hover:brightness-110 disabled:opacity-50"
            >
              <Flame className={`h-4 w-4 ${bursting ? "animate-bounce" : ""}`} />
              {bursting ? "Ingesting 50 Jobs..." : "Burst 50 Notifications"}
            </button>

            {burstResult && (
              <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-xs text-sky-200">
                <div className="flex items-center justify-between font-mono">
                  <span>HTTP {burstResult.status} Accepted</span>
                  <span className="font-bold text-sky-300">
                    {burstResult.durationMs} ms
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-sky-200/90">
                  Ingested {burstResult.data.queued_count} jobs into Celery queue (
                  {burstResult.data.duplicates_prevented} duplicates skipped).
                </p>
              </div>
            )}
          </div>

          {/* Chaos / Outage Toggles */}
          <div className="telemetry-panel space-y-3 p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-rose-400" />
                <h2 className="text-sm font-semibold text-white">
                  Provider Chaos & Outage Toggles
                </h2>
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                Backoff: 2s → 4s → 8s
              </span>
            </div>

            <div className="space-y-2.5">
              {chaosConfigs.map((cfg) => {
                const meta = CHANNEL_META[cfg.channel];
                const Icon = meta.icon;
                const isBusy = togglingChannel === cfg.channel;
                return (
                  <div
                    key={cfg.channel}
                    className={`rounded-xl border p-3 transition ${
                      cfg.is_outage
                        ? "border-rose-500/50 bg-rose-500/10"
                        : "border-slate-800 bg-obsidian-950/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`rounded-lg p-2 ${
                            cfg.is_outage
                              ? "bg-rose-500/20 text-rose-300"
                              : "bg-emerald-500/15 text-emerald-400"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-white">
                            {meta.label}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {meta.subtitle}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          handleChaosToggle(cfg.channel, {
                            is_outage: !cfg.is_outage,
                          })
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition ${
                          cfg.is_outage
                            ? "border-rose-400/50 bg-rose-500 text-white hover:bg-rose-400"
                            : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                        }`}
                      >
                        {cfg.is_outage ? (
                          <>
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Simulated Outage
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="h-3.5 w-3.5" />
                            Healthy
                          </>
                        )}
                      </button>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/70 pt-2 text-[11px]">
                      <span className="text-slate-400">Artificial Latency:</span>
                      <div className="flex gap-1">
                        {[0, 500, 1500].map((ms) => (
                          <button
                            key={ms}
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleChaosToggle(cfg.channel, {
                                artificial_latency_ms: ms,
                              })
                            }
                            className={`rounded px-2 py-0.5 font-mono transition ${
                              cfg.artificial_latency_ms === ms
                                ? "bg-sky-500/25 text-sky-300 border border-sky-500/40"
                                : "bg-obsidian-900 text-slate-400 hover:text-slate-200"
                            }`}
                          >
                            {ms}ms
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Live Transition Stream */}
      <div className="telemetry-panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white">
              Live Worker Execution Stream (Auto-syncing every 1.5s)
            </h2>
          </div>
          <span className="font-mono text-[11px] text-slate-400">
            Watch QUEUED → PROCESSING → RETRYING → DELIVERED / FAILED
          </span>
        </div>
        <div className="divide-y divide-slate-800/60">
          {recentEvents.slice(0, 10).map((ev) => (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-xs"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <ChannelBadge channel={ev.channel} />
                <span className="font-mono text-slate-200">{ev.recipient}</span>
                <span className="hidden truncate font-mono text-[11px] text-slate-500 md:inline">
                  {ev.idempotency_key}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge
                  status={ev.status}
                  retryCount={ev.retry_count}
                  maxRetries={ev.max_retries}
                  compact
                />
                <span className="w-20 text-right font-mono text-[11px] text-slate-500">
                  {new Date(ev.updated_at).toLocaleTimeString()}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
