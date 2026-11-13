import { env } from "../env";

/** Rota da catraca que libera um giro. O IP fica no .env (TURNSTILE_IP). */
const OPEN_PATH = "/open";

export function turnstileOpenUrl() {
  return `http://${env.TURNSTILE_IP}${OPEN_PATH}`;
}

/**
 * Manda a catraca liberar a passagem. Devolve false (sem lançar erro) se ela
 * não responder no prazo ou responder com erro: quem chamou decide o que mostrar.
 */
export async function openTurnstile(): Promise<boolean> {
  try {
    const response = await fetch(turnstileOpenUrl(), {
      method: "GET",
      signal: AbortSignal.timeout(env.TURNSTILE_TIMEOUT_MS),
    });
    // O corpo da resposta não interessa; descarta para liberar a conexão.
    await response.body?.cancel();
    if (!response.ok) {
      console.error(`Catraca respondeu ${response.status} em ${turnstileOpenUrl()}`);
      return false;
    }
    return true;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`Catraca não respondeu em ${turnstileOpenUrl()}: ${reason}`);
    return false;
  }
}
