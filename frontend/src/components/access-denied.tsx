import { ShieldAlert } from "lucide-react";
import { EmptyState } from "./empty-state";

export function AccessDenied() {
  return (
    <div className="rounded-xl border border-border bg-card">
      <EmptyState
        icon={ShieldAlert}
        title="You don't have access to this page"
        description="This area requires elevated permissions. Contact a PyMailHog administrator if you need access."
      />
    </div>
  );
}
