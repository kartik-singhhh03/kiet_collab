import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  API_BASE,
  AUTH_EXPIRED_EVENT,
  TOKEN_KEY,
  USER_KEY,
  apiFetch,
  clearSession,
  getToken,
  setToken,
} from "../lib/api";
import {
  normalizeUser,
  studentNeedsOnboarding,
  type AuthUser,
} from "../lib/authUser";
import { disconnectSharedSocket } from "../lib/socket";

interface AuthResponse {
  token?: string;
  user?: unknown;
  message?: string;
}

interface MeResponse {
  user?: unknown;
  data?: unknown;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  needsOnboarding: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  signup: (name: string, email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
  setUser: (user: AuthUser | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function persistUser(user: AuthUser | null) {
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  else localStorage.removeItem(USER_KEY);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const setUser = useCallback((next: AuthUser | null) => {
    setUserState(next);
    persistUser(next);
  }, []);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    const token = getToken();
    if (!token) {
      setUser(null);
      return null;
    }
    const data = await apiFetch<MeResponse>("/api/auth/me");
    const raw = data.user ?? data.data;
    const next = normalizeUser(raw);
    setUser(next);
    return next;
  }, [setUser]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = localStorage.getItem(TOKEN_KEY);
      if (!token) {
        if (!cancelled) setLoading(false);
        return;
      }
      try {
        await refreshUser();
      } catch {
        clearSession();
        if (!cancelled) setUserState(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshUser]);

  useEffect(() => {
    const onExpired = () => {
      clearSession();
      setUserState(null);
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await apiFetch<AuthResponse>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      if (!data.token || !data.user) {
        throw new Error("Login failed");
      }
      setToken(data.token);
      const next = normalizeUser(data.user);
      setUser(next);
      return next;
    },
    [setUser],
  );

  const signup = useCallback(
    async (name: string, email: string, password: string) => {
      const data = await apiFetch<AuthResponse>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      });
      if (!data.token || !data.user) {
        throw new Error("Registration failed");
      }
      setToken(data.token);
      const next = normalizeUser(data.user);
      setUser(next);
      return next;
    },
    [setUser],
  );

  const logout = useCallback(async () => {
    try {
      if (getToken()) {
        await apiFetch("/api/auth/logout", { method: "POST" });
      }
    } catch {
      // Token may already be expired — still clear local session.
    } finally {
      disconnectSharedSocket();
      clearSession();
      setUserState(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      needsOnboarding: studentNeedsOnboarding(user),
      login,
      signup,
      logout,
      refreshUser,
      setUser,
    }),
    [user, loading, login, signup, logout, refreshUser, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}

export { API_BASE };
