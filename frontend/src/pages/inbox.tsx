import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChevronRight,
  Inbox as InboxIcon,
  Paperclip,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { MessageFilters } from "../types";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { PageHeader } from "../components/page-header";
import { EmptyState } from "../components/empty-state";
import { Pagination } from "../components/pagination";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { ConfirmDialog } from "../components/ui/confirm-dialog";
import { Input, Label } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TBody, TD, TH, THead, TR } from "../components/ui/table";
import { useToast } from "../components/ui/toast";
import { cn, formatBytes, formatNumber, formatShortDate } from "../utils";

type AttachmentFilter = "any" | "yes" | "no";
type ReadFilter = "any" | "unread" | "read";

interface FilterForm {
  search: string;
  from: string;
  to: string;
  subject: string;
  since: string;
  until: string;
  hasAttachment: AttachmentFilter;
  read: ReadFilter;
}

const PAGE_SIZE = 25;

function initialForm(params: URLSearchParams): FilterForm {
  const read = params.get("is_read");
  const attachment = params.get("has_attachment");
  return {
    search: params.get("search") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    subject: params.get("subject") ?? "",
    since: "",
    until: "",
    hasAttachment: attachment === "true" ? "yes" : attachment === "false" ? "no" : "any",
    read: read === "false" ? "unread" : read === "true" ? "read" : "any",
  };
}

function toQuery(
  form: FilterForm,
  start: number,
  limit: number,
  sort: "date_desc" | "date_asc",
): MessageFilters {
  return {
    start,
    limit,
    sort,
    search: form.search.trim() || undefined,
    from: form.from.trim() || undefined,
    to: form.to.trim() || undefined,
    subject: form.subject.trim() || undefined,
    since: form.since ? `${form.since}T00:00:00` : undefined,
    until: form.until ? `${form.until}T23:59:59` : undefined,
    has_attachment:
      form.hasAttachment === "any" ? undefined : form.hasAttachment === "yes",
    is_read: form.read === "any" ? undefined : form.read === "read",
  };
}

function hasActiveFilters(query: MessageFilters): boolean {
  return Boolean(
    query.search ||
      query.from ||
      query.to ||
      query.subject ||
      query.since ||
      query.until ||
      query.has_attachment !== undefined ||
      query.is_read !== undefined,
  );
}

export function InboxPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const urlSearch = searchParams.get("search") ?? "";

  const [draft, setDraft] = useState<FilterForm>(() => initialForm(searchParams));
  const [applied, setApplied] = useState<MessageFilters>(() => {
    const base = toQuery(initialForm(searchParams), 0, PAGE_SIZE, "date_desc");
    return base;
  });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmMode, setConfirmMode] = useState<"all" | "selected" | null>(null);

  useEffect(() => {
    setDraft((current) =>
      current.search === urlSearch ? current : { ...current, search: urlSearch },
    );
    setApplied((current) => {
      const nextSearch = urlSearch || undefined;
      return current.search === nextSearch ? current : { ...current, search: nextSearch, start: 0 };
    });
    setSelected(new Set());
  }, [urlSearch]);

  const messages = useQuery({
    queryKey: ["messages", applied],
    queryFn: () => api.messages.list(applied),
    placeholderData: keepPreviousData,
  });

  const items = messages.data?.items ?? [];
  const total = messages.data?.total ?? 0;
  const start = applied.start ?? 0;
  const limit = applied.limit ?? PAGE_SIZE;
  const sort = applied.sort ?? "date_desc";

  const allSelected = items.length > 0 && items.every((item) => selected.has(item.id));

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["messages"] });
    queryClient.invalidateQueries({ queryKey: ["stats"] });
  };

  const bulkDelete = useMutation({
    mutationFn: (ids: string[]) => api.messages.bulkDelete(ids),
    onSuccess: (res) => {
      toast.success("Messages deleted", res.detail);
      setSelected(new Set());
      setConfirmMode(null);
      invalidate();
    },
    onError: (error: Error) => toast.error("Delete failed", error.message),
  });

  const deleteAll = useMutation({
    mutationFn: () => api.messages.removeAll(),
    onSuccess: (res) => {
      toast.success("Inbox cleared", res.detail);
      setSelected(new Set());
      setConfirmMode(null);
      invalidate();
    },
    onError: (error: Error) => toast.error("Delete failed", error.message),
  });

  const toggleSelect = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected((current) => {
      if (items.every((item) => current.has(item.id))) return new Set();
      return new Set(items.map((item) => item.id));
    });
  };

  const onApply = (event: FormEvent) => {
    event.preventDefault();
    setApplied(toQuery(draft, 0, limit, sort));
    setSelected(new Set());
  };

  const clearFilters = () => {
    const clean: FilterForm = {
      search: "",
      from: "",
      to: "",
      subject: "",
      since: "",
      until: "",
      hasAttachment: "any",
      read: "any",
    };
    setDraft(clean);
    setApplied({ start: 0, limit, sort });
    setSelected(new Set());
    navigate("/inbox", { replace: true });
  };

  const onPage = (nextStart: number) => {
    setApplied((current) => ({ ...current, start: nextStart }));
    setSelected(new Set());
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const active = hasActiveFilters(applied);
  const selectedCount = selected.size;

  const senderCell = (message: (typeof items)[number]) => (
    <div className="min-w-0">
      <p className="truncate text-xs font-medium text-foreground">
        {message.from_name || message.from_addr}
      </p>
      <p className="truncate text-[10px] text-muted">{message.from_addr}</p>
    </div>
  );

  const subjectCell = (message: (typeof items)[number]) => (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5">
        {!message.is_read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
        <p
          className={cn(
            "truncate text-xs",
            message.is_read ? "text-muted" : "font-medium text-foreground",
          )}
        >
          {message.subject || "(no subject)"}
        </p>
        {message.has_attachments && (
          <Paperclip className="h-3 w-3 shrink-0 text-muted" aria-label="Has attachments" />
        )}
      </div>
      <p className="mt-0.5 truncate text-[10px] text-muted">
        {message.preview || message.content_type || "No preview"}
      </p>
    </div>
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inbox"
        description="Every message captured by your SMTP listener, searchable and ready to inspect."
        actions={
          <div className="flex items-center gap-2">
            <Badge variant="info">
              {formatNumber(total)} {total === 1 ? "message" : "messages"}
            </Badge>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void messages.refetch()}
              disabled={messages.isFetching}
            >
              <RefreshCw className={cn("h-3.5 w-3.5", messages.isFetching && "animate-spin")} />
              Refresh
            </Button>
            {isAdmin && (
              <Button
                variant="danger"
                size="sm"
                disabled={total === 0}
                onClick={() => setConfirmMode("all")}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete all
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
        <Card className="h-fit xl:sticky xl:top-20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5 text-muted" /> Filters
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onApply} className="space-y-3">
              <div>
                <Label htmlFor="search">Search all fields</Label>
                <Input
                  id="search"
                  value={draft.search}
                  onChange={(event) => setDraft({ ...draft, search: event.target.value })}
                  placeholder="Subject, body, sender…"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 xl:grid-cols-1">
                <div>
                  <Label htmlFor="from">From</Label>
                  <Input
                    id="from"
                    value={draft.from}
                    onChange={(event) => setDraft({ ...draft, from: event.target.value })}
                    placeholder="sender@example.com"
                  />
                </div>
                <div>
                  <Label htmlFor="to">To</Label>
                  <Input
                    id="to"
                    value={draft.to}
                    onChange={(event) => setDraft({ ...draft, to: event.target.value })}
                    placeholder="recipient@example.com"
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="subject">Subject</Label>
                <Input
                  id="subject"
                  value={draft.subject}
                  onChange={(event) => setDraft({ ...draft, subject: event.target.value })}
                  placeholder="Subject contains…"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="since">Since</Label>
                  <Input
                    id="since"
                    type="date"
                    value={draft.since}
                    onChange={(event) => setDraft({ ...draft, since: event.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="until">Until</Label>
                  <Input
                    id="until"
                    type="date"
                    value={draft.until}
                    onChange={(event) => setDraft({ ...draft, until: event.target.value })}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="attachment">Attachments</Label>
                <Select
                  id="attachment"
                  value={draft.hasAttachment}
                  onChange={(event) =>
                    setDraft({ ...draft, hasAttachment: event.target.value as AttachmentFilter })
                  }
                >
                  <option value="any">Any</option>
                  <option value="yes">With attachments</option>
                  <option value="no">Without attachments</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="read">Read status</Label>
                <Select
                  id="read"
                  value={draft.read}
                  onChange={(event) =>
                    setDraft({ ...draft, read: event.target.value as ReadFilter })
                  }
                >
                  <option value="any">Any</option>
                  <option value="unread">Unread</option>
                  <option value="read">Read</option>
                </Select>
              </div>
              <div className="flex gap-2 pt-1">
                <Button type="submit" size="sm" className="flex-1">
                  Apply filters
                </Button>
                {active && (
                  <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                    <X className="h-3.5 w-3.5" /> Clear
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
            <div className="flex items-center gap-3">
              <p className="text-xs text-muted">
                {formatNumber(total)} result{total === 1 ? "" : "s"}
              </p>
              {selectedCount > 0 && (
                <span className="text-xs text-primary">{selectedCount} selected</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isAdmin && selectedCount > 0 && (
                <Button variant="danger" size="sm" onClick={() => setConfirmMode("selected")}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete selected
                </Button>
              )}
              <Select
                aria-label="Sort messages"
                value={sort}
                onChange={(event) => {
                  setApplied((current) => ({
                    ...current,
                    sort: event.target.value as "date_desc" | "date_asc",
                    start: 0,
                  }));
                  setSelected(new Set());
                }}
                className="w-[150px]"
              >
                <option value="date_desc">Newest first</option>
                <option value="date_asc">Oldest first</option>
              </Select>
            </div>
          </div>

          {messages.isLoading ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 8 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : messages.isError ? (
            <EmptyState
              icon={AlertTriangle}
              title="Could not load the inbox"
              description={(messages.error as Error).message}
              action={<Button onClick={() => void messages.refetch()}>Retry</Button>}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={InboxIcon}
              title={active ? "No messages match these filters" : "Your inbox is empty"}
              description={
                active
                  ? "Try widening the date range or clearing the filters."
                  : "Send an email to your SMTP listener and it will show up here instantly."
              }
              action={
                active ? (
                  <Button variant="outline" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <THead>
                    <TR>
                      <TH className="w-10">
                        <input
                          type="checkbox"
                          aria-label="Select all messages on this page"
                          checked={allSelected}
                          onChange={toggleAll}
                          className="h-3.5 w-3.5 cursor-pointer rounded border-border accent-[var(--primary)]"
                        />
                      </TH>
                      <TH>From</TH>
                      <TH className="hidden lg:table-cell">To</TH>
                      <TH>Subject</TH>
                      <TH>Date</TH>
                      <TH className="hidden xl:table-cell">Size</TH>
                      <TH className="w-8" />
                    </TR>
                  </THead>
                  <TBody>
                    {items.map((message) => (
                      <TR
                        key={message.id}
                        className="cursor-pointer hover:bg-[var(--hover)]"
                        onClick={() => navigate(`/inbox/${message.id}`)}
                      >
                        <TD className="w-10" onClick={(event) => event.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Select ${message.subject || "message"}`}
                            checked={selected.has(message.id)}
                            onChange={() => toggleSelect(message.id)}
                            className="h-3.5 w-3.5 cursor-pointer rounded border-border accent-[var(--primary)]"
                          />
                        </TD>
                        <TD className="max-w-[170px]">{senderCell(message)}</TD>
                        <TD className="hidden max-w-[160px] lg:table-cell">
                          <p className="truncate text-[11px] text-muted">
                            {message.to_addrs.join(", ") || "—"}
                          </p>
                        </TD>
                        <TD className="max-w-[340px]">{subjectCell(message)}</TD>
                        <TD className="whitespace-nowrap text-xs text-muted">
                          {formatShortDate(message.date)}
                        </TD>
                        <TD className="hidden whitespace-nowrap text-xs text-muted xl:table-cell">
                          {formatBytes(message.size)}
                        </TD>
                        <TD>
                          <div className="flex items-center gap-1.5">
                            {message.is_error && (
                              <AlertTriangle className="h-3.5 w-3.5 text-danger" />
                            )}
                            <ChevronRight className="h-3.5 w-3.5 text-muted" />
                          </div>
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>

              <div className="divide-y divide-border md:hidden">
                {items.map((message) => (
                  <div
                    key={message.id}
                    className="flex gap-3 px-4 py-3 active:bg-[var(--hover)]"
                    onClick={() => navigate(`/inbox/${message.id}`)}
                  >
                    <div
                      className="pt-0.5"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Select ${message.subject || "message"}`}
                        checked={selected.has(message.id)}
                        onChange={() => toggleSelect(message.id)}
                        className="h-4 w-4 cursor-pointer rounded border-border accent-[var(--primary)]"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="truncate text-xs font-medium text-foreground">
                          {message.from_name || message.from_addr}
                        </p>
                        <span className="shrink-0 text-[10px] text-muted">
                          {formatShortDate(message.date)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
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
                        {message.preview || message.to_addrs.join(", ")}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5">
                        <span className="text-[10px] text-muted">{formatBytes(message.size)}</span>
                        {message.is_error && <Badge variant="danger">Error</Badge>}
                        {message.is_forwarded && <Badge variant="default">Forwarded</Badge>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <Pagination start={start} limit={limit} total={total} onPageChange={onPage} />
            </>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={confirmMode !== null}
        onClose={() => setConfirmMode(null)}
        onConfirm={() => {
          if (confirmMode === "all") deleteAll.mutate();
          else if (confirmMode === "selected") bulkDelete.mutate(Array.from(selected));
        }}
        title={confirmMode === "all" ? "Delete all messages?" : "Delete selected messages?"}
        description={
          confirmMode === "all"
            ? `This permanently removes all ${formatNumber(total)} captured messages.`
            : `This permanently removes ${selectedCount} selected message${selectedCount === 1 ? "" : "s"}.`
        }
        confirmLabel="Delete"
        destructive
        loading={bulkDelete.isPending || deleteAll.isPending}
      />
    </div>
  );
}
