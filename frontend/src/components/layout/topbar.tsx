import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  Wifi,
  WifiOff,
} from "lucide-react";
import { api } from "../../services/api";
import { useAuth } from "../../hooks/useAuth";
import { useEvents } from "../../hooks/useEvents";
import { useTheme } from "../../stores/theme";
import { cn, initials, timeAgo } from "../../utils";
import { Button } from "../ui/button";
import { StatusDot } from "../status-dot";

const eventLabels: Record<string, string> = {
  "email.received": "Email received",
  "email.deleted": "Email deleted",
  "email.updated": "Email updated",
  "smtp.connected": "SMTP client connected",
  "smtp.disconnected": "SMTP client disconnected",
  "smtp.error": "SMTP error",
  "relay.success": "Relay delivered",
  "relay.failed": "Relay failed",
};

interface TopbarProps {
  onOpenSidebar: () => void;
}

export function Topbar({ onOpenSidebar }: TopbarProps) {
  const { user, logout } = useAuth();
  const { events, connected } = useEvents();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const smtp = useQuery({
    queryKey: ["smtp", "status"],
    queryFn: api.smtp.status,
    refetchInterval: 15_000,
    staleTime: 10_000,
  });

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    const query = search.trim();
    navigate(query ? `/inbox?search=${encodeURIComponent(query)}` : "/inbox");
  };

  const smtpRunning = smtp.data?.running;
  const recent = events.slice(0, 5);

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
        <button
          onClick={onOpenSidebar}
          className="rounded-lg p-2 text-muted hover:bg-[var(--hover)] hover:text-foreground lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" />
        </button>

        <form onSubmit={onSearch} className="relative hidden max-w-md flex-1 sm:block">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search emails…"
            aria-label="Search emails"
            className="h-9 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-sm text-foreground placeholder:text-muted/70 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </form>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <div className="hidden items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs text-muted md:flex">
            <StatusDot
              status={smtp.isError ? "down" : smtpRunning ? "up" : "disabled"}
              pulse={Boolean(smtpRunning)}
            />
            <span>{smtp.isError ? "Backend offline" : smtpRunning ? "SMTP online" : "SMTP stopped"}</span>
            {smtp.data && <span className="text-muted/70">:{smtp.data.port}</span>}
          </div>

          <div
            className={cn(
              "hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] sm:flex",
              connected
                ? "border-success/30 bg-success/10 text-success"
                : "border-border bg-card text-muted",
            )}
            title={connected ? "Realtime stream connected" : "Realtime stream disconnected"}
          >
            {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {connected ? "Live" : "Offline"}
          </div>

          <div className="relative">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Notifications"
              onClick={() => setNotificationsOpen((open) => !open)}
            >
              <Bell className="h-4 w-4" />
              {recent.length > 0 && (
                <span className="absolute right-1.5 top-1.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-primary px-0.5 text-[9px] font-semibold text-white">
                  {recent.length}
                </span>
              )}
            </Button>
            {notificationsOpen && (
              <>
                <button
                  className="fixed inset-0 z-40 cursor-default"
                  onClick={() => setNotificationsOpen(false)}
                  aria-hidden="true"
                />
                <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
                  <div className="flex items-center justify-between border-b border-border px-4 py-3">
                    <p className="text-sm font-semibold text-foreground">Notifications</p>
                    <span className="text-[10px] uppercase tracking-wide text-muted">Realtime</span>
                  </div>
                  {recent.length === 0 ? (
                    <p className="px-4 py-8 text-center text-xs text-muted">
                      No recent activity yet.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border">
                      {recent.map((event, index) => (
                        <li
                          key={`${event.timestamp}-${index}`}
                          className="flex items-start gap-3 px-4 py-3"
                        >
                          <span
                            className={cn(
                              "mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full",
                              event.type.includes("error") || event.type.includes("failed")
                                ? "bg-danger"
                                : event.type.includes("received") ||
                                    event.type.includes("success") ||
                                    event.type.includes("connected")
                                  ? "bg-success"
                                  : "bg-primary",
                            )}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-foreground">
                              {eventLabels[event.type] ?? event.type}
                            </p>
                            <p className="text-[10px] text-muted">{timeAgo(event.timestamp)}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            )}
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>

          <div className="relative">
            <button
              onClick={() => setProfileOpen((open) => !open)}
              className="flex items-center gap-2 rounded-lg p-1 hover:bg-[var(--hover)]"
              aria-label="Open profile menu"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary ring-1 ring-primary/30">
                {initials(user?.full_name ?? "", user?.email)}
              </span>
              <span className="hidden text-left sm:block">
                <span className="block max-w-[140px] truncate text-xs font-medium text-foreground">
                  {user?.full_name || user?.email}
                </span>
                <span className="block text-[10px] capitalize text-muted">{user?.role}</span>
              </span>
            </button>
            {profileOpen && (
              <>
                <button
                  className="fixed inset-0 z-40 cursor-default"
                  onClick={() => setProfileOpen(false)}
                  aria-hidden="true"
                />
                <div className="absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-xl border border-border bg-card shadow-2xl">
                  <div className="border-b border-border px-4 py-3">
                    <p className="truncate text-sm font-medium text-foreground">
                      {user?.full_name || "Account"}
                    </p>
                    <p className="truncate text-xs text-muted">{user?.email}</p>
                    <p className="mt-1 text-[10px] uppercase tracking-wide text-primary">
                      {user?.role}
                    </p>
                  </div>
                  <div className="p-1">
                    <Link
                      to="/settings"
                      onClick={() => setProfileOpen(false)}
                      className="block rounded-md px-3 py-2 text-xs text-muted hover:bg-[var(--hover)] hover:text-foreground"
                    >
                      Settings
                    </Link>
                    <button
                      onClick={() => {
                        setProfileOpen(false);
                        void logout();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs text-danger hover:bg-danger/10"
                    >
                      <LogOut className="h-3.5 w-3.5" /> Sign out
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
