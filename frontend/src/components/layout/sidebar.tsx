import { NavLink } from "react-router-dom";
import {
  Activity,
  Code2,
  Database,
  Inbox,
  LayoutDashboard,
  Mail,
  MailPlus,
  Send,
  Server,
  Settings,
  Users,
  X,
} from "lucide-react";
import { cn } from "../../utils";
import { useAuth } from "../../hooks/useAuth";

interface NavItem {
  to: string;
  label: string;
  icon: typeof Inbox;
  admin?: boolean;
  superadmin?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/inbox", label: "Inbox", icon: Inbox },
  { to: "/send", label: "Send", icon: MailPlus, admin: true },
  { to: "/smtp", label: "SMTP Server", icon: Server },
  { to: "/relay", label: "SMTP Relay", icon: Send, admin: true },
  { to: "/storage", label: "Email Storage", icon: Database },
  { to: "/developers", label: "API Management", icon: Code2 },
  { to: "/activity", label: "Activity Logs", icon: Activity, admin: true },
  { to: "/users", label: "Users", icon: Users, superadmin: true },
  { to: "/settings", label: "Settings", icon: Settings },
];

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

export function Sidebar({ open, onClose }: SidebarProps) {
  const { isAdmin, isSuperadmin } = useAuth();

  const items = NAV_ITEMS.filter((item) => {
    if (item.superadmin) return isSuperadmin;
    if (item.admin) return isAdmin;
    return true;
  });

  return (
    <>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-border bg-card transition-transform duration-200 lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-border px-5">
          <NavLink to="/" className="flex items-center gap-2.5" onClick={onClose}>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white shadow-sm">
              <Mail className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold tracking-tight text-foreground">
              PyMailHog
            </span>
          </NavLink>
          <button
            onClick={onClose}
            className="text-muted hover:text-foreground lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          <p className="px-3 pb-2 pt-1 text-[10px] font-semibold uppercase tracking-widest text-muted/70">
            Workspace
          </p>
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === "/"}
                onClick={onClose}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary/10 text-primary"
                      : "text-muted hover:bg-[var(--hover)] hover:text-foreground",
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
                {item.admin && (
                  <span className="ml-auto rounded bg-elevated px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-muted">
                    admin
                  </span>
                )}
                {item.superadmin && (
                  <span className="ml-auto rounded bg-elevated px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-muted">
                    super
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-border p-4">
          <div className="flex items-center gap-2 rounded-lg bg-elevated px-3 py-2.5">
            <Mail className="h-3.5 w-3.5 text-muted" />
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-foreground">Mail testing mode</p>
              <p className="truncate text-[10px] text-muted">Capture · Inspect · Relay</p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
