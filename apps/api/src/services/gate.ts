import { env } from "../env";

/** Rota da cancela que levanta a barreira. O IP fica no .env (GATE_IP). */
const OPEN_PATH = "/open";

export function gateOpenUrl() {
  return `http://${env.GATE_IP}${OPEN_PATH}`;
}

/**
 * Manda a cancela abrir. Devolve false (sem lançar erro) se ela não responder
 * no prazo ou responder com erro: quem chamou decide o que mostrar.
 */
export async function openGate(): Promise<boolean> {
  try {
    const response = await fetch(gateOpenUrl(), {
      method: "GET",
      signal: AbortSignal.timeout(env.GATE_TIMEOUT_MS),
    });
    // O corpo da resposta não interessa; descarta para liberar a conexão.
    await response.body?.cancel();
    if (!response.ok) {
      console.error(`Cancela respondeu ${response.status} em ${gateOpenUrl()}`);
      return false;
    }
    return true;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`Cancela não respondeu em ${gateOpenUrl()}: ${reason}`);
    return false;
  }
}
