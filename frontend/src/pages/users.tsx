import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Pencil, Trash2, UserPlus, Users } from "lucide-react";
import type { Role, User } from "../types";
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
import { formatDate, initials } from "../utils";

interface CreateForm {
  email: string;
  full_name: string;
  password: string;
  role: Role;
}

interface EditForm {
  full_name: string;
  role: Role;
  is_active: boolean;
  password: string;
}

const EMPTY_CREATE: CreateForm = { email: "", full_name: "", password: "", role: "viewer" };

function roleVariant(role: Role) {
  if (role === "superadmin") return "warning" as const;
  if (role === "admin") return "info" as const;
  return "default" as const;
}

export function UsersPage() {
  const { user, isSuperadmin } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<CreateForm>(EMPTY_CREATE);
  const [editTarget, setEditTarget] = useState<User | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({
    full_name: "",
    role: "viewer",
    is_active: true,
    password: "",
  });
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);

  const users = useQuery({
    queryKey: ["users"],
    queryFn: api.users.list,
    enabled: isSuperadmin,
  });

  if (!isSuperadmin) return <AccessDenied />;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["users"] });

  const create = useMutation({
    mutationFn: () =>
      api.users.create({
        email: createForm.email.trim(),
        full_name: createForm.full_name.trim(),
        password: createForm.password,
        role: createForm.role,
      }),
    onSuccess: (created) => {
      toast.success("User created", created.email);
      setCreateOpen(false);
      setCreateForm(EMPTY_CREATE);
      invalidate();
    },
    onError: (error: Error) => toast.error("Could not create user", error.message),
  });

  const update = useMutation({
    mutationFn: () =>
      api.users.update(editTarget?.id as number, {
        full_name: editForm.full_name.trim(),
        role: editForm.role,
        is_active: editForm.is_active,
        password: editForm.password || undefined,
      }),
    onSuccess: (updated) => {
      toast.success("User updated", updated.email);
      setEditTarget(null);
      invalidate();
    },
    onError: (error: Error) => toast.error("Could not update user", error.message),
  });

  const remove = useMutation({
    mutationFn: (target: User) => api.users.remove(target.id),
    onSuccess: (_result, target) => {
      toast.success("User deleted", target.email);
      setDeleteTarget(null);
      invalidate();
    },
    onError: (error: Error) => toast.error("Delete failed", error.message),
  });

  const openEdit = (target: User) => {
    setEditTarget(target);
    setEditForm({
      full_name: target.full_name,
      role: target.role,
      is_active: target.is_active,
      password: "",
    });
  };

  const onCreate = (event: FormEvent) => {
    event.preventDefault();
    create.mutate();
  };

  const onEdit = (event: FormEvent) => {
    event.preventDefault();
    update.mutate();
  };

  const rows = users.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Users"
        description="Manage dashboard access and roles for your team."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <UserPlus className="h-3.5 w-3.5" /> New user
          </Button>
        }
      />

      <Card className="overflow-hidden">
        {users.isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        ) : users.isError ? (
          <EmptyState
            icon={AlertTriangle}
            title="Could not load users"
            description={(users.error as Error).message}
            action={<Button onClick={() => void users.refetch()}>Retry</Button>}
          />
        ) : rows.length === 0 ? (
          <EmptyState icon={Users} title="No users" description="Create the first account to get started." />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>User</TH>
                <TH>Role</TH>
                <TH>Status</TH>
                <TH className="hidden md:table-cell">Last login</TH>
                <TH className="hidden lg:table-cell">Created</TH>
                <TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {rows.map((row) => (
                <TR key={row.id} className="hover:bg-[var(--hover)]">
                  <TD>
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary ring-1 ring-primary/20">
                        {initials(row.full_name, row.email)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-xs font-medium text-foreground">
                            {row.full_name || "Unnamed user"}
                          </p>
                          {row.id === user?.id && <Badge variant="info">You</Badge>}
                        </div>
                        <p className="truncate text-[10px] text-muted">{row.email}</p>
                      </div>
                    </div>
                  </TD>
                  <TD>
                    <Badge variant={roleVariant(row.role)}>{row.role}</Badge>
                  </TD>
                  <TD>
                    <Badge variant={row.is_active ? "success" : "danger"}>
                      {row.is_active ? "Active" : "Disabled"}
                    </Badge>
                  </TD>
                  <TD className="hidden whitespace-nowrap text-xs text-muted md:table-cell">
                    {row.last_login_at ? formatDate(row.last_login_at) : "Never"}
                  </TD>
                  <TD className="hidden whitespace-nowrap text-xs text-muted lg:table-cell">
                    {formatDate(row.created_at)}
                  </TD>
                  <TD>
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Edit user"
                        onClick={() => openEdit(row)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {row.id !== user?.id && (
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Delete user"
                          className="text-danger hover:bg-danger/10"
                          onClick={() => setDeleteTarget(row)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create user"
        description="New accounts can sign in immediately with the password you set."
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={create.isPending}>
              Cancel
            </Button>
            <Button type="submit" form="create-user-form" loading={create.isPending}>
              Create user
            </Button>
          </>
        }
      >
        <form id="create-user-form" onSubmit={onCreate} className="space-y-4">
          <div>
            <Label htmlFor="create-full-name">Full name</Label>
            <Input
              id="create-full-name"
              value={createForm.full_name}
              onChange={(event) => setCreateForm({ ...createForm, full_name: event.target.value })}
              placeholder="Jane Doe"
            />
          </div>
          <div>
            <Label htmlFor="create-email">Email</Label>
            <Input
              id="create-email"
              type="email"
              required
              value={createForm.email}
              onChange={(event) => setCreateForm({ ...createForm, email: event.target.value })}
              placeholder="jane@example.com"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="create-password">Password</Label>
              <Input
                id="create-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={createForm.password}
                onChange={(event) => setCreateForm({ ...createForm, password: event.target.value })}
                placeholder="At least 8 characters"
              />
            </div>
            <div>
              <Label htmlFor="create-role">Role</Label>
              <Select
                id="create-role"
                value={createForm.role}
                onChange={(event) =>
                  setCreateForm({ ...createForm, role: event.target.value as Role })
                }
              >
                <option value="viewer">Viewer</option>
                <option value="admin">Admin</option>
                <option value="superadmin">Superadmin</option>
              </Select>
            </div>
          </div>
          <p className="text-[10px] text-muted">
            Viewers can read mail. Admins can manage SMTP, relays, settings and deletes.
            Superadmins can also manage users.
          </p>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Edit ${editTarget.email}` : "Edit user"}
        description="Update profile, role, access or set a new password."
        footer={
          <>
            <Button variant="outline" onClick={() => setEditTarget(null)} disabled={update.isPending}>
              Cancel
            </Button>
            <Button type="submit" form="edit-user-form" loading={update.isPending}>
              Save changes
            </Button>
          </>
        }
      >
        <form id="edit-user-form" onSubmit={onEdit} className="space-y-4">
          <div>
            <Label htmlFor="edit-full-name">Full name</Label>
            <Input
              id="edit-full-name"
              value={editForm.full_name}
              onChange={(event) => setEditForm({ ...editForm, full_name: event.target.value })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="edit-role">Role</Label>
              <Select
                id="edit-role"
                value={editForm.role}
                onChange={(event) =>
                  setEditForm({ ...editForm, role: event.target.value as Role })
                }
              >
                <option value="viewer">Viewer</option>
                <option value="admin">Admin</option>
                <option value="superadmin">Superadmin</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-password">Reset password</Label>
              <Input
                id="edit-password"
                type="password"
                minLength={8}
                autoComplete="new-password"
                value={editForm.password}
                onChange={(event) => setEditForm({ ...editForm, password: event.target.value })}
                placeholder="Leave blank to keep"
              />
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted">
            <input
              type="checkbox"
              checked={editForm.is_active}
              onChange={(event) =>
                setEditForm({ ...editForm, is_active: event.target.checked })
              }
              className="h-4 w-4 rounded border-border accent-[var(--primary)]"
            />
            Account is active
          </label>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget)}
        title="Delete user?"
        description={`This permanently removes ${deleteTarget?.email ?? "this account"}. Their sessions are revoked.`}
        confirmLabel="Delete"
        destructive
        loading={remove.isPending}
      />
    </div>
  );
}
