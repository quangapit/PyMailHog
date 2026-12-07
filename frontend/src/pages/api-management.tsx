import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  HeartPulse,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { API_BASE, api } from "../services/api";
import { PageHeader } from "../components/page-header";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { useToast } from "../components/ui/toast";
import { cn, formatDate } from "../utils";

interface Endpoint {
  method: "GET" | "POST" | "PATCH" | "DELETE";
  path: string;
  description: string;
}

const GROUPS: { name: string; endpoints: Endpoint[] }[] = [
  {
    name: "Auth",
    endpoints: [
      { method: "POST", path: "/auth/login", description: "Exchange credentials for tokens" },
      { method: "POST", path: "/auth/refresh", description: "Rotate an expired access token" },
      { method: "GET", path: "/auth/me", description: "Current authenticated user" },
      { method: "POST", path: "/auth/change-password", description: "Change your password" },
    ],
  },
  {
    name: "Messages",
    endpoints: [
      { method: "GET", path: "/messages", description: "Paged, filterable inbox listing" },
      { method: "GET", path: "/messages/{id}", description: "Full MIME detail with headers" },
      { method: "PATCH", path: "/messages/{id}", description: "Toggle read / error flags" },
      { method: "DELETE", path: "/messages/{id}", description: "Delete one message" },
      { method: "POST", path: "/messages/bulk-delete", description: "Delete up to 500 messages" },
      { method: "POST", path: "/messages/{id}/release", description: "Relay a captured message" },
      { method: "GET", path: "/events", description: "Realtime SSE stream (token query param)" },
    ],
  },
  {
    name: "Stats",
    endpoints: [
      { method: "GET", path: "/stats", description: "Counters and service status" },
      { method: "GET", path: "/stats/timeseries", description: "Hour / day / month volume series" },
    ],
  },
  {
    name: "SMTP",
    endpoints: [
      { method: "GET", path: "/smtp/status", description: "Listener state and counters" },
      { method: "POST", path: "/smtp/start", description: "Start the listener (admin)" },
      { method: "POST", path: "/smtp/stop", description: "Stop the listener (admin)" },
      { method: "POST", path: "/smtp/test", description: "Probe the local SMTP port (admin)" },
    ],
  },
  {
    name: "Relay",
    endpoints: [
      { method: "GET", path: "/relay", description: "List configured relays (admin)" },
      { method: "POST", path: "/relay", description: "Create a relay (admin)" },
      { method: "POST", path: "/relay/send", description: "Send a composed email (admin)" },
      { method: "POST", path: "/relay/{id}/test", description: "Test a saved relay (admin)" },
      { method: "POST", path: "/relay/{id}/send-test", description: "Send a test email (admin)" },
    ],
  },
  {
    name: "Administration",
    endpoints: [
      { method: "GET", path: "/users", description: "List users (superadmin)" },
      { method: "GET", path: "/audit", description: "Paged audit trail (admin)" },
      { method: "GET", path: "/settings", description: "Runtime configuration" },
      { method: "PATCH", path: "/settings", description: "Update retention and limits (admin)" },
    ],
  },
  {
    name: "Health",
    endpoints: [{ method: "GET", path: "/health", description: "Public health probe" }],
  },
];

const methodStyles: Record<Endpoint["method"], string> = {
  GET: "bg-success/10 text-success border-success/30",
  POST: "bg-primary/10 text-primary border-primary/30",
  PATCH: "bg-warning/10 text-warning border-warning/30",
  DELETE: "bg-danger/10 text-danger border-danger/30",
};

export function ApiManagementPage() {
  const toast = useToast();
  const apiBase = `${API_BASE || window.location.origin}/api/v1`;
  const docsUrl = API_BASE ? `${API_BASE}/docs` : "http://localhost:8000/docs";

  const health = useQuery({ queryKey: ["health"], queryFn: api.health, refetchInterval: 30_000 });

  const snippet = `curl -H "Authorization: Bearer $PYMAILHOG_TOKEN" \\\n  "${apiBase}/messages?limit=10"`;

  const copy = (text: string, label: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => toast.success(`${label} copied`))
      .catch(() => toast.error("Could not copy to clipboard"));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="API Management"
        description="Programmatic access to the same inbox, stats and admin controls."
        actions={
          <a href={docsUrl} target="_blank" rel="noreferrer">
            <Button variant="outline" size="sm">
              <ExternalLink className="h-3.5 w-3.5" /> Open Swagger docs
            </Button>
          </a>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Globe className="h-3.5 w-3.5 text-muted" /> Base URL
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-2 sm:flex-row">
              <code className="min-w-0 flex-1 break-all rounded-lg border border-border bg-background/60 px-3 py-2.5 font-mono text-xs text-foreground">
                {apiBase}
              </code>
              <Button variant="outline" onClick={() => copy(apiBase, "Base URL")}>
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
            </div>
            <p className="mt-3 text-[11px] text-muted">
              Send <code className="text-foreground">Authorization: Bearer &lt;access_token&gt;</code>{" "}
              on every request. Access tokens expire quickly; refresh with the refresh token.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <HeartPulse className="h-3.5 w-3.5 text-muted" /> API health
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {health.isLoading ? (
              <Skeleton className="h-16" />
            ) : health.isError ? (
              <p className="text-danger">Cannot reach /health.</p>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Status</span>
                  <Badge variant={health.data?.status === "up" ? "success" : "warning"}>
                    <CheckCircle2 className="h-3 w-3" /> {health.data?.status}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Version</span>
                  <span className="font-mono text-foreground">{health.data?.version}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Checked</span>
                  <span className="text-foreground">{formatDate(health.data?.timestamp)}</span>
                </div>
                <div className="flex flex-wrap gap-1.5 border-t border-border pt-3">
                  {Object.entries(health.data?.services ?? {}).map(([name, status]) => (
                    <Badge key={name} variant={status === "up" || status === "disabled" ? "success" : "danger"}>
                      {name}: {status}
                    </Badge>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Endpoints</CardTitle>
            <p className="text-xs text-muted">All routes are prefixed with /api/v1.</p>
          </CardHeader>
          <CardContent className="space-y-5 p-5 pt-1">
            {GROUPS.map((group) => (
              <div key={group.name}>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted">
                  {group.name}
                </p>
                <div className="divide-y divide-border rounded-lg border border-border">
                  {group.endpoints.map((endpoint) => (
                    <div
                      key={`${endpoint.method}-${endpoint.path}`}
                      className="flex flex-wrap items-center gap-2 px-3 py-2"
                    >
                      <span
                        className={cn(
                          "inline-flex w-14 justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                          methodStyles[endpoint.method],
                        )}
                      >
                        {endpoint.method}
                      </span>
                      <code className="text-[11px] text-foreground">{endpoint.path}</code>
                      <span className="ml-auto text-[10px] text-muted">{endpoint.description}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Terminal className="h-3.5 w-3.5 text-muted" /> Quick start
              </CardTitle>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-lg border border-border bg-background/60 p-3 font-mono text-[10px] leading-relaxed text-foreground">
                {snippet}
              </pre>
              <Button
                variant="outline"
                size="sm"
                className="mt-3 w-full"
                onClick={() => copy(snippet, "cURL snippet")}
              >
                <Copy className="h-3.5 w-3.5" /> Copy snippet
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-success" /> API notes
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-[11px] leading-relaxed text-muted">
              <p>Paged responses use the shape {"{ items, total, start, limit, count }"}.</p>
              <p>
                SSE clients connect to <code className="text-foreground">/events?token=…</code>{" "}
                because EventSource cannot send headers.
              </p>
              <p>Admin and superadmin routes enforce role checks server-side.</p>
              <p>
                Swagger UI is served by the backend at{" "}
                <a href={docsUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                  /docs
                </a>
                .
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
