/** Funções puras sobre descriptors faciais (testáveis sem câmera/modelos). */

export const DESCRIPTOR_LENGTH = 128;

/** Média elemento a elemento de várias amostras: reduz ruído de um único frame. */
export function averageDescriptors(samples: readonly (readonly number[])[]): number[] {
  if (samples.length === 0) {
    throw new Error("Nenhuma amostra para calcular a média");
  }
  const length = samples[0]!.length;
  if (samples.some((sample) => sample.length !== length)) {
    throw new Error("Amostras com tamanhos diferentes");
  }

  const sum = new Array<number>(length).fill(0);
  for (const sample of samples) {
    for (let i = 0; i < length; i++) sum[i]! += sample[i]!;
  }
  return sum.map((value) => value / samples.length);
}

/** Média ponto a ponto dos pontos faciais de várias amostras. */
export function averagePoints(
  samples: readonly (readonly { x: number; y: number }[])[],
): { x: number; y: number }[] {
  const xs = averageDescriptors(samples.map((points) => points.map((p) => p.x)));
  const ys = averageDescriptors(samples.map((points) => points.map((p) => p.y)));
  return xs.map((x, i) => ({ x, y: ys[i]! }));
}

export type FaceCaptureErrorCode = "no-face" | "multiple-faces" | "challenge-timeout";

const messages: Record<FaceCaptureErrorCode, string> = {
  "no-face":
    "Não conseguimos ver seu rosto com clareza. Centralize o rosto, melhore a iluminação e tente de novo.",
  "multiple-faces": "Há mais de um rosto na câmera. Fique sozinho no enquadramento.",
  "challenge-timeout":
    "Não percebemos o movimento a tempo. Vire o rosto para onde a seta indicar e volte para a frente.",
};

export class FaceCaptureError extends Error {
  constructor(public readonly code: FaceCaptureErrorCode) {
    super(messages[code]);
    this.name = "FaceCaptureError";
  }
}

/** Traduz erros do getUserMedia para mensagens úteis ao usuário. */
export function cameraErrorMessage(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "Permissão da câmera negada. Libere o acesso à câmera nas configurações do navegador.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "Nenhuma câmera encontrada neste dispositivo.";
    case "NotReadableError":
      return "A câmera está em uso por outro aplicativo.";
    case "InsecureContextError":
      return "A câmera só funciona em https ou em localhost.";
    default:
      return "Não foi possível iniciar a câmera ou carregar o reconhecimento facial.";
  }
}
