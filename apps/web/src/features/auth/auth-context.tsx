import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiClientError, apiRequest } from "@/lib/api-client";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  createdAt: string;
}

interface Credentials {
  email: string;
  password: string;
}

interface Registration extends Credentials {
  fullName: string;
  invitationToken?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  error: Error | null;
  login: (input: Credentials) => Promise<void>;
  register: (input: Registration) => Promise<void>;
  logout: () => Promise<void>;
}

const AUTH_QUERY_KEY = ["auth", "me"] as const;
const AuthContext = React.createContext<AuthContextValue | null>(null);

async function fetchCurrentUser(): Promise<AuthUser | null> {
  try {
    const result = await apiRequest<{ user: AuthUser }>("/auth/me");
    return result.user;
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) return null;
    throw error;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const sessionQuery = useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: fetchCurrentUser,
    retry: false,
    staleTime: 30_000,
  });

  const login = React.useCallback(
    async (input: Credentials) => {
      const result = await apiRequest<{ user: AuthUser; session: { id: string } }>(
        "/auth/login",
        { method: "POST", body: JSON.stringify(input) }
      );
      // The initial /auth/me request can still be in flight when login succeeds.
      // Cancel it before writing the authenticated user so a late 401 cannot
      // overwrite the newly established session in the query cache.
      await queryClient.cancelQueries();
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
      queryClient.setQueryData(AUTH_QUERY_KEY, result.user);
    },
    [queryClient]
  );

  const register = React.useCallback(
    async (input: Registration) => {
      const result = await apiRequest<{ user: AuthUser; session: { id: string } }>(
        "/auth/register",
        { method: "POST", body: JSON.stringify(input) }
      );
      await queryClient.cancelQueries();
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
      queryClient.setQueryData(AUTH_QUERY_KEY, result.user);
    },
    [queryClient]
  );

  const logout = React.useCallback(async () => {
    await apiRequest<{ loggedOut: boolean }>("/auth/logout", { method: "POST" });
    await queryClient.cancelQueries();
    queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
    localStorage.removeItem("ujumu_active_workspace");
    queryClient.setQueryData(AUTH_QUERY_KEY, null);
  }, [queryClient]);

  const value = React.useMemo<AuthContextValue>(
    () => ({
      user: sessionQuery.data ?? null,
      isLoading: sessionQuery.isPending,
      error: sessionQuery.error,
      login,
      register,
      logout,
    }),
    [sessionQuery.data, sessionQuery.isPending, sessionQuery.error, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = React.useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
