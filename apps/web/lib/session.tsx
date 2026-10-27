"use client";

import { useEffect, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { setUnauthorizedHandler } from "./api";
import {
  clearSession,
  getSession,
  saveSession,
  subscribeSession,
  type StoredSession,
} from "./session-store";

export type SessionStatus = "loading" | "authenticated" | "unauthenticated";

// No servidor (e durante a hidratação) a sessão ainda é desconhecida.
const getServerSnapshot = () => undefined;

export function useSession() {
  const session = useSyncExternalStore<StoredSession | null | undefined>(
    subscribeSession,
    getSession,
    getServerSnapshot,
  );

  const status: SessionStatus =
    session === undefined ? "loading" : session ? "authenticated" : "unauthenticated";

  return {
    status,
    session: session ?? null,
    user: session?.user ?? null,
    token: session?.token ?? null,
    signIn: saveSession,
    signOut: clearSession,
  };
}

/**
 * Efeitos globais de sessão: encerra ao expirar o JWT e quando a API
 * responde 401 em uma requisição autenticada.
 */
export function SessionWatcher() {
  const { session } = useSession();
  const expiresAt = session?.expiresAt;

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
      toast.error("Sua sessão expirou. Entre novamente.");
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    if (!expiresAt) return;
    const timeout = window.setTimeout(() => {
      clearSession();
      toast.info("Sua sessão expirou. Entre novamente.");
    }, Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(timeout);
  }, [expiresAt]);

  return null;
}
