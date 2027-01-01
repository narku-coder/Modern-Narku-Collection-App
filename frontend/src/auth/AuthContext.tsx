import { createContext, useCallback, useContext, useMemo, useState } from "react";

const TOKEN_STORAGE_KEY = "narku_collection_jwt";

interface AuthContextValue {
  token: string;
  role: string | null;
  canWrite: boolean;
  setToken: (nextToken: string) => void;
  clearToken: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function decodeJwtRole(token: string): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(normalized)) as { role?: string };
    return payload.role ?? "reader";
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setTokenState] = useState<string>(
    () => localStorage.getItem(TOKEN_STORAGE_KEY) || ""
  );

  const setToken = useCallback((nextToken: string) => {
    const trimmed = nextToken.trim();
    if (trimmed) {
      localStorage.setItem(TOKEN_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
    setTokenState(trimmed);
  }, []);

  const clearToken = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setTokenState("");
  }, []);

  const role = useMemo(() => decodeJwtRole(token), [token]);
  const canWrite = role === "curator" || role === "admin";

  const value = useMemo<AuthContextValue>(
    () => ({ token, role, canWrite, setToken, clearToken }),
    [token, role, canWrite, setToken, clearToken]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an <AuthProvider>");
  }
  return ctx;
}
