import { Link } from "react-router-dom";
import { MailQuestion } from "lucide-react";
import { EmptyState } from "../components/empty-state";
import { Button } from "../components/ui/button";

export function NotFoundPage() {
  return (
    <div className="rounded-xl border border-border bg-card">
      <EmptyState
        icon={MailQuestion}
        title="Page not found"
        description="The page you are looking for doesn't exist or has moved."
        action={
          <Link to="/">
            <Button>Back to dashboard</Button>
          </Link>
        }
      />
    </div>
  );
}
