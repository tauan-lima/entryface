import type { AuthResponse, User } from "./api";

/**
 * Sessão (JWT) persistida no localStorage, exposta como "external store"
 * para o React via useSyncExternalStore.
 */
export type StoredSession = {
  token: string;
  /** Epoch em ms. */
  expiresAt: number;
  user: User;
};

export const SESSION_STORAGE_KEY = "entryface.session";

const listeners = new Set<() => void>();
let cache: { raw: string | null; value: StoredSession | null } = {
  raw: null,
  value: null,
};

function parse(raw: string | null): StoredSession | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as StoredSession;
    if (typeof value?.token !== "string" || typeof value?.expiresAt !== "number") {
      return null;
    }
    return value;
  } catch {
    return null;
  }
}

function notify() {
  for (const listener of listeners) listener();
}

/** Retorna a sessão atual, ou null se não existir ou estiver expirada. */
export function getSession(): StoredSession | null {
  const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
  if (raw !== cache.raw) cache = { raw, value: parse(raw) };
  const session = cache.value;
  return session && session.expiresAt > Date.now() ? session : null;
}

export function saveSession(response: AuthResponse) {
  const session: StoredSession = {
    token: response.token,
    expiresAt: Date.now() + response.expiresIn * 1000,
    user: response.user,
  };
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  notify();
}

export function clearSession() {
  window.localStorage.removeItem(SESSION_STORAGE_KEY);
  notify();
}

export function subscribeSession(listener: () => void) {
  listeners.add(listener);
  // Mantém abas diferentes sincronizadas (login/logout em outra aba).
  const onStorage = (event: StorageEvent) => {
    if (event.key === SESSION_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
