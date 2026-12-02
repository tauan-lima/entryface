/**
 * Canal que repassa os pontos faciais de cada detecção do motor para quem quiser
 * desenhá-los (modo demonstração). Fica fora do engine para não acoplar a UI ao face-api.
 */
import type { Point } from "@repo/liveness";

type Listener = (landmarks: Point[] | null) => void;

const listeners = new Set<Listener>();

/** Chamado a cada detecção: pontos do único rosto, ou null se não há exatamente um. */
export function publishLandmarks(landmarks: Point[] | null) {
  for (const listener of listeners) listener(landmarks);
}

export function subscribeLandmarks(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
