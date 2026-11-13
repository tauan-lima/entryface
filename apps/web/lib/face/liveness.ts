/**
 * Execução do desafio de prova de vida na câmera: para cada direção sorteada
 * pelo servidor, espera a pessoa virar o rosto, faz uma leitura nessa pose e
 * pede para ela voltar a olhar para a frente antes da próxima direção.
 */
import {
  detectDirection,
  estimatePose,
  isFacingForward,
  matchesDirection,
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

/**
 * Leituras completas (com descriptor) tentadas depois que a pose certa aparece.
 * A leitura completa é a confirmação do movimento: se uma delas sair da pose
 * (a pessoa já começou a voltar), as próximas ainda podem pegar o movimento.
 */
const CONFIRM_ATTEMPTS = 3;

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
 * Espera até `matches(pose)` ser verdadeiro num frame.
 * `onPose` recebe cada pose lida (para feedback). Lança erro ao estourar o prazo.
 */
async function waitForPose(
  video: HTMLVideoElement,
  matches: (pose: Pose) => boolean,
  deadline: number,
  { signal, intervalMs = 120 }: Options,
  onPose?: (pose: Pose) => void,
) {
  while (Date.now() < deadline) {
    if (signal?.aborted) throw abortError();
    const { count, landmarks } = await detectFace(video);
    if (count > 1) throw new FaceCaptureError("multiple-faces");
    const pose = poseOf(landmarks);
    if (pose) onPose?.(pose);
    if (pose && matches(pose)) return;
    await sleep(intervalMs);
  }
  throw new FaceCaptureError("challenge-timeout");
}

/** Leitura completa na pose pedida, ou null se nenhuma tentativa ficou na pose. */
async function confirmPose(
  video: HTMLVideoElement,
  matches: (pose: Pose) => boolean,
): Promise<FaceSample | null> {
  for (let attempt = 0; attempt < CONFIRM_ATTEMPTS; attempt++) {
    let sample: FaceSample;
    try {
      sample = await captureSample(video, { attempts: 1 });
    } catch (error) {
      // Rosto perdido num frame (comum com a cabeça virada): tenta o próximo.
      if (error instanceof FaceCaptureError && error.code === "no-face") continue;
      throw error;
    }
    const pose = poseOf(sample.landmarks);
    if (pose && matches(pose)) return sample;
  }
  return null;
}

export async function runLivenessChallenge(
  video: HTMLVideoElement,
  directions: Direction[],
  baseline: Pose,
  options: Options = {},
): Promise<ChallengeStep[]> {
  const steps: ChallengeStep[] = [];
  const total = directions.length;

  const stepTimeoutMs = options.stepTimeoutMs ?? 8000;

  for (const [step, direction] of directions.entries()) {
    const report = (phase: ChallengeStatus["phase"], wrongDirection = false) =>
      options.onStatus?.({ step, total, direction, phase, wrongDirection });

    if (step > 0) {
      report("center");
      await waitForPose(
        video,
        (pose) => isFacingForward(pose, baseline),
        Date.now() + stepTimeoutMs,
        options,
      );
    }

    report("turn");
    const matches = (pose: Pose) => matchesDirection(pose, baseline, direction);
    const deadline = Date.now() + stepTimeoutMs;
    let lastWrong = false;
    // Repete até a leitura completa (com descriptor) também estar na pose certa.
    for (;;) {
      await waitForPose(video, matches, deadline, options, (pose) => {
        const wrong = !matches(pose) && detectDirection(pose, baseline) !== null;
        if (wrong !== lastWrong) {
          lastWrong = wrong;
          report("turn", wrong);
        }
      });
      const sample = await confirmPose(video, matches);
      if (sample) {
        steps.push({ ...sample, direction });
        break;
      }
    }
  }

  return steps;
}
