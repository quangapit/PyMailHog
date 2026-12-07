import type {
  AppSettings,
  AuditLog,
  AuthResponse,
  Health,
  MessageDetail,
  MessageFilters,
  MessageSummary,
  Page,
  Relay,
  RelayInput,
  RelayResult,
  SendMailInput,
  SettingsUpdate,
  SmtpConfig,
  SmtpStatus,
  Stats,
  Timeseries,
  User,
  UserCreate,
  UserUpdate,
} from "../types";

export const API_BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");
export const ACCESS_TOKEN_KEY = "pymailhog_access_token";
export const REFRESH_TOKEN_KEY = "pymailhog_refresh_token";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getAccessToken(): string | null {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken(): string | null {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function setTokens(access: string, refresh: string) {
  localStorage.setItem(ACCESS_TOKEN_KEY, access);
  localStorage.setItem(REFRESH_TOKEN_KEY, refresh);
}

export function clearSession() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export function hasSession(): boolean {
  return Boolean(getAccessToken() || getRefreshToken());
}

export function expireSession() {
  clearSession();
  window.dispatchEvent(new Event("pymailhog:session-expired"));
}

async function refreshAccessToken(): Promise<boolean> {
  const refresh = getRefreshToken();
  if (!refresh) return false;
  try {
    const res = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refresh }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as AuthResponse;
    setTokens(data.access_token, data.refresh_token);
    return true;
  } catch {
    return false;
  }
}

let refreshInFlight: Promise<boolean> | null = null;

function ensureRefresh(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = refreshAccessToken().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

async function rawRequest(path: string, options: RequestOptions = {}, retry = true): Promise<Response> {
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  const token = getAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let body: BodyInit | undefined;
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(options.body);
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/v1${path}`, {
      method: options.method ?? "GET",
      headers,
      body,
      signal: options.signal,
    });
  } catch {
    throw new ApiError(0, "Network error — is the PyMailHog backend running?");
  }

  const isAuthPath =
    path.startsWith("/auth/login") ||
    path.startsWith("/auth/refresh") ||
    path.startsWith("/auth/logout");
  if (res.status === 401 && retry && !isAuthPath) {
    const refreshed = await ensureRefresh();
    if (refreshed) return rawRequest(path, options, false);
    expireSession();
  }
  return res;
}

async function parseResponse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    if (data && typeof data === "object" && "detail" in data) {
      const raw = (data as { detail: unknown }).detail;
      if (Array.isArray(raw)) {
        detail = raw
          .map((item) =>
            typeof item === "object" && item && "msg" in item
              ? String((item as { msg: unknown }).msg)
              : JSON.stringify(item),
          )
          .join(", ");
      } else {
        detail = String(raw);
      }
    } else if (typeof data === "string" && data) {
      detail = data;
    }
    throw new ApiError(res.status, detail);
  }
  return data as T;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await rawRequest(path, options);
  return parseResponse<T>(res);
}

function qs(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export async function downloadFile(path: string, filename: string): Promise<void> {
  const res = await rawRequest(path);
  if (!res.ok) await parseResponse(res);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  async login(email: string, password: string): Promise<AuthResponse> {
    const data = await request<AuthResponse>("/auth/login", {
      method: "POST",
      body: { email, password },
    });
    setTokens(data.access_token, data.refresh_token);
    return data;
  },

  async logout(): Promise<void> {
    const refresh = getRefreshToken();
    if (refresh) {
      try {
        await request("/auth/logout", { method: "POST", body: { refresh_token: refresh } });
      } catch {
        // Local session is cleared regardless.
      }
    }
    clearSession();
  },

  me: () => request<User>("/auth/me"),

  changePassword: (current_password: string, new_password: string) =>
    request<{ ok: boolean }>("/auth/change-password", {
      method: "POST",
      body: { current_password, new_password },
    }),

  messages: {
    list: (params: MessageFilters) =>
      request<Page<MessageSummary>>(`/messages${qs(params)}`),
    get: (id: string) => request<MessageDetail>(`/messages/${encodeURIComponent(id)}`),
    update: (id: string, body: { is_read?: boolean; is_error?: boolean }) =>
      request<MessageDetail>(`/messages/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body,
      }),
    remove: (id: string) =>
      request<{ ok: boolean; detail: string }>(`/messages/${encodeURIComponent(id)}`, {
        method: "DELETE",
      }),
    removeAll: () =>
      request<{ ok: boolean; detail: string }>("/messages", { method: "DELETE" }),
    bulkDelete: (ids: string[]) =>
      request<{ ok: boolean; detail: string }>("/messages/bulk-delete", {
        method: "POST",
        body: { ids },
      }),
    source: (id: string) => request<string>(`/messages/${encodeURIComponent(id)}/source`),
    download: (id: string) =>
      downloadFile(`/messages/${encodeURIComponent(id)}/download`, `${id}.eml`),
    downloadAttachment: (id: string, attachment: { index: number; filename: string }) =>
      downloadFile(
        `/messages/${encodeURIComponent(id)}/attachments/${attachment.index}`,
        attachment.filename,
      ),
    release: (id: string, body: { relay_id?: number; to?: string }) =>
      request<RelayResult>(`/messages/${encodeURIComponent(id)}/release`, {
        method: "POST",
        body,
      }),
  },

  stats: {
    get: () => request<Stats>("/stats"),
    timeseries: (granularity: string, points: number) =>
      request<Timeseries>(`/stats/timeseries${qs({ granularity, points })}`),
  },

  smtp: {
    status: () => request<SmtpStatus>("/smtp/status"),
    config: () => request<SmtpConfig>("/smtp/config"),
    start: () => request<SmtpStatus>("/smtp/start", { method: "POST" }),
    stop: () => request<SmtpStatus>("/smtp/stop", { method: "POST" }),
    restart: () => request<SmtpStatus>("/smtp/restart", { method: "POST" }),
    test: () => request<{ ok: boolean; detail: string }>("/smtp/test", { method: "POST" }),
  },

  relay: {
    list: () => request<Relay[]>("/relay"),
    create: (body: RelayInput) => request<Relay>("/relay", { method: "POST", body }),
    update: (id: number, body: RelayInput) =>
      request<Relay>(`/relay/${id}`, { method: "PATCH", body }),
    remove: (id: number) => request<{ ok: boolean }>(`/relay/${id}`, { method: "DELETE" }),
    testSaved: (id: number) =>
      request<RelayResult>(`/relay/${id}/test`, { method: "POST" }),
    sendTest: (id: number, to: string) =>
      request<RelayResult>(`/relay/${id}/send-test${qs({ to })}`, { method: "POST" }),
    send: (body: SendMailInput) =>
      request<RelayResult>("/relay/send", { method: "POST", body }),
  },

  users: {
    list: () => request<User[]>("/users"),
    create: (body: UserCreate) => request<User>("/users", { method: "POST", body }),
    update: (id: number, body: UserUpdate) =>
      request<User>(`/users/${id}`, { method: "PATCH", body }),
    remove: (id: number) => request<{ ok: boolean }>(`/users/${id}`, { method: "DELETE" }),
  },

  audit: {
    list: (offset: number, limit: number) =>
      request<Page<AuditLog>>(`/audit${qs({ offset, limit })}`),
  },

  settings: {
    get: () => request<AppSettings>("/settings"),
    update: (body: SettingsUpdate) =>
      request<AppSettings>("/settings", { method: "PATCH", body }),
  },

  health: () => request<Health>("/health"),
};
