import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { API_BASE, getAccessToken } from "../services/api";
import type { RealtimeEvent } from "../types";
import { useAuth } from "./useAuth";

const EVENT_TYPES = [
  "email.received",
  "email.deleted",
  "email.updated",
  "smtp.connected",
  "smtp.disconnected",
  "smtp.error",
  "relay.success",
  "relay.failed",
];

interface EventsContextValue {
  events: RealtimeEvent[];
  connected: boolean;
}

const EventsContext = createContext<EventsContextValue>({ events: [], connected: false });

export function EventsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [events, setEvents] = useState<RealtimeEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!user) {
      setConnected(false);
      return;
    }
    const token = getAccessToken();
    if (!token) return;

    const source = new EventSource(
      `${API_BASE}/api/v1/events?token=${encodeURIComponent(token)}`,
    );
    sourceRef.current = source;

    source.onopen = () => setConnected(true);
    source.onerror = () => setConnected(false);

    const handle = (raw: MessageEvent<string>) => {
      let payload: RealtimeEvent;
      try {
        payload = JSON.parse(raw.data) as RealtimeEvent;
      } catch {
        return;
      }
      setEvents((current) => [payload, ...current].slice(0, 50));

      if (payload.type.startsWith("email.")) {
        queryClient.invalidateQueries({ queryKey: ["messages"] });
        queryClient.invalidateQueries({ queryKey: ["stats"] });
        if (payload.type !== "email.received") {
          const id = (payload.data as { id?: string } | null)?.id;
          if (id) queryClient.invalidateQueries({ queryKey: ["message", id] });
        }
      }
      if (payload.type.startsWith("smtp.")) {
        queryClient.invalidateQueries({ queryKey: ["smtp"] });
      }
      if (payload.type.startsWith("relay.")) {
        queryClient.invalidateQueries({ queryKey: ["relay"] });
      }
    };

    for (const type of EVENT_TYPES) {
      source.addEventListener(type, handle as EventListener);
    }
    source.onmessage = handle;

    return () => {
      source.close();
      sourceRef.current = null;
      setConnected(false);
    };
  }, [user, queryClient]);

  const value = useMemo(() => ({ events, connected }), [events, connected]);

  return <EventsContext.Provider value={value}>{children}</EventsContext.Provider>;
}

export function useEvents(): EventsContextValue {
  return useContext(EventsContext);
}
