import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ScrollText } from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { AccessDenied } from "../components/access-denied";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { Pagination } from "../components/pagination";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TBody, TD, TH, THead, TR } from "../components/ui/table";
import { formatDate } from "../utils";

const PAGE_SIZE = 50;

function actionVariant(action: string) {
  if (action.includes("delete") || action.includes("error")) return "danger" as const;
  if (action.includes("create")) return "success" as const;
  if (action.includes("update") || action.includes("release")) return "warning" as const;
  if (action.includes("auth")) return "info" as const;
  return "default" as const;
}

export function ActivityLogsPage() {
  const { isAdmin } = useAuth();
  const [offset, setOffset] = useState(0);

  const audit = useQuery({
    queryKey: ["audit", offset],
    queryFn: () => api.audit.list(offset, PAGE_SIZE),
    enabled: isAdmin,
  });

  if (!isAdmin) return <AccessDenied />;

  const rows = audit.data?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Activity Logs"
        description="Security-relevant actions performed through the API and dashboard."
      />

      <Card className="overflow-hidden">
        {audit.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        ) : audit.isError ? (
          <EmptyState
            icon={AlertTriangle}
            title="Could not load audit logs"
            description={(audit.error as Error).message}
            action={<Button onClick={() => void audit.refetch()}>Retry</Button>}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={ScrollText}
            title="No activity yet"
            description="Logins, message changes and settings updates will be recorded here."
          />
        ) : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH>Time</TH>
                  <TH>Actor</TH>
                  <TH>Action</TH>
                  <TH className="hidden sm:table-cell">Resource</TH>
                  <TH className="hidden lg:table-cell">IP address</TH>
                  <TH className="hidden xl:table-cell">Detail</TH>
                </TR>
              </THead>
              <TBody>
                {rows.map((entry) => (
                  <TR key={entry.id} className="hover:bg-[var(--hover)]">
                    <TD className="whitespace-nowrap text-xs text-muted">
                      {formatDate(entry.created_at)}
                    </TD>
                    <TD className="max-w-[180px] truncate text-xs text-foreground">
                      {entry.actor_email}
                    </TD>
                    <TD>
                      <Badge variant={actionVariant(entry.action)}>{entry.action}</Badge>
                    </TD>
                    <TD className="hidden text-xs text-muted sm:table-cell">{entry.resource}</TD>
                    <TD className="hidden font-mono text-[11px] text-muted lg:table-cell">
                      {entry.ip_address || "—"}
                    </TD>
                    <TD className="hidden max-w-[260px] xl:table-cell">
                      <code
                        className="block truncate text-[10px] text-muted"
                        title={entry.detail ? JSON.stringify(entry.detail) : undefined}
                      >
                        {entry.detail ? JSON.stringify(entry.detail) : "—"}
                      </code>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
            <Pagination
              start={offset}
              limit={PAGE_SIZE}
              total={audit.data?.total ?? 0}
              onPageChange={setOffset}
            />
          </>
        )}
      </Card>
    </div>
  );
}
