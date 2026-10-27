/**
 * Execução do desafio de prova de vida na câmera: para cada direção sorteada
 * pelo servidor, espera a pessoa virar o rosto, faz uma leitura nessa pose e
 * pede para ela voltar a olhar para a frente antes da próxima direção.
 */
import {
  detectDirection,
  estimatePose,
  isFacingForward,
  type Direction,
  type Point,
  type Pose,
} from "@repo/liveness";
import { FaceCaptureError } from "./descriptor";
import { captureSample, detectFace, type FaceSample } from "./engine";

export type ChallengeStep = FaceSample & { direction: Direction };

export type ChallengeStatus = {
  /** Índice do passo atual (0 = primeiro). */
  step: number;
  total: number;
  direction: Direction;
  /** "turn": virar para a direção; "center": voltar a olhar para a frente. */
  phase: "turn" | "center";
  /** A pessoa virou, mas para o lado errado. */
  wrongDirection: boolean;
};

type Options = {
  onStatus?: (status: ChallengeStatus) => void;
  signal?: AbortSignal;
  /** Tempo máximo para cada movimento. */
  stepTimeoutMs?: number;
  intervalMs?: number;
};

/** Frames seguidos na pose certa antes de aceitar (evita ruído de um frame só). */
const STABLE_FRAMES = 2;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function poseOf(landmarks: Point[] | null): Pose | null {
  if (!landmarks) return null;
  try {
    return estimatePose(landmarks);
  } catch {
    return null;
  }
}

function abortError() {
  return new DOMException("Desafio cancelado", "AbortError");
}

/**
 * Espera até `matches(pose)` ser verdadeiro por alguns frames seguidos.
 * `onPose` recebe cada pose lida (para feedback). Lança erro ao estourar o tempo.
 */
async function waitForPose(
  video: HTMLVideoElement,
  matches: (pose: Pose) => boolean,
  { signal, stepTimeoutMs = 8000, intervalMs = 120 }: Options,
  onPose?: (pose: Pose) => void,
) {
  const deadline = Date.now() + stepTimeoutMs;
  let stable = 0;
  while (Date.now() < deadline) {
    if (signal?.aborted) throw abortError();
    const { count, landmarks } = await detectFace(video);
    if (count > 1) throw new FaceCaptureError("multiple-faces");
    const pose = poseOf(landmarks);
    if (pose) onPose?.(pose);
    stable = pose && matches(pose) ? stable + 1 : 0;
    if (stable >= STABLE_FRAMES) return;
    await sleep(intervalMs);
  }
  throw new FaceCaptureError("challenge-timeout");
}

export async function runLivenessChallenge(
  video: HTMLVideoElement,
  directions: Direction[],
  baseline: Pose,
  options: Options = {},
): Promise<ChallengeStep[]> {
  const steps: ChallengeStep[] = [];
  const total = directions.length;

  for (const [step, direction] of directions.entries()) {
    const report = (phase: ChallengeStatus["phase"], wrongDirection = false) =>
      options.onStatus?.({ step, total, direction, phase, wrongDirection });

    if (step > 0) {
      report("center");
      await waitForPose(video, (pose) => isFacingForward(pose, baseline), options);
    }

    report("turn");
    let lastWrong = false;
    // Repete até a leitura completa (com descriptor) também estar na pose certa.
    for (;;) {
      await waitForPose(
        video,
        (pose) => detectDirection(pose, baseline) === direction,
        options,
        (pose) => {
          const seen = detectDirection(pose, baseline);
          const wrong = seen !== null && seen !== direction;
          if (wrong !== lastWrong) {
            lastWrong = wrong;
            report("turn", wrong);
          }
        },
      );
      const sample = await captureSample(video, { attempts: 2 });
      if (detectDirection(estimatePose(sample.landmarks), baseline) === direction) {
        steps.push({ ...sample, direction });
        break;
      }
    }
  }

  return steps;
}
