import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { API, postJson } from "../api/client";
import { clearSession, readSession, saveSession, SIGNED_OUT, type Role, type Session } from "./session";

export interface DemoAccount { name: string; password: string; role: Role }

interface Auth {
  /** null while the server is being asked whether sign-in is on. */
  enabled: boolean | null;
  user: Session["user"] | null;
  accounts: DemoAccount[];
  /** False for a read-only account. Everyone can write when sign-in is off. */
  canWrite: boolean;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => void;
}

const OPEN_USER: Session["user"] = { name: "open", role: "manager" };
// Without a provider (a component on its own, in a test) nobody is asked to sign in.
const Ctx = createContext<Auth>({ enabled: false, user: OPEN_USER, accounts: [], canWrite: true, signIn: async () => undefined, signOut: () => undefined });

export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [accounts, setAccounts] = useState<DemoAccount[]>([]);
  const [session, setSession] = useState<Session | null>(() => readSession());

  useEffect(() => {
    let live = true;
    fetch(`${API}/auth/config`, { headers: { Accept: "application/json" } })
      // A server without the sign-in routes (404) has nothing to ask for.
      .then((r) => (r.status === 404 ? { enabled: false } : r.json()))
      .then((c: { enabled: boolean; accounts?: DemoAccount[] }) => {
        if (!live) return;
        setAccounts(c.accounts ?? []);
        setEnabled(c.enabled);
      })
      .catch(() => live && setEnabled(true));   // if the server cannot say, ask for a sign-in rather than show nothing
    return () => { live = false; };
  }, []);

  useEffect(() => {
    const out = () => { setSession(null); client.clear(); };
    window.addEventListener(SIGNED_OUT, out);
    return () => window.removeEventListener(SIGNED_OUT, out);
  }, [client]);

  const signIn = useCallback(async (username: string, password: string) => {
    const body = await postJson<Session>("/auth/login", { username, password });
    const next: Session = { token: body.token, expiresAt: body.expiresAt, user: body.user };
    saveSession(next);
    client.clear();
    setSession(next);
  }, [client]);

  const signOut = useCallback(() => {
    clearSession();
    setSession(null);
    client.clear();
  }, [client]);

  const value = useMemo<Auth>(() => {
    const user = enabled === false ? OPEN_USER : session?.user ?? null;
    return { enabled, user, accounts, canWrite: user?.role === "manager", signIn, signOut };
  }, [enabled, session, accounts, signIn, signOut]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = (): Auth => useContext(Ctx);
