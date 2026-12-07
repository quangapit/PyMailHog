import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Cable,
  Play,
  RefreshCw,
  RotateCcw,
  Server,
  Square,
  Users,
} from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { PageHeader } from "../components/page-header";
import { EmptyState } from "../components/empty-state";
import { StatusDot } from "../components/status-dot";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { useToast } from "../components/ui/toast";
import { formatBytes, formatNumber } from "../utils";

export function SmtpServerPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const status = useQuery({
    queryKey: ["smtp", "status"],
    queryFn: api.smtp.status,
    refetchInterval: 5_000,
  });

  const config = useQuery({
    queryKey: ["smtp", "config"],
    queryFn: api.smtp.config,
    enabled: isAdmin,
  });

  const action = useMutation({
    mutationFn: (kind: "start" | "stop" | "restart") =>
      kind === "start"
        ? api.smtp.start()
        : kind === "stop"
          ? api.smtp.stop()
          : api.smtp.restart(),
    onSuccess: (data, kind) => {
      queryClient.setQueryData(["smtp", "status"], data);
      queryClient.invalidateQueries({ queryKey: ["smtp"] });
      toast.success(`SMTP ${kind === "restart" ? "restarted" : kind === "stop" ? "stopped" : "started"}`, `Listener ${data.running ? "running" : "stopped"} on ${data.host}:${data.port}`);
    },
    onError: (error: Error) => toast.error("SMTP action failed", error.message),
  });

  const test = useMutation({
    mutationFn: api.smtp.test,
    onSuccess: (result) =>
      result.ok
        ? toast.success("SMTP connection test passed", result.detail)
        : toast.error("SMTP connection test failed", result.detail),
    onError: (error: Error) => toast.error("SMTP test failed", error.message),
  });

  const data = status.data;
  const pending = action.isPending;

  return (
    <div className="space-y-5">
      <PageHeader
        title="SMTP Server"
        description="Control the inbound SMTP listener that captures test mail."
        actions={
          isAdmin && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => test.mutate()}
                loading={test.isPending}
              >
                <Cable className="h-3.5 w-3.5" /> Test connection
              </Button>
              {data?.running ? (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => action.mutate("stop")}
                  disabled={pending}
                >
                  <Square className="h-3.5 w-3.5" /> Stop
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => action.mutate("start")}
                  disabled={pending}
                >
                  <Play className="h-3.5 w-3.5" /> Start
                </Button>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => action.mutate("restart")}
                disabled={pending}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restart
              </Button>
            </>
          )
        }
      />

      {status.isLoading ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-40 lg:col-span-2" />
          <Skeleton className="h-40" />
        </div>
      ) : status.isError || !data ? (
        <Card>
          <EmptyState
            icon={AlertTriangle}
            title="Unable to reach the SMTP service"
            description={(status.error as Error | null)?.message ?? "Check that the backend is running."}
            action={<Button onClick={() => void status.refetch()}>Retry</Button>}
          />
        </Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardContent className="flex h-full flex-col justify-between gap-6 p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <span
                      className={
                        data.running
                          ? "rounded-xl bg-success/10 p-3 text-success"
                          : "rounded-xl bg-elevated p-3 text-muted"
                      }
                    >
                      <Server className="h-6 w-6" />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <StatusDot status={data.running ? "up" : "disabled"} pulse={data.running} />
                        <h2 className="text-lg font-semibold text-foreground">
                          {data.running ? "Listener running" : "Listener stopped"}
                        </h2>
                      </div>
                      <p className="mt-0.5 font-mono text-xs text-muted">
                        {data.host}:{data.port}
                      </p>
                    </div>
                  </div>
                  <Badge variant={data.running ? "success" : "default"}>
                    {data.running ? "Accepting mail" : "Not accepting mail"}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-lg border border-border bg-background/40 px-3 py-2.5">
                    <p className="text-[10px] uppercase tracking-wide text-muted">Active</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                      {formatNumber(data.connections)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-background/40 px-3 py-2.5">
                    <p className="text-[10px] uppercase tracking-wide text-muted">Total</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums text-foreground">
                      {formatNumber(data.total_connections)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-background/40 px-3 py-2.5">
                    <p className="text-[10px] uppercase tracking-wide text-muted">Received</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums text-success">
                      {formatNumber(data.received)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-background/40 px-3 py-2.5">
                    <p className="text-[10px] uppercase tracking-wide text-muted">Failed</p>
                    <p className="mt-1 text-lg font-semibold tabular-nums text-danger">
                      {formatNumber(data.failed)}
                    </p>
                  </div>
                </div>

                {data.last_error && (
                  <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2.5 text-xs text-danger">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span className="break-all">{data.last_error}</span>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5 text-muted" /> Listener limits
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Auth required</span>
                  <Badge variant={data.auth_required ? "warning" : "default"}>
                    {data.auth_required ? "Yes" : "No"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">STARTTLS</span>
                  <Badge variant={data.starttls ? "success" : "default"}>
                    {data.starttls ? "Enabled" : "Disabled"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Max message size</span>
                  <span className="text-foreground">{formatBytes(data.max_message_size)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Max connections</span>
                  <span className="text-foreground">{formatNumber(data.max_connections)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Timeout</span>
                  <span className="text-foreground">{data.timeout}s</span>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <RefreshCw className="h-3.5 w-3.5 text-muted" /> Server configuration
                </CardTitle>
                <p className="text-xs text-muted">Read-only view from the backend environment.</p>
              </CardHeader>
              <CardContent>
                {!isAdmin ? (
                  <p className="rounded-lg border border-border bg-background/40 px-3 py-6 text-center text-xs text-muted">
                    Server configuration is visible to administrators only.
                  </p>
                ) : config.isLoading ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {Array.from({ length: 6 }).map((_, index) => (
                      <Skeleton key={index} className="h-10" />
                    ))}
                  </div>
                ) : config.isError ? (
                  <p className="text-xs text-danger">
                    {(config.error as Error).message}
                  </p>
                ) : config.data ? (
                  <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    {[
                      ["Enabled", config.data.enabled ? "Yes" : "No"],
                      ["Host", config.data.host],
                      ["Port", String(config.data.port)],
                      ["Auth required", config.data.auth_required ? "Yes" : "No"],
                      ["STARTTLS", config.data.starttls ? "Yes" : "No"],
                      ["Max message size", formatBytes(config.data.max_message_size)],
                      ["Max connections", formatNumber(config.data.max_connections)],
                      ["Timeout", `${config.data.timeout}s`],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between gap-4 border-b border-border pb-2 text-xs last:border-0"
                      >
                        <dt className="text-muted">{label}</dt>
                        <dd className="text-right font-medium text-foreground">{value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-3.5 w-3.5 text-muted" /> Send a test
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-muted">
                <p>Point any SMTP client at the listener below to capture test mail.</p>
                <div className="rounded-lg border border-border bg-background/40 p-3 font-mono text-[11px] text-foreground">
                  <p>Host: {data.host}</p>
                  <p>Port: {data.port}</p>
                  <p>Encryption: {data.starttls ? "STARTTLS" : "None"}</p>
                  <p>Auth: {data.auth_required ? "Required" : "None"}</p>
                </div>
                <p className="text-[10px]">
                  Captured messages appear in the Inbox in real time over SSE.
                </p>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
