export type Role = "superadmin" | "admin" | "viewer";

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  created_at: string | null;
  last_login_at: string | null;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: User;
}

export interface Page<T> {
  items: T[];
  total: number;
  start: number;
  limit: number;
  count: number;
}

export interface MessageSummary {
  id: string;
  message_id: string | null;
  from_addr: string;
  from_name: string;
  to_addrs: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  date: string;
  size: number;
  is_read: boolean;
  is_error: boolean;
  is_forwarded: boolean;
  has_attachments: boolean;
  attachment_count: number;
  content_type: string | null;
  preview: string;
}

export interface Attachment {
  index: number;
  filename: string;
  content_type: string;
  size: number;
  is_inline: boolean;
}

export interface MessageDetail extends MessageSummary {
  reply_to: string | null;
  text: string | null;
  html: string | null;
  raw: string;
  headers: Record<string, string[]>;
  attachments: Attachment[];
}

export interface MessageFilters {
  start?: number;
  limit?: number;
  search?: string;
  from?: string;
  to?: string;
  subject?: string;
  since?: string;
  until?: string;
  has_attachment?: boolean;
  is_read?: boolean;
  is_error?: boolean;
  sort?: "date_desc" | "date_asc";
}

export interface ServiceStatus {
  name: string;
  status: "up" | "down" | "degraded" | "disabled" | string;
  detail: string;
}

export interface Stats {
  total: number;
  today: number;
  unread: number;
  read: number;
  errors: number;
  forwarded: number;
  with_attachments: number;
  services: ServiceStatus[];
}

export type Granularity = "hour" | "day" | "month";

export interface TimeseriesPoint {
  bucket: string;
  count: number;
}

export interface Timeseries {
  granularity: Granularity;
  points: TimeseriesPoint[];
}

export interface SmtpStatus {
  running: boolean;
  host: string;
  port: number;
  connections: number;
  total_connections: number;
  received: number;
  failed: number;
  auth_required: boolean;
  starttls: boolean;
  max_message_size: number;
  max_connections: number;
  timeout: number;
  last_error: string;
}

export interface SmtpConfig {
  enabled: boolean;
  host: string;
  port: number;
  auth_required: boolean;
  starttls: boolean;
  max_message_size: number;
  max_connections: number;
  timeout: number;
}

export type Encryption = "none" | "starttls" | "ssl";
export type Provider = "smtp" | "http";

export interface Relay {
  id: number;
  name: string;
  host: string;
  port: number;
  username: string;
  encryption: Encryption;
  provider: Provider;
  sender: string;
  timeout: number;
  is_default: boolean;
  has_password: boolean;
  has_api_key: boolean;
  created_at: string | null;
}

export interface RelayInput {
  name: string;
  host: string;
  port: number;
  username: string;
  password: string;
  api_key: string;
  encryption: Encryption;
  provider: Provider;
  sender: string;
  timeout: number;
  is_default: boolean;
}

export interface RelayResult {
  ok: boolean;
  detail: string;
  attempts: number;
}

export interface SendMailInput {
  relay_id?: number;
  to: string;
  subject: string;
  body: string;
}

export interface AuditLog {
  id: number;
  user_id: number | null;
  actor_email: string;
  action: string;
  resource: string;
  detail: Record<string, unknown> | null;
  ip_address: string;
  created_at: string;
}

export interface AppSettings {
  retention_days: number;
  storage_backend: string;
  smtp_host: string;
  smtp_port: number;
  smtp_auth_required: boolean;
  smtp_username: string | null;
  has_smtp_password: boolean;
  smtp_starttls: boolean;
  smtp_max_message_size: number;
  rate_limit_requests: number;
  environment: string;
}

export interface SettingsUpdate {
  retention_days?: number;
  smtp_max_message_size?: number;
  api_rate_limit_requests?: number;
  smtp_host?: string;
  smtp_port?: number;
  smtp_auth_required?: boolean;
  smtp_username?: string;
  smtp_password?: string;
  smtp_starttls?: boolean;
}

export interface Health {
  status: string;
  timestamp: string;
  version: string;
  services: Record<string, string>;
}

export interface UserCreate {
  email: string;
  password: string;
  full_name: string;
  role: Role;
}

export interface UserUpdate {
  full_name?: string;
  role?: Role;
  is_active?: boolean;
  password?: string;
}

export interface RealtimeEvent {
  type: string;
  data: Record<string, unknown>;
  timestamp: string;
}
