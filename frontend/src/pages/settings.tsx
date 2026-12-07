import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Database, Save, Server, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { PageHeader } from "../components/page-header";
import { EmptyState } from "../components/empty-state";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Input, Label } from "../components/ui/input";
import { Skeleton } from "../components/ui/skeleton";
import { useToast } from "../components/ui/toast";
import { formatBytes } from "../utils";

export function SettingsPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [retention, setRetention] = useState("0");
  const [maxMb, setMaxMb] = useState("25");
  const [rateLimit, setRateLimit] = useState("300");

  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings.get });

  useEffect(() => {
    if (!settings.data) return;
    setRetention(String(settings.data.retention_days));
    setMaxMb(String(Math.round((settings.data.smtp_max_message_size / 1024 / 1024) * 100) / 100));
    setRateLimit(String(settings.data.rate_limit_requests));
  }, [settings.data]);

  const save = useMutation({
    mutationFn: () =>
      api.settings.update({
        retention_days: Math.max(0, Number(retention) || 0),
        smtp_max_message_size: Math.max(1024, Math.round((Number(maxMb) || 25) * 1024 * 1024)),
        api_rate_limit_requests: Math.max(0, Number(rateLimit) || 0),
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["settings"], updated);
      toast.success("Settings saved");
    },
    onError: (error: Error) => toast.error("Could not save settings", error.message),
  });

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  const data = settings.data;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        description="Runtime configuration for capture, retention and API access."
      />

      {settings.isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
        </div>
      ) : settings.isError || !data ? (
        <Card>
          <EmptyState
            icon={AlertTriangle}
            title="Could not load settings"
            description={(settings.error as Error | null)?.message ?? "Check the backend connection."}
            action={<Button onClick={() => void settings.refetch()}>Retry</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-muted" /> Runtime limits
                </CardTitle>
                <p className="text-xs text-muted">
                  {isAdmin
                    ? "These overrides apply immediately and are persisted by the backend."
                    : "Read-only — admin access is required to change these values."}
                </p>
              </CardHeader>
              <CardContent>
                <form onSubmit={onSubmit} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <Label htmlFor="setting-retention">Retention (days)</Label>
                      <Input
                        id="setting-retention"
                        type="number"
                        min={0}
                        max={3650}
                        value={retention}
                        disabled={!isAdmin}
                        onChange={(event) => setRetention(event.target.value)}
                      />
                      <p className="mt-1 text-[10px] text-muted">0 keeps mail forever.</p>
                    </div>
                    <div>
                      <Label htmlFor="setting-size">Max message size (MB)</Label>
                      <Input
                        id="setting-size"
                        type="number"
                        min={0.01}
                        step="any"
                        value={maxMb}
                        disabled={!isAdmin}
                        onChange={(event) => setMaxMb(event.target.value)}
                      />
                      <p className="mt-1 text-[10px] text-muted">Applied to inbound SMTP.</p>
                    </div>
                    <div>
                      <Label htmlFor="setting-rate">API rate limit / min</Label>
                      <Input
                        id="setting-rate"
                        type="number"
                        min={0}
                        value={rateLimit}
                        disabled={!isAdmin}
                        onChange={(event) => setRateLimit(event.target.value)}
                      />
                      <p className="mt-1 text-[10px] text-muted">0 disables limiting.</p>
                    </div>
                  </div>
                  {isAdmin && (
                    <div className="flex justify-end">
                      <Button type="submit" loading={save.isPending}>
                        <Save className="h-4 w-4" /> Save settings
                      </Button>
                    </div>
                  )}
                </form>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-success" /> Security notes
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-muted">
                <div className="flex gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-success" />
                  <p>
                    Access tokens are short-lived and refreshed automatically. Sessions are cleared
                    locally if refresh fails.
                  </p>
                </div>
                <div className="flex gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-success" />
                  <p>
                    HTML email always renders inside a sandboxed iframe with scripts disabled. Raw
                    HTML is never injected into the dashboard DOM.
                  </p>
                </div>
                <div className="flex gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-success" />
                  <p>
                    Role checks are enforced by the API. The UI hides admin controls, but the server
                    remains the source of truth.
                  </p>
                </div>
                <div className="flex gap-2">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-warning" />
                  <p>
                    This is a mail testing environment. Do not point production mail flows at it
                    without reviewing storage and retention.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Server className="h-3.5 w-3.5 text-muted" /> General
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <Row label="Environment">
                  <Badge variant={data.environment === "production" ? "warning" : "info"}>
                    {data.environment}
                  </Badge>
                </Row>
                <Row label="Storage backend">
                  <Link to="/storage" className="text-primary hover:underline">
                    {data.storage_backend}
                  </Link>
                </Row>
                <Row label="SMTP host">
                  <span className="font-mono text-[11px] text-foreground">{data.smtp_host}</span>
                </Row>
                <Row label="SMTP port">
                  <span className="font-mono text-[11px] text-foreground">{data.smtp_port}</span>
                </Row>
                <Row label="SMTP auth">
                  <Badge variant={data.smtp_auth_required ? "warning" : "default"}>
                    {data.smtp_auth_required ? "Required" : "None"}
                  </Badge>
                </Row>
                <Row label="Max message">
                  <span className="text-foreground">
                    {formatBytes(data.smtp_max_message_size)}
                  </span>
                </Row>
                <Row label="Rate limit">
                  <span className="text-foreground">
                    {data.rate_limit_requests === 0
                      ? "Disabled"
                      : `${data.rate_limit_requests} / min`}
                  </span>
                </Row>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Database className="h-3.5 w-3.5 text-muted" /> Storage
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-[11px] text-muted">
                <p>
                  Messages are currently stored using{" "}
                  <span className="font-medium text-foreground">{data.storage_backend}</span>.
                </p>
                <Link
                  to="/storage"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  Manage retention & backend
                </Link>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border pb-2.5 last:border-0 last:pb-0">
      <span className="text-muted">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  );
}
