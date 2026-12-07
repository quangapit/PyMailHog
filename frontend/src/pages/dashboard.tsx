import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Clock,
  Forward,
  Mail,
  MailOpen,
  Paperclip,
  Server,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Granularity } from "../types";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { useEvents } from "../hooks/useEvents";
import { PageHeader } from "../components/page-header";
import { EmptyState } from "../components/empty-state";
import { StatusDot } from "../components/status-dot";
import { Badge } from "../components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TBody, TD, TH, THead, TR } from "../components/ui/table";
import { Tabs } from "../components/ui/tabs";
import { cn, formatBytes, formatNumber, formatShortDate, timeAgo } from "../utils";

const CHART_POINTS: Record<Granularity, number> = { hour: 24, day: 14, month: 6 };

const eventLabels: Record<string, string> = {
  "email.received": "Email received",
  "email.deleted": "Email deleted",
  "email.updated": "Email updated",
  "smtp.connected": "Client connected",
  "smtp.disconnected": "Client disconnected",
  "smtp.error": "SMTP error",
  "relay.success": "Relay delivered",
  "relay.failed": "Relay failed",
};

function eventDetail(type: string, data: Record<string, unknown>): string {
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const value = data[key];
      if (typeof value === "string" && value) return value;
    }
    return "";
  };
  if (type === "email.received") {
    return [pick("from_addr", "from"), pick("subject")].filter(Boolean).join(" · ") ||
      "New message captured";
  }
  if (type.includes("error") || type.includes("failed")) {
    return pick("detail", "error", "reason") || "Check server logs";
  }
  if (type === "relay.success") return pick("detail", "to", "recipient") || "Message delivered";
  if (type.startsWith("smtp.")) return pick("detail", "peer", "client") || "SMTP listener";
  return pick("detail", "subject") || "Activity recorded";
}

function formatBucket(bucket: string, granularity: Granularity): string {
  const date = new Date(bucket);
  if (Number.isNaN(date.getTime())) return bucket;
  if (granularity === "hour") {
    return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  }
  if (granularity === "month") {
    return date.toLocaleDateString(undefined, { month: "short", year: "2-digit" });
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

const toneClasses = {
  primary: "bg-primary/10 text-primary",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  danger: "bg-danger/10 text-danger",
  neutral: "bg-elevated text-muted",
};

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
  loading,
}: {
  label: string;
  value: number;
  icon: typeof Mail;
  tone: keyof typeof toneClasses;
  loading?: boolean;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-medium uppercase tracking-wide text-muted">
            {label}
          </p>
          {loading ? (
            <Skeleton className="mt-2 h-7 w-14" />
          ) : (
            <p className="mt-1.5 text-2xl font-semibold tabular-nums text-foreground">
              {formatNumber(value)}
            </p>
          )}
        </div>
        <span className={cn("rounded-lg p-2", toneClasses[tone])}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
    </Card>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const { events, connected } = useEvents();
  const navigate = useNavigate();
  const [granularity, setGranularity] = useState<Granularity>("day");

  const stats = useQuery({
    queryKey: ["stats"],
    queryFn: api.stats.get,
    refetchInterval: 30_000,
  });

  const timeseries = useQuery({
    queryKey: ["stats", "timeseries", granularity],
    queryFn: () => api.stats.timeseries(granularity, CHART_POINTS[granularity]),
  });

  const latest = useQuery({
    queryKey: ["messages", { limit: 8, sort: "date_desc", latest: true }],
    queryFn: () => api.messages.list({ limit: 8, sort: "date_desc" }),
  });

  const loading = stats.isLoading;
  const data = stats.data;
  const chartData = (timeseries.data?.points ?? []).map((point) => ({
    ...point,
    label: formatBucket(point.bucket, granularity),
  }));

  return (
    <div className="space-y-5">
      <PageHeader
        title={`Welcome back${user?.full_name ? `, ${user.full_name.split(" ")[0]}` : ""}`}
        description="Here's what's happening with your mail testing environment."
        actions={
          <Link
            to="/inbox"
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            Open inbox <ArrowRight className="h-4 w-4" />
          </Link>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Total" value={data?.total ?? 0} icon={Mail} tone="primary" loading={loading} />
        <StatCard label="Today" value={data?.today ?? 0} icon={Clock} tone="success" loading={loading} />
        <StatCard label="Unread" value={data?.unread ?? 0} icon={MailOpen} tone="warning" loading={loading} />
        <StatCard label="Read" value={data?.read ?? 0} icon={MailOpen} tone="neutral" loading={loading} />
        <StatCard label="Errors" value={data?.errors ?? 0} icon={AlertTriangle} tone="danger" loading={loading} />
        <StatCard label="Forwarded" value={data?.forwarded ?? 0} icon={Forward} tone="primary" loading={loading} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Email volume</CardTitle>
              <p className="mt-0.5 text-xs text-muted">Captured messages over time</p>
            </div>
            <Tabs
              items={[
                { value: "hour", label: "Hour" },
                { value: "day", label: "Day" },
                { value: "month", label: "Month" },
              ]}
              value={granularity}
              onChange={(value) => setGranularity(value as Granularity)}
            />
          </CardHeader>
          <CardContent>
            {timeseries.isLoading ? (
              <Skeleton className="h-[260px] w-full" />
            ) : timeseries.isError ? (
              <div className="flex h-[260px] items-center justify-center text-xs text-danger">
                Unable to load chart data.
              </div>
            ) : chartData.length === 0 ? (
              <EmptyState
                icon={Activity}
                title="No data for this period"
                description="Send a test email to your SMTP listener to see it here."
                className="h-[260px] py-0"
              />
            ) : (
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="mailVolume" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: "var(--muted)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      minTickGap={16}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: "var(--muted)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: "var(--tooltip-bg)",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        fontSize: 12,
                        color: "var(--fg)",
                      }}
                      labelStyle={{ color: "var(--fg)" }}
                      itemStyle={{ color: "#818cf8" }}
                    />
                    <Area
                      type="monotone"
                      dataKey="count"
                      name="Emails"
                      stroke="#6366f1"
                      strokeWidth={2}
                      fill="url(#mailVolume)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Service status</CardTitle>
            <p className="text-xs text-muted">Live infrastructure health</p>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {stats.isLoading ? (
              Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))
            ) : data?.services?.length ? (
              data.services.map((service) => (
                <div
                  key={service.name}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-background/40 px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Server className="h-3.5 w-3.5 shrink-0 text-muted" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium capitalize text-foreground">
                        {service.name}
                      </p>
                      <p className="truncate text-[10px] text-muted">
                        {service.detail || "No detail"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusDot status={service.status} pulse={service.status === "up"} />
                    <span className="text-[10px] capitalize text-muted">{service.status}</span>
                  </div>
                </div>
              ))
            ) : (
              <p className="py-6 text-center text-xs text-muted">No service data available.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Latest emails</CardTitle>
              <p className="mt-0.5 text-xs text-muted">Most recently captured messages</p>
            </div>
            <Link
              to="/inbox"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
            >
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="p-0 pb-1">
            {latest.isLoading ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Skeleton key={index} className="h-10 w-full" />
                ))}
              </div>
            ) : latest.isError ? (
              <p className="px-4 py-10 text-center text-xs text-danger">
                Unable to load emails. Check the API connection.
              </p>
            ) : !latest.data?.items.length ? (
              <EmptyState
                icon={Mail}
                title="No emails yet"
                description="Messages sent to your SMTP server will appear here."
              />
            ) : (
              <Table>
                <THead>
                  <TR>
                    <TH>From</TH>
                    <TH>Subject</TH>
                    <TH className="hidden sm:table-cell">Date</TH>
                    <TH className="hidden md:table-cell">Size</TH>
                  </TR>
                </THead>
                <TBody>
                  {latest.data.items.map((message) => (
                    <TR
                      key={message.id}
                      className="cursor-pointer hover:bg-[var(--hover)]"
                      onClick={() => navigate(`/inbox/${message.id}`)}
                    >
                      <TD className="max-w-[160px]">
                        <p className="truncate text-xs font-medium text-foreground">
                          {message.from_name || message.from_addr}
                        </p>
                        <p className="truncate text-[10px] text-muted">{message.from_addr}</p>
                      </TD>
                      <TD className="max-w-[320px]">
                        <div className="flex items-center gap-1.5">
                          {!message.is_read && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                          )}
                          <p className="truncate text-xs text-foreground">
                            {message.subject || "(no subject)"}
                          </p>
                          {message.has_attachments && (
                            <Paperclip className="h-3 w-3 shrink-0 text-muted" />
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-[10px] text-muted">
                          {message.preview || message.content_type || "—"}
                        </p>
                      </TD>
                      <TD className="hidden whitespace-nowrap text-xs text-muted sm:table-cell">
                        {formatShortDate(message.date)}
                      </TD>
                      <TD className="hidden whitespace-nowrap text-xs text-muted md:table-cell">
                        {formatBytes(message.size)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Realtime activity</CardTitle>
              <p className="mt-0.5 text-xs text-muted">SMTP and relay events</p>
            </div>
            <Badge variant={connected ? "success" : "default"}>
              <span className={cn("h-1.5 w-1.5 rounded-full", connected ? "bg-success" : "bg-muted")} />
              {connected ? "Live" : "Offline"}
            </Badge>
          </CardHeader>
          <CardContent>
            {events.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <div className="mb-3 rounded-full border border-border bg-elevated p-2.5">
                  <Activity className="h-4 w-4 text-muted" />
                </div>
                <p className="text-xs font-medium text-foreground">Waiting for activity</p>
                <p className="mt-1 max-w-[200px] text-[10px] text-muted">
                  SMTP connections and incoming mail will stream here in real time.
                </p>
              </div>
            ) : (
              <ul className="max-h-[310px] space-y-3 overflow-y-auto pr-1">
                {events.slice(0, 10).map((event, index) => {
                  const failed = event.type.includes("error") || event.type.includes("failed");
                  return (
                    <li key={`${event.timestamp}-${index}`} className="flex gap-2.5">
                      <span
                        className={cn(
                          "mt-1 h-1.5 w-1.5 shrink-0 rounded-full",
                          failed ? "bg-danger" : "bg-success",
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate text-xs font-medium text-foreground">
                            {eventLabels[event.type] ?? event.type}
                          </p>
                          <span className="shrink-0 text-[10px] text-muted">
                            {timeAgo(event.timestamp)}
                          </span>
                        </div>
                        <p className="mt-0.5 line-clamp-2 break-words text-[10px] text-muted">
                          {eventDetail(event.type, event.data ?? {})}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
