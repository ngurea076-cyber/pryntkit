import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: string;
  roles: string[];
  isStaff: boolean;
  accountType: "personal" | "creator";
  phone: string | null;
  recentlyViewedEnabled: boolean;
  marketingOptIn: boolean;
}

interface AuthState {
  user: AuthUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (input: { name: string; email: string; password: string; account_type: string; marketing_opt_in?: boolean }) => Promise<void>;
  logout: () => Promise<void>;
  setAccountType: (type: "personal" | "creator") => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    const { user } = await api.get<{ user: AuthUser | null }>("/auth/me");
    setUser(user);
  }

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, []);

  const value: AuthState = {
    user,
    loading,
    refresh,
    login: async (email, password) => {
      const { user } = await api.post<{ user: AuthUser }>("/auth/login", { email, password });
      setUser(user);
    },
    register: async (input) => {
      const { user } = await api.post<{ user: AuthUser }>("/auth/register", input);
      setUser(user);
    },
    logout: async () => {
      await api.post("/auth/logout");
      setUser(null);
    },
    setAccountType: async (type) => {
      await api.patch("/account/type", { account_type: type });
      await refresh();
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
