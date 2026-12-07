import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Database, HardDrive, Layers, Save, ShieldCheck } from "lucide-react";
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
import { cn, formatBytes } from "../utils";

const BACKENDS = [
  {
    id: "sql",
    name: "SQL database",
    icon: Database,
    description:
      "Messages are persisted in the local SQLite file db.db. Durable across restarts, with no external database server.",
  },
  {
    id: "memory",
    name: "In-memory",
    icon: Layers,
    description:
      "Fastest option for transient tests. All captured mail is discarded when the backend process restarts.",
  },
  {
    id: "file",
    name: "File system",
    icon: HardDrive,
    description:
      "Raw MIME is written to disk under the configured storage path. Good for large messages and long retention.",
  },
];

export function StoragePage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [retention, setRetention] = useState("0");

  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings.get });

  useEffect(() => {
    if (settings.data) setRetention(String(settings.data.retention_days));
  }, [settings.data?.retention_days]);

  const save = useMutation({
    mutationFn: () =>
      api.settings.update({ retention_days: Math.max(0, Number(retention) || 0) }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["settings"], updated);
      toast.success("Retention updated", `${updated.retention_days} day(s)`);
    },
    onError: (error: Error) => toast.error("Could not save retention", error.message),
  });

  const data = settings.data;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Email Storage"
        description="Where captured messages live, and how long they are kept."
      />

      {settings.isLoading ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      ) : settings.isError || !data ? (
        <Card>
          <EmptyState
            icon={AlertTriangle}
            title="Could not load storage settings"
            description={(settings.error as Error | null)?.message ?? "Check the backend connection."}
            action={<Button onClick={() => void settings.refetch()}>Retry</Button>}
          />
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader className="flex-row items-center justify-between gap-3">
              <div>
                <CardTitle>Active storage backend</CardTitle>
                <p className="mt-0.5 text-xs text-muted">
                  Configured through the backend environment. Changing it requires a restart.
                </p>
              </div>
              <Badge variant="info">Running: {data.storage_backend}</Badge>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-3">
              {BACKENDS.map((backend) => {
                const Icon = backend.icon;
                const active = data.storage_backend === backend.id;
                return (
                  <div
                    key={backend.id}
                    className={cn(
                      "rounded-xl border p-4 transition-colors",
                      active
                        ? "border-primary/50 bg-primary/5"
                        : "border-border bg-background/40",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "rounded-lg p-2",
                          active ? "bg-primary/10 text-primary" : "bg-elevated text-muted",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      {active ? (
                        <Badge variant="info">Active</Badge>
                      ) : (
                        <Badge variant="default">Available</Badge>
                      )}
                    </div>
                    <p className="mt-3 text-xs font-semibold text-foreground">{backend.name}</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">
                      {backend.description}
                    </p>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Retention policy</CardTitle>
                <p className="text-xs text-muted">
                  The retention worker deletes messages older than this threshold.
                </p>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="w-full max-w-[220px]">
                    <Label htmlFor="retention">Keep messages for (days)</Label>
                    <Input
                      id="retention"
                      type="number"
                      min={0}
                      max={3650}
                      value={retention}
                      disabled={!isAdmin}
                      onChange={(event) => setRetention(event.target.value)}
                    />
                  </div>
                  {isAdmin && (
                    <Button onClick={() => save.mutate()} loading={save.isPending}>
                      <Save className="h-4 w-4" /> Save retention
                    </Button>
                  )}
                  {!isAdmin && (
                    <p className="text-[11px] text-muted">
                      Admin access is required to change retention.
                    </p>
                  )}
                </div>
                <p className="mt-3 text-[11px] text-muted">
                  Set to <span className="font-mono text-foreground">0</span> to keep messages
                  forever. Values above 3650 days are rejected by the backend.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-muted" /> Storage details
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Environment</span>
                  <span className="capitalize text-foreground">{data.environment}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Current retention</span>
                  <span className="text-foreground">
                    {data.retention_days === 0 ? "Forever" : `${data.retention_days} days`}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">SMTP endpoint</span>
                  <span className="font-mono text-[11px] text-foreground">
                    {data.smtp_host}:{data.smtp_port}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted">Max message</span>
                  <span className="text-foreground">{formatBytes(data.smtp_max_message_size)}</span>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent className="flex items-start gap-3 p-5 text-xs text-muted">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              <p>
                Deleting a message removes its raw MIME source and attachments from the backend
                storage. Retention runs automatically in the background; manual deletes are
                immediate.
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
