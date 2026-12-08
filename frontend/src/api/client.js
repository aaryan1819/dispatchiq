const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api/v1";

async function request(path, options = {}) {
  const startedAt = performance.now();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });
  const durationMs = Math.round(performance.now() - startedAt);

  if (res.status === 204) {
    return { data: null, status: 204, durationMs };
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const detail =
      data?.detail ||
      (Array.isArray(data?.detail) ? data.detail.map((d) => d.msg).join(", ") : null) ||
      `Request failed with status ${res.status}`;
    const err = new Error(
      typeof detail === "string" ? detail : JSON.stringify(detail)
    );
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return { data, status: res.status, durationMs };
}

export const api = {
  async getHealth() {
    const res = await fetch("/health");
    if (!res.ok) throw new Error("Health check failed");
    return res.json();
  },

  async getStats() {
    const { data } = await request("/stats");
    return data;
  },

  async listNotifications(params = {}) {
    const qs = new URLSearchParams();
    if (params.status && params.status !== "ALL") qs.set("status", params.status);
    if (params.channel && params.channel !== "ALL") qs.set("channel", params.channel);
    if (params.search) qs.set("search", params.search);
    if (params.page) qs.set("page", String(params.page));
    if (params.page_size) qs.set("page_size", String(params.page_size));
    const query = qs.toString();
    const { data } = await request(`/notifications${query ? `?${query}` : ""}`);
    return data;
  },

  async dispatchNotification(payload) {
    return request("/notifications", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async dispatchBulkNotifications(notifications) {
    return request("/notifications/bulk", {
      method: "POST",
      body: JSON.stringify({ notifications }),
    });
  },

  async retryNotification(id) {
    const { data } = await request(`/notifications/${id}/retry`, {
      method: "POST",
    });
    return data;
  },

  async listTemplates(channel) {
    const qs = channel && channel !== "ALL" ? `?channel=${channel}` : "";
    const { data } = await request(`/templates${qs}`);
    return data;
  },

  async createTemplate(payload) {
    const { data } = await request("/templates", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return data;
  },

  async updateTemplate(id, payload) {
    const { data } = await request(`/templates/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    return data;
  },

  async deleteTemplate(id) {
    await request(`/templates/${id}`, {
      method: "DELETE",
    });
  },

  async getChaosConfigs() {
    const { data } = await request("/chaos");
    return data;
  },

  async toggleChaos(payload) {
    const { data } = await request("/chaos/toggle", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return data;
  },
};
