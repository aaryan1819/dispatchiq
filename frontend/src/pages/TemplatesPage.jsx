import { useEffect, useMemo, useState } from "react";
import {
  Eye,
  FileCode2,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { api } from "../api/client";
import { ChannelBadge } from "../components/ChannelBadge";

const VAR_REGEX = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

function extractVars(text) {
  if (!text) return [];
  const matches = [...text.matchAll(VAR_REGEX)].map((m) => m[1]);
  return [...new Set(matches)];
}

function renderTemplate(text, values) {
  if (!text) return "";
  return text.replace(VAR_REGEX, (full, key) =>
    values[key] !== undefined && values[key] !== "" ? values[key] : full
  );
}

const DEFAULT_SAMPLES = {
  name: "Aarav",
  otp: "482910",
  minutes: "5",
  amount: "$49.00",
  plan: "DispatchIQ Pro",
  transaction_id: "TXN-90421",
  location: "Bengaluru, IN",
  device: "Chrome on Windows 11",
  title: "Flash Upgrade",
  offer_text: "Get 25% off worker clusters today.",
  promo_code: "IQ25",
};

export function TemplatesPage() {
  const [templates, setTemplates] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [form, setForm] = useState({
    name: "",
    channel: "EMAIL",
    subject: "",
    body: "Hello {{name}}, your verification code is {{otp}}.",
  });
  const [sampleValues, setSampleValues] = useState(DEFAULT_SAMPLES);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  const loadTemplates = async () => {
    try {
      const list = await api.listTemplates();
      setTemplates(list);
      if (!selectedId && list.length > 0 && form.name === "") {
        selectTemplate(list[0]);
      }
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    loadTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectTemplate = (tmpl) => {
    setSelectedId(tmpl.id);
    setForm({
      name: tmpl.name,
      channel: tmpl.channel,
      subject: tmpl.subject || "",
      body: tmpl.body,
    });
    setMessage(null);
    setError(null);
  };

  const startNew = () => {
    setSelectedId(null);
    setForm({
      name: "",
      channel: "EMAIL",
      subject: "Notification for {{name}}",
      body: "Hello {{name}}, your OTP is {{otp}}.",
    });
    setMessage(null);
    setError(null);
  };

  const detectedVars = useMemo(() => {
    return [...new Set([...extractVars(form.subject), ...extractVars(form.body)])];
  }, [form.subject, form.body]);

  const previewSubject = useMemo(
    () => renderTemplate(form.subject, sampleValues),
    [form.subject, sampleValues]
  );
  const previewBody = useMemo(
    () => renderTemplate(form.body, sampleValues),
    [form.body, sampleValues]
  );

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const payload = {
        name: form.name.trim(),
        channel: form.channel,
        subject: form.channel === "SMS" ? null : form.subject || null,
        body: form.body,
      };
      if (selectedId) {
        const updated = await api.updateTemplate(selectedId, payload);
        setMessage(`Updated template '${updated.name}'`);
      } else {
        const created = await api.createTemplate(payload);
        setSelectedId(created.id);
        setMessage(`Created template '${created.name}'`);
      }
      await loadTemplates();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    setError(null);
    setMessage(null);
    try {
      await api.deleteTemplate(id);
      if (selectedId === id) {
        startNew();
      }
      setMessage("Template deleted.");
      await loadTemplates();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Template Manager
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Author reusable notification templates with dynamic{" "}
            <code className="rounded bg-obsidian-800 px-1.5 py-0.5 font-mono text-xs text-sky-300">
              {"{{variable}}"}
            </code>{" "}
            substitution and live preview
          </p>
        </div>

        <button
          onClick={startNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
        >
          <Plus className="h-4 w-4" />
          New Template
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left List */}
        <div className="telemetry-panel overflow-hidden lg:col-span-4">
          <div className="border-b border-slate-800 px-4 py-3">
            <h2 className="text-xs font-mono uppercase tracking-wider text-slate-400">
              Saved Templates ({templates.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-800/70">
            {templates.map((t) => (
              <div
                key={t.id}
                onClick={() => selectTemplate(t)}
                className={`flex cursor-pointer items-start justify-between gap-2 p-4 transition ${
                  selectedId === t.id
                    ? "bg-sky-500/10 border-l-2 border-l-sky-400"
                    : "hover:bg-obsidian-800/60"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                    <span className="truncate font-mono text-sm font-medium text-white">
                      {t.name}
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs text-slate-400">
                    {t.body}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <ChannelBadge channel={t.channel} />
                    {(t.variables || []).map((v) => (
                      <span
                        key={v}
                        className="rounded bg-obsidian-950 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 border border-slate-800"
                      >
                        {`{{${v}}}`}
                      </span>
                    ))}
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(t.id);
                  }}
                  title="Delete template"
                  className="rounded p-1 text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Right Editor & Live Preview */}
        <div className="space-y-5 lg:col-span-8">
          <form onSubmit={handleSave} className="telemetry-panel space-y-4 p-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-semibold text-white">
                {selectedId ? "Edit Template" : "Create New Template"}
              </h2>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "Saving..." : selectedId ? "Update Template" : "Create Template"}
              </button>
            </div>

            {message && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                {message}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Template Slug / Name
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. otp_verification"
                  className="w-full rounded-lg border border-slate-800 bg-obsidian-950 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  Delivery Channel
                </label>
                <select
                  value={form.channel}
                  onChange={(e) => setForm({ ...form, channel: e.target.value })}
                  className="w-full rounded-lg border border-slate-800 bg-obsidian-950 px-3 py-2 font-mono text-xs text-white focus:border-sky-500 focus:outline-none"
                >
                  <option value="EMAIL">EMAIL</option>
                  <option value="SMS">SMS</option>
                  <option value="PUSH">PUSH</option>
                </select>
              </div>
            </div>

            {form.channel !== "SMS" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">
                  {form.channel === "PUSH" ? "Notification Title" : "Email Subject"}
                </label>
                <input
                  type="text"
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  placeholder="e.g. Security Alert for {{name}}"
                  className="w-full rounded-lg border border-slate-800 bg-obsidian-950 px-3 py-2 text-xs text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-400">
                Template Body (use {"{{variable}}"} syntax)
              </label>
              <textarea
                rows={4}
                required
                value={form.body}
                onChange={(e) => setForm({ ...form, body: e.target.value })}
                className="w-full rounded-lg border border-slate-800 bg-obsidian-950 p-3 font-mono text-xs leading-relaxed text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>
          </form>

          {/* Live Variable Preview */}
          <div className="telemetry-panel space-y-4 p-5">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <Eye className="h-4 w-4 text-sky-400" />
              <h3 className="text-sm font-semibold text-white">
                Live Variable Substitution Preview
              </h3>
            </div>

            {detectedVars.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {detectedVars.map((v) => (
                  <div key={v}>
                    <label className="mb-1 block font-mono text-[11px] text-sky-400">
                      {`{{${v}}}`}
                    </label>
                    <input
                      type="text"
                      value={sampleValues[v] ?? ""}
                      onChange={(e) =>
                        setSampleValues({ ...sampleValues, [v]: e.target.value })
                      }
                      placeholder={`Value for ${v}`}
                      className="w-full rounded-lg border border-slate-800 bg-obsidian-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-slate-800 bg-obsidian-950 p-4">
              <div className="mb-2 flex items-center justify-between">
                <ChannelBadge channel={form.channel} />
                <span className="font-mono text-[11px] text-slate-500">
                  Rendered Output
                </span>
              </div>
              {form.channel !== "SMS" && previewSubject && (
                <p className="mb-1.5 text-xs font-semibold text-slate-200">
                  {previewSubject}
                </p>
              )}
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-300">
                {previewBody || "Start typing a template body above..."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
