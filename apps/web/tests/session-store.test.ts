import { describe, expect, it, mock } from "bun:test";
import {
  clearSession,
  getSession,
  saveSession,
  SESSION_STORAGE_KEY,
  subscribeSession,
} from "@/lib/session-store";

describe("session store", () => {
  it("salva e lê a sessão com expiração calculada", () => {
    saveSession({ token: "jwt", expiresIn: 3600 });
    const session = getSession();
    expect(session?.token).toBe("jwt");
    expect(session!.expiresAt).toBeGreaterThan(Date.now() + 3500 * 1000);
  });

  it("retorna a mesma referência enquanto nada muda (exigido pelo useSyncExternalStore)", () => {
    saveSession({ token: "jwt", expiresIn: 60 });
    expect(getSession()).toBe(getSession());
  });

  it("ignora sessão expirada", () => {
    window.localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({ token: "old", expiresAt: Date.now() - 1 }),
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

    saveSession({ token: "jwt", expiresIn: 60 });
    clearSession();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(getSession()).toBeNull();

    unsubscribe();
    saveSession({ token: "jwt", expiresIn: 60 });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
