import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileText,
  Inbox as InboxIcon,
  ListTree,
  Paperclip,
  Reply,
  Send,
  Trash2,
} from "lucide-react";
import type { Attachment } from "../types";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { EmptyState } from "../components/empty-state";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { ConfirmDialog } from "../components/ui/confirm-dialog";
import { Dialog } from "../components/ui/dialog";
import { Input, Label } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import { Tabs } from "../components/ui/tabs";
import { useToast } from "../components/ui/toast";
import { cn, formatBytes, formatDate } from "../utils";

function AddressList({ items }: { items: string[] }) {
  const toast = useToast();
  if (!items.length) return <span className="text-muted">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {items.map((address) => (
        <button
          key={address}
          type="button"
          title={`Copy ${address}`}
          onClick={() => {
            navigator.clipboard
              .writeText(address)
              .then(() => toast.success("Address copied", address))
              .catch(() => toast.error("Could not copy to clipboard"));
          }}
          className="break-all rounded border border-border bg-elevated px-1.5 py-0.5 text-left font-mono text-[11px] text-foreground hover:border-primary/50"
        >
          {address}
        </button>
      ))}
    </div>
  );
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">{label}</p>
      <div className="mt-1 text-xs text-foreground">{children}</div>
    </div>
  );
}

export function EmailDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { isAdmin, user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const markedRef = useRef<string | null>(null);

  const [tab, setTab] = useState("html");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [relayId, setRelayId] = useState("");
  const [recipient, setRecipient] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [downloadingAttachment, setDownloadingAttachment] = useState<number | null>(null);

  const message = useQuery({
    queryKey: ["message", id],
    queryFn: () => api.messages.get(id as string),
    enabled: Boolean(id),
  });

  const relays = useQuery({
    queryKey: ["relay"],
    queryFn: api.relay.list,
    enabled: isAdmin && releaseOpen,
  });

  const markRead = useMutation({
    mutationFn: () => api.messages.update(id as string, { is_read: true }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["message", id], updated);
      queryClient.invalidateQueries({ queryKey: ["messages"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
  });

  useEffect(() => {
    const data = message.data;
    if (!data) return;
    if (!data.is_read && markedRef.current !== data.id) {
      markedRef.current = data.id;
      markRead.mutate();
    }
    setTab(data.html ? "html" : data.text ? "text" : data.raw ? "raw" : "headers");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message.data?.id, message.data?.html]);

  const deleteMessage = useMutation({
    mutationFn: () => api.messages.remove(id as string),
    onSuccess: (res) => {
      toast.success("Message deleted", res.detail);
      queryClient.invalidateQueries({ queryKey: ["messages"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      queryClient.removeQueries({ queryKey: ["message", id] });
      navigate("/inbox", { replace: true });
    },
    onError: (error: Error) => toast.error("Delete failed", error.message),
  });

  const release = useMutation({
    mutationFn: () =>
      api.messages.release(id as string, {
        relay_id: relayId ? Number(relayId) : undefined,
        to: recipient.trim() || undefined,
      }),
    onSuccess: (result) => {
      if (result.ok) {
        toast.success("Message released", `${result.detail} (${result.attempts} attempt${result.attempts === 1 ? "" : "s"})`);
      } else {
        toast.error("Release failed", result.detail);
      }
      setReleaseOpen(false);
      queryClient.invalidateQueries({ queryKey: ["messages"] });
      queryClient.invalidateQueries({ queryKey: ["message", id] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
    },
    onError: (error: Error) => toast.error("Release failed", error.message),
  });

  const openRelease = () => {
    const data = message.data;
    setRecipient(data?.to_addrs?.[0] ?? "");
    setRelayId("");
    setReleaseOpen(true);
  };

  const openReply = () => {
    const data = message.data;
    if (!data) return;
    const target = data.reply_to || data.from_addr || "";
    const subject = data.subject || "";
    const replySubject = /^re:/i.test(subject) ? subject : `Re: ${subject}`;
    navigate(
      `/send?to=${encodeURIComponent(target)}&subject=${encodeURIComponent(replySubject)}`,
    );
  };

  const downloadEml = async () => {
    if (!id) return;
    setDownloading(true);
    try {
      await api.messages.download(id);
    } catch (error) {
      toast.error("Download failed", (error as Error).message);
    } finally {
      setDownloading(false);
    }
  };

  const downloadAttachment = async (attachment: Attachment) => {
    if (!id) return;
    setDownloadingAttachment(attachment.index);
    try {
      await api.messages.downloadAttachment(id, attachment);
    } catch (error) {
      toast.error("Download failed", (error as Error).message);
    } finally {
      setDownloadingAttachment(null);
    }
  };

  if (message.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-[480px] w-full" />
      </div>
    );
  }

  if (message.isError || !message.data) {
    return (
      <div className="rounded-xl border border-border bg-card">
        <EmptyState
          icon={AlertTriangle}
          title="Message not found"
          description={(message.error as Error | null)?.message ?? "This message may have been deleted."}
          action={
            <Link to="/inbox">
              <Button variant="outline">
                <ArrowLeft className="h-4 w-4" /> Back to inbox
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  const data = message.data;
  const attachments = data.attachments ?? [];
  const headerEntries = Object.entries(data.headers ?? {});

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/inbox"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to inbox
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Button variant="outline" size="sm" onClick={openReply}>
              <Reply className="h-3.5 w-3.5" /> Reply
            </Button>
          )}
          {isAdmin && (
            <Button variant="outline" size="sm" onClick={openRelease}>
              <Send className="h-3.5 w-3.5" /> Release
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => void downloadEml()} loading={downloading}>
            <Download className="h-3.5 w-3.5" /> Download .eml
          </Button>
          {isAdmin && (
            <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="break-words text-lg font-semibold text-foreground sm:text-xl">
                {data.subject || "(no subject)"}
              </h1>
              <p className="mt-1 text-xs text-muted">
                From <span className="text-foreground">{data.from_name || data.from_addr}</span>{" "}
                &lt;{data.from_addr}&gt; · {formatDate(data.date)}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant={data.is_read ? "default" : "info"}>
                {data.is_read ? "Read" : "Unread"}
              </Badge>
              {data.is_error && (
                <Badge variant="danger">
                  <AlertTriangle className="h-3 w-3" /> Error
                </Badge>
              )}
              {data.is_forwarded && <Badge variant="success">Forwarded</Badge>}
              {data.has_attachments && (
                <Badge variant="warning">
                  <Paperclip className="h-3 w-3" /> {data.attachment_count}
                </Badge>
              )}
            </div>
          </div>

          <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2 xl:grid-cols-4">
            <Meta label="To">
              <AddressList items={data.to_addrs} />
            </Meta>
            <Meta label="Cc">
              <AddressList items={data.cc} />
            </Meta>
            <Meta label="Bcc">
              <AddressList items={data.bcc} />
            </Meta>
            <Meta label="Reply-To">
              {data.reply_to ? (
                <AddressList items={[data.reply_to]} />
              ) : (
                <span className="text-muted">—</span>
              )}
            </Meta>
            <Meta label="Date">{formatDate(data.date)}</Meta>
            <Meta label="Size">{formatBytes(data.size)}</Meta>
            <Meta label="Content-Type">
              <span className="break-all font-mono text-[11px]">{data.content_type || "—"}</span>
            </Meta>
            <Meta label="Message-ID">
              <div className="flex items-start gap-1.5">
                <span className="break-all font-mono text-[11px]">{data.message_id || "—"}</span>
                {data.message_id && (
                  <button
                    onClick={() =>
                      navigator.clipboard
                        .writeText(data.message_id as string)
                        .then(() => toast.success("Message-ID copied"))
                        .catch(() => toast.error("Could not copy to clipboard"))
                    }
                    className="shrink-0 text-muted hover:text-foreground"
                    aria-label="Copy Message-ID"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                )}
              </div>
            </Meta>
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <div className="border-b border-border p-3">
          <Tabs
            items={[
              { value: "html", label: "HTML", icon: Eye },
              { value: "text", label: "Plain Text", icon: FileText },
              { value: "raw", label: "Raw", icon: Code2 },
              { value: "headers", label: "Headers", icon: ListTree },
              {
                value: "attachments",
                label: "Attachments",
                icon: Paperclip,
                count: attachments.length,
              },
            ]}
            value={tab}
            onChange={setTab}
            className="w-fit border-0 bg-transparent p-0"
          />
        </div>

        {tab === "html" &&
          (data.html ? (
            <div className="space-y-2 p-3">
              <div className="flex items-center gap-1.5 text-[10px] text-muted">
                <Eye className="h-3 w-3" /> Rendered in a sandboxed iframe · scripts disabled
              </div>
              <iframe
                title="Email HTML content"
                sandbox=""
                srcDoc={data.html}
                referrerPolicy="no-referrer"
                className="h-[560px] w-full rounded-lg border border-border bg-white"
              />
            </div>
          ) : (
            <EmptyState icon={Code2} title="No HTML body" description="This message only has a plain text body." />
          ))}

        {tab === "text" &&
          (data.text ? (
            <pre className="max-h-[620px] overflow-auto whitespace-pre-wrap break-words p-5 font-mono text-xs leading-relaxed text-foreground">
              {data.text}
            </pre>
          ) : (
            <EmptyState icon={FileText} title="No plain text body" description="This message only has an HTML body." />
          ))}

        {tab === "raw" && (
          <pre className="max-h-[620px] overflow-auto whitespace-pre-wrap break-words p-5 font-mono text-[11px] leading-relaxed text-muted">
            {data.raw || "No raw source available."}
          </pre>
        )}

        {tab === "headers" && (
          <div className="max-h-[620px] overflow-auto">
            {headerEntries.length === 0 ? (
              <EmptyState icon={ListTree} title="No headers" />
            ) : (
              <table className="w-full text-xs">
                <tbody className="divide-y divide-border">
                  {headerEntries.map(([name, values]) => (
                    <tr key={name} className="align-top">
                      <td className="w-48 break-all px-4 py-2.5 font-mono text-[11px] font-semibold text-primary">
                        {name}
                      </td>
                      <td className="break-all px-4 py-2.5 font-mono text-[11px] text-foreground">
                        {values.join(", ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {tab === "attachments" &&
          (attachments.length === 0 ? (
            <EmptyState
              icon={Paperclip}
              title="No attachments"
              description="This message was delivered without any files."
            />
          ) : (
            <ul className="divide-y divide-border">
              {attachments.map((attachment) => (
                <li
                  key={attachment.index}
                  className="flex flex-wrap items-center gap-3 px-4 py-3"
                >
                  <span className="rounded-lg bg-elevated p-2 text-muted">
                    <Paperclip className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground">
                      {attachment.filename}
                    </p>
                    <p className="text-[10px] text-muted">
                      {attachment.content_type} · {formatBytes(attachment.size)}
                      {attachment.is_inline ? " · inline" : ""}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    loading={downloadingAttachment === attachment.index}
                    onClick={() => void downloadAttachment(attachment)}
                  >
                    <Download className="h-3.5 w-3.5" /> Download
                  </Button>
                </li>
              ))}
            </ul>
          ))}
      </Card>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => deleteMessage.mutate()}
        title="Delete this message?"
        description="This permanently removes the message and its attachments."
        confirmLabel="Delete"
        destructive
        loading={deleteMessage.isPending}
      />

      <Dialog
        open={releaseOpen}
        onClose={() => setReleaseOpen(false)}
        title="Release message"
        description="Send this captured message through a configured SMTP relay."
        footer={
          <>
            <Button variant="outline" onClick={() => setReleaseOpen(false)} disabled={release.isPending}>
              Cancel
            </Button>
            <Button onClick={() => release.mutate()} loading={release.isPending}>
              <Send className="h-4 w-4" /> Release
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <Label htmlFor="relay">Relay</Label>
            <Select
              id="relay"
              value={relayId}
              onChange={(event) => setRelayId(event.target.value)}
              disabled={relays.isLoading}
            >
              <option value="">Default relay</option>
              {relays.data?.map((relay) => (
                <option key={relay.id} value={relay.id}>
                  {relay.name} · {relay.host}:{relay.port}
                  {relay.is_default ? " (default)" : ""}
                </option>
              ))}
            </Select>
            {relays.isError && (
              <p className="mt-1.5 text-[11px] text-danger">
                Could not load relays.{" "}
                <Link to="/relay" className="underline">
                  Manage relays
                </Link>
              </p>
            )}
            {relays.data && relays.data.length === 0 && (
              <p className="mt-1.5 text-[11px] text-warning">
                No relays configured.{" "}
                <Link to="/relay" className="underline">
                  Add a relay first
                </Link>
                .
              </p>
            )}
          </div>
          <div>
            <Label htmlFor="recipient">Recipient</Label>
            <Input
              id="recipient"
              type="email"
              value={recipient}
              onChange={(event) => setRecipient(event.target.value)}
              placeholder="recipient@example.com"
            />
            <p className="mt-1.5 text-[10px] text-muted">
              Leave as-is to deliver to the original recipient.
            </p>
          </div>
          {data.is_forwarded && (
            <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-[11px] text-success">
              <Check className="h-3.5 w-3.5" /> This message has already been released once.
            </div>
          )}
        </div>
      </Dialog>

      {!isAdmin && (
        <p className="flex items-center gap-1.5 text-[10px] text-muted">
          <InboxIcon className="h-3 w-3" /> Signed in as {user?.role ?? "viewer"} — release and
          delete require an admin role.
        </p>
      )}
    </div>
  );
}
