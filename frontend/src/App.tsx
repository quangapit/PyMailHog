import { Navigate, Route, Routes } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "./hooks/useAuth";
import { AppLayout } from "./layouts/app-layout";
import { LoginPage } from "./pages/login";
import { DashboardPage } from "./pages/dashboard";
import { InboxPage } from "./pages/inbox";
import { SendPage } from "./pages/send";
import { EmailDetailPage } from "./pages/email-detail";
import { SmtpServerPage } from "./pages/smtp-server";
import { RelayPage } from "./pages/relay";
import { StoragePage } from "./pages/storage";
import { ApiManagementPage } from "./pages/api-management";
import { ActivityLogsPage } from "./pages/activity-logs";
import { UsersPage } from "./pages/users";
import { SettingsPage } from "./pages/settings";
import { NotFoundPage } from "./pages/not-found";

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-3 text-muted">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
        <p className="text-sm">Loading PyMailHog…</p>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="inbox" element={<InboxPage />} />
        <Route path="inbox/:id" element={<EmailDetailPage />} />
        <Route path="send" element={<SendPage />} />
        <Route path="smtp" element={<SmtpServerPage />} />
        <Route path="relay" element={<RelayPage />} />
        <Route path="storage" element={<StoragePage />} />
        <Route path="developers" element={<ApiManagementPage />} />
        <Route path="activity" element={<ActivityLogsPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
