import { describe, expect, it, mock } from "bun:test";
import {
  clearSession,
  getSession,
  saveSession,
  SESSION_STORAGE_KEY,
  subscribeSession,
} from "@/lib/session-store";

const user = { id: "u1", email: "maria@example.com", name: "Maria", createdAt: "" };

describe("session store", () => {
  it("salva e lê a sessão com expiração calculada", () => {
    saveSession({ token: "jwt", expiresIn: 3600, user });
    const session = getSession();
    expect(session?.token).toBe("jwt");
    expect(session?.user.email).toBe(user.email);
    expect(session!.expiresAt).toBeGreaterThan(Date.now() + 3500 * 1000);
  });

  it("retorna a mesma referência enquanto nada muda (exigido pelo useSyncExternalStore)", () => {
    saveSession({ token: "jwt", expiresIn: 60, user });
    expect(getSession()).toBe(getSession());
  });

  it("ignora sessão expirada", () => {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: "old", expiresAt: Date.now() - 1, user }),
    );
    expect(getSession()).toBeNull();
  });

  it("ignora conteúdo corrompido", () => {
    window.localStorage.setItem(SESSION_STORAGE_KEY, "{nao-e-json");
    expect(getSession()).toBeNull();
  });

  it("notifica inscritos ao salvar e limpar", () => {
    const listener = mock();
    const unsubscribe = subscribeSession(listener);

    saveSession({ token: "jwt", expiresIn: 60, user });
    clearSession();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(getSession()).toBeNull();

    unsubscribe();
    saveSession({ token: "jwt", expiresIn: 60, user });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
