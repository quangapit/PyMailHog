import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { api, clearSession, hasSession } from "../services/api";
import type { Role, User } from "../types";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  hasRole: (role: Role) => boolean;
  isAdmin: boolean;
  isSuperadmin: boolean;
}

const ROLE_RANK: Record<Role, number> = { viewer: 0, admin: 1, superadmin: 2 };

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;
    if (!hasSession()) {
      setLoading(false);
      return;
    }
    api
      .me()
      .then((me) => {
        if (active) setUser(me);
      })
      .catch(() => {
        if (active) {
          clearSession();
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onExpired = () => {
      setUser(null);
      queryClient.clear();
      navigate("/login", { replace: true });
    };
    window.addEventListener("pymailhog:session-expired", onExpired);
    return () => window.removeEventListener("pymailhog:session-expired", onExpired);
  }, [navigate, queryClient]);

  const login = useCallback(
    async (email: string, password: string) => {
      const response = await api.login(email, password);
      setUser(response.user);
      queryClient.clear();
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
    queryClient.clear();
    navigate("/login", { replace: true });
  }, [navigate, queryClient]);

  const refreshUser = useCallback(async () => {
    const me = await api.me();
    setUser(me);
  }, []);

  const hasRole = useCallback(
    (role: Role) => (user ? ROLE_RANK[user.role] >= ROLE_RANK[role] : false),
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      login,
      logout,
      refreshUser,
      hasRole,
      isAdmin: hasRole("admin"),
      isSuperadmin: hasRole("superadmin"),
    }),
    [user, loading, login, logout, refreshUser, hasRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
