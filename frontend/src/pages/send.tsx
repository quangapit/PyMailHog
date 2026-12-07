import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, MailPlus, Send } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../services/api";
import { useAuth } from "../hooks/useAuth";
import { AccessDenied } from "../components/access-denied";
import { EmptyState } from "../components/empty-state";
import { PageHeader } from "../components/page-header";
import { Button } from "../components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/ui/card";
import { Input, Label, Textarea } from "../components/ui/input";
import { Select } from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import { useToast } from "../components/ui/toast";

export function SendPage() {
  const { isAdmin } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const [relayId, setRelayId] = useState("");
  const [to, setTo] = useState(params.get("to") ?? "");
  const [subject, setSubject] = useState(params.get("subject") ?? "");
  const [body, setBody] = useState("");

  const relays = useQuery({
    queryKey: ["relay"],
    queryFn: api.relay.list,
    enabled: isAdmin,
  });

  useEffect(() => {
    if (relayId || !relays.data?.length) return;
    const preferred = relays.data.find((relay) => relay.is_default) ?? relays.data[0];
    setRelayId(String(preferred.id));
  }, [relays.data, relayId]);

  const selected = relays.data?.find((relay) => String(relay.id) === relayId);

  const send = useMutation({
    mutationFn: () =>
      api.relay.send({
        relay_id: Number(relayId),
        to: to.trim(),
        subject: subject.trim(),
        body,
      }),
    onSuccess: (result) => {
      if (result.ok) {
        toast.success("Email sent", result.detail);
        setSubject("");
        setBody("");
      } else {
        toast.error("Send failed", result.detail);
      }
    },
    onError: (error: Error) => toast.error("Send failed", error.message),
  });

  if (!isAdmin) return <AccessDenied />;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!selected) return toast.error("No relay configured", "Add a relay first.");
    if (!to.trim()) return toast.error("Recipient required", "Enter a destination address.");
    send.mutate();
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Send"
        description="Compose a message and deliver it through a configured SMTP relay."
      />

      {relays.isLoading ? (
        <Skeleton className="h-72" />
      ) : relays.isError ? (
        <Card>
          <EmptyState
            icon={AlertTriangle}
            title="Could not load relays"
            description={(relays.error as Error | null)?.message ?? "Check the backend connection."}
            action={<Button onClick={() => void relays.refetch()}>Retry</Button>}
          />
        </Card>
      ) : !relays.data?.length ? (
        <Card>
          <EmptyState
            icon={MailPlus}
            title="No relay configured"
            description="Sending needs an SMTP relay. Configure one first, then come back here."
            action={<Button onClick={() => navigate("/relay")}>Open SMTP Relay</Button>}
          />
        </Card>
      ) : (
        <form onSubmit={submit} className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>New message</CardTitle>
              <CardDescription>Plain-text email sent through the selected relay.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="send-to">To</Label>
                <Input
                  id="send-to"
                  type="email"
                  required
                  placeholder="recipient@example.com"
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="send-subject">Subject</Label>
                <Input
                  id="send-subject"
                  placeholder="Subject"
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="send-body">Message</Label>
                <Textarea
                  id="send-body"
                  rows={14}
                  placeholder="Write your message…"
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                />
              </div>
              <div className="flex justify-end">
                <Button type="submit" loading={send.isPending}>
                  <Send className="h-4 w-4" /> Send email
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Delivery</CardTitle>
              <CardDescription>The relay decides the sending account.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="send-relay">Relay</Label>
                <Select
                  id="send-relay"
                  value={relayId}
                  onChange={(event) => setRelayId(event.target.value)}
                >
                  {relays.data.map((relay) => (
                    <option key={relay.id} value={relay.id}>
                      {relay.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="rounded-lg border border-border bg-background/40 p-3 text-xs">
                <p className="text-muted">From</p>
                <p className="mt-1 break-all font-mono text-[11px] text-foreground">
                  {selected?.sender ?? "—"}
                </p>
              </div>
              <p className="text-[11px] leading-relaxed text-muted">
                Replies go to the relay account's own mailbox, not to this Inbox. To capture
                inbound mail, send it to the SMTP listener on port 1025.
              </p>
            </CardContent>
          </Card>
        </form>
      )}
    </div>
  );
}
