import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Lock,
  Pencil,
  Plus,
  Send,
  Server,
  Star,
  Trash2,
  Zap,
} from "lucide-react";
import type { Encryption, Provider, Relay, RelayInput } from "../types";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { AccessDenied } from "../components/access-denied";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { ConfirmDialog } from "../components/ui/confirm-dialog";
import { Dialog } from "../components/ui/dialog";
import { Input, Label } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import { Table, TBody, TD, TH, THead, TR } from "../components/ui/table";
import { useToast } from "../components/ui/toast";
import { cn, formatDate } from "../utils";

interface RelayForm {
  name: string;
  host: string;
  port: string;
  username: string;
  password: string;
  api_key: string;
  encryption: Encryption;
  provider: Provider;
  sender: string;
  timeout: string;
  is_default: boolean;
}

const EMPTY_FORM: RelayForm = {
  name: "",
  host: "",
  port: "587",
  username: "",
  password: "",
  api_key: "",
  encryption: "starttls",
  provider: "smtp",
  sender: "noreply@pymailhog.dev",
  timeout: "30",
  is_default: false,
};

function formFromRelay(relay: Relay): RelayForm {
  return {
    name: relay.name,
    host: relay.host,
    port: String(relay.port),
    username: relay.username,
    password: "",
    api_key: "",
    encryption: relay.encryption,
    provider: relay.provider,
    sender: relay.sender,
    timeout: String(relay.timeout),
    is_default: relay.is_default,
  };
}

function toPayload(form: RelayForm): RelayInput {
  return {
    name: form.name.trim(),
    // HTTP relays have no SMTP host in the form; keep the API schema satisfied.
    host: form.provider === "http" ? form.host.trim() || "api.resend.com" : form.host.trim(),
    port: Number(form.port) || 587,
    username: form.username.trim(),
    password: form.password,
    api_key: form.api_key.trim(),
    encryption: form.encryption,
    provider: form.provider,
    sender: form.sender.trim(),
    timeout: Number(form.timeout) || 30,
    is_default: form.is_default,
  };
}

export function RelayPage() {
  const { isAdmin, user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Relay | null>(null);
  const [form, setForm] = useState<RelayForm>(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<Relay | null>(null);
  const [testTarget, setTestTarget] = useState<Relay | null>(null);
  const [testRecipient, setTestRecipient] = useState(user?.email ?? "");

  const relays = useQuery({
    queryKey: ["relay"],
    queryFn: api.relay.list,
    enabled: isAdmin,
  });

  if (!isAdmin) return <AccessDenied />;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["relay"] });

  const save = useMutation({
    mutationFn: () =>
      editing ? api.relay.update(editing.id, toPayload(form)) : api.relay.create(toPayload(form)),
    onSuccess: (relay) => {
      toast.success(editing ? "Relay updated" : "Relay created", relay.name);
      setDialogOpen(false);
      setEditing(null);
      invalidate();
    },
    onError: (error: Error) => toast.error("Could not save relay", error.message),
  });

  const remove = useMutation({
    mutationFn: (relay: Relay) => api.relay.remove(relay.id),
    onSuccess: (_result, relay) => {
      toast.success("Relay deleted", relay.name);
      setDeleteTarget(null);
      invalidate();
    },
    onError: (error: Error) => toast.error("Delete failed", error.message),
  });

  const test = useMutation({
    mutationFn: (relay: Relay) => api.relay.testSaved(relay.id),
    onSuccess: (result, relay) =>
      result.ok
        ? toast.success(`Relay "${relay.name}" is reachable`, result.detail)
        : toast.error(`Relay "${relay.name}" test failed`, result.detail),
    onError: (error: Error) => toast.error("Relay test failed", error.message),
  });

  const sendTest = useMutation({
    mutationFn: () => api.relay.sendTest(testTarget?.id as number, testRecipient.trim()),
    onSuccess: (result) => {
      if (result.ok) toast.success("Test email sent", result.detail);
      else toast.error("Test email failed", result.detail);
      setTestTarget(null);
      invalidate();
    },
    onError: (error: Error) => toast.error("Test email failed", error.message),
  });

  const makeDefault = useMutation({
    mutationFn: (relay: Relay) =>
      api.relay.update(relay.id, {
        name: relay.name,
        host: relay.host,
        port: relay.port,
        username: relay.username,
        password: "",
        api_key: "",
        encryption: relay.encryption,
        provider: relay.provider,
        sender: relay.sender,
        timeout: relay.timeout,
        is_default: true,
      }),
    onSuccess: (relay) => {
      toast.success("Default relay updated", relay.name);
      invalidate();
    },
    onError: (error: Error) => toast.error("Could not set default", error.message),
  });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (relay: Relay) => {
    setEditing(relay);
    setForm(formFromRelay(relay));
    setDialogOpen(true);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };

  const rows = relays.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="SMTP Relay"
        description="Forward captured messages to real mailboxes through your own SMTP provider."
        actions={
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-3.5 w-3.5" /> New relay
          </Button>
        }
      />

      <Card className="overflow-hidden">
        {relays.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        ) : relays.isError ? (
          <EmptyState
            icon={AlertTriangle}
            title="Could not load relays"
            description={(relays.error as Error).message}
            action={<Button onClick={() => void relays.refetch()}>Retry</Button>}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Server}
            title="No relays configured"
            description="Add an SMTP provider to release captured messages to real recipients."
            action={
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" /> Add relay
              </Button>
            }
          />
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <THead>
                  <TR>
                    <TH>Relay</TH>
                    <TH>Server</TH>
                    <TH>Sender</TH>
                    <TH>Encryption</TH>
                    <TH>Default</TH>
                    <TH className="text-right">Actions</TH>
                  </TR>
                </THead>
                <TBody>
                  {rows.map((relay) => (
                    <TR key={relay.id} className="hover:bg-[var(--hover)]">
                      <TD>
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-elevated p-1.5 text-muted">
                            <Server className="h-3.5 w-3.5" />
                          </span>
                          <div>
                            <p className="text-xs font-medium text-foreground">{relay.name}</p>
                            <p className="text-[10px] text-muted">
                              {(relay.has_password || relay.has_api_key) && (
                                <Lock className="mr-0.5 inline h-2.5 w-2.5" />
                              )}
                              {relay.provider === "http"
                                ? relay.has_api_key
                                  ? "Resend API key saved"
                                  : "No API key (env fallback)"
                                : relay.username || "No auth"}{" "}
                              · created {formatDate(relay.created_at)}
                            </p>
                          </div>
                        </div>
                      </TD>
                      <TD className="whitespace-nowrap font-mono text-[11px] text-muted">
                        {relay.provider === "http" ? "api.resend.com" : `${relay.host}:${relay.port}`}
                      </TD>
                      <TD className="max-w-[180px] truncate text-xs text-muted">{relay.sender}</TD>
                      <TD>
                        <Badge
                          variant={
                            relay.provider === "http" || relay.encryption !== "none"
                              ? "success"
                              : "warning"
                          }
                        >
                          {relay.provider === "http" ? "http" : relay.encryption}
                        </Badge>
                      </TD>
                      <TD>
                        {relay.is_default ? (
                          <Badge variant="info">
                            <Star className="h-3 w-3" /> Default
                          </Badge>
                        ) : (
                          <button
                            onClick={() => makeDefault.mutate(relay)}
                            disabled={makeDefault.isPending}
                            className="text-[11px] text-muted underline-offset-2 hover:text-primary hover:underline disabled:opacity-50"
                          >
                            Set default
                          </button>
                        )}
                      </TD>
                      <TD>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Test connection"
                            onClick={() => test.mutate(relay)}
                            disabled={test.isPending}
                          >
                            <Zap
                              className={cn(
                                "h-3.5 w-3.5",
                                test.isPending && test.variables?.id === relay.id && "animate-pulse",
                              )}
                            />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Send test email"
                            onClick={() => {
                              setTestRecipient(user?.email ?? "");
                              setTestTarget(relay);
                            }}
                          >
                            <Send className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Edit relay"
                            onClick={() => openEdit(relay)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Delete relay"
                            className="text-danger hover:bg-danger/10"
                            onClick={() => setDeleteTarget(relay)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>

            <ul className="divide-y divide-border md:hidden">
              {rows.map((relay) => (
                <li key={relay.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-foreground">{relay.name}</p>
                      <p className="font-mono text-[11px] text-muted">
                        {relay.provider === "http" ? "api.resend.com" : `${relay.host}:${relay.port}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-end gap-1">
                      {relay.is_default && <Badge variant="info">Default</Badge>}
                      <Badge
                        variant={
                          relay.provider === "http" || relay.encryption !== "none" ? "success" : "warning"
                        }
                      >
                        {relay.provider === "http" ? "http" : relay.encryption}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => test.mutate(relay)}
                      disabled={test.isPending}
                    >
                      <Zap className="h-3.5 w-3.5" /> Test
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setTestRecipient(user?.email ?? "");
                        setTestTarget(relay);
                      }}
                    >
                      <Send className="h-3.5 w-3.5" /> Send test
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => openEdit(relay)}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Button>
                    {!relay.is_default && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => makeDefault.mutate(relay)}
                        disabled={makeDefault.isPending}
                      >
                        <Star className="h-3.5 w-3.5" /> Default
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger"
                      onClick={() => setDeleteTarget(relay)}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? `Edit ${editing.name}` : "New relay"}
        description="Credentials are encrypted at rest by the backend."
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" form="relay-form" loading={save.isPending}>
              {editing ? "Save changes" : "Create relay"}
            </Button>
          </>
        }
      >
        <form id="relay-form" onSubmit={onSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="relay-name">Name</Label>
              <Input
                id="relay-name"
                required
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                placeholder="Production SMTP"
              />
            </div>
            <div>
              <Label htmlFor="relay-provider">Provider</Label>
              <Select
                id="relay-provider"
                value={form.provider}
                onChange={(event) => setForm({ ...form, provider: event.target.value as Provider })}
              >
                <option value="smtp">SMTP</option>
                <option value="http">HTTP (Resend)</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="relay-sender">Sender address</Label>
              <Input
                id="relay-sender"
                type="email"
                required
                value={form.sender}
                onChange={(event) => setForm({ ...form, sender: event.target.value })}
                placeholder="noreply@example.com"
              />
            </div>
            {form.provider === "http" && (
              <div>
                <Label htmlFor="relay-api-key">Resend API key</Label>
                <Input
                  id="relay-api-key"
                  type="password"
                  autoComplete="new-password"
                  value={form.api_key}
                  onChange={(event) => setForm({ ...form, api_key: event.target.value })}
                  placeholder={
                    editing?.has_api_key
                      ? "Leave blank to keep current"
                      : "re_... (blank = RESEND_API_KEY env)"
                  }
                />
              </div>
            )}
            {form.provider === "smtp" && (
              <>
                <div>
                  <Label htmlFor="relay-host">Host</Label>
                  <Input
                    id="relay-host"
                    required
                    value={form.host}
                    onChange={(event) => setForm({ ...form, host: event.target.value })}
                    placeholder="smtp.example.com"
                  />
                </div>
                <div>
                  <Label htmlFor="relay-port">Port</Label>
                  <Input
                    id="relay-port"
                    type="number"
                    min={1}
                    max={65535}
                    required
                    value={form.port}
                    onChange={(event) => setForm({ ...form, port: event.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="relay-username">Username</Label>
                  <Input
                    id="relay-username"
                    autoComplete="off"
                    value={form.username}
                    onChange={(event) => setForm({ ...form, username: event.target.value })}
                    placeholder="Optional"
                  />
                </div>
                <div>
                  <Label htmlFor="relay-password">Password</Label>
                  <Input
                    id="relay-password"
                    type="password"
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(event) => setForm({ ...form, password: event.target.value })}
                    placeholder={editing?.has_password ? "Leave blank to keep current" : "Optional"}
                  />
                </div>
                <div>
                  <Label htmlFor="relay-encryption">Encryption</Label>
                  <Select
                    id="relay-encryption"
                    value={form.encryption}
                    onChange={(event) =>
                      setForm({ ...form, encryption: event.target.value as Encryption })
                    }
                  >
                    <option value="none">None</option>
                    <option value="starttls">STARTTLS</option>
                    <option value="ssl">SSL / TLS</option>
                  </Select>
                </div>
              </>
            )}
            <div>
              <Label htmlFor="relay-timeout">Timeout (seconds)</Label>
              <Input
                id="relay-timeout"
                type="number"
                min={1}
                max={300}
                value={form.timeout}
                onChange={(event) => setForm({ ...form, timeout: event.target.value })}
              />
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={form.is_default}
              onChange={(event) => setForm({ ...form, is_default: event.target.checked })}
              className="h-4 w-4 rounded border-border accent-[var(--primary)]"
            />
            Use this relay by default
          </label>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(testTarget)}
        onClose={() => setTestTarget(null)}
        title="Send a test email"
        description={
          testTarget
            ? testTarget.provider === "http"
              ? `Send through ${testTarget.name} via Resend.`
              : `Send through ${testTarget.name} (${testTarget.host}:${testTarget.port}).`
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setTestTarget(null)} disabled={sendTest.isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => sendTest.mutate()}
              loading={sendTest.isPending}
              disabled={!testRecipient.trim()}
            >
              <Send className="h-4 w-4" /> Send
            </Button>
          </>
        }
      >
        <div>
          <Label htmlFor="test-recipient">Recipient</Label>
          <Input
            id="test-recipient"
            type="email"
            value={testRecipient}
            onChange={(event) => setTestRecipient(event.target.value)}
            placeholder="you@example.com"
          />
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget)}
        title="Delete relay?"
        description={`This removes "${deleteTarget?.name ?? ""}". Messages will no longer be releasable through it.`}
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
      />
    </div>
  );
}
