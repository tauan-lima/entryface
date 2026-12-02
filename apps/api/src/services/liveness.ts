import { randomInt, randomUUID } from "node:crypto";
import {
  DEFAULT_THRESHOLDS,
  estimatePose,
  matchesDirection,
  poseOffset,
  randomDirections,
  type Direction,
  type Point,
  type Pose,
  type Thresholds,
} from "@repo/liveness";
import { env } from "../env";

/**
 * Desafios de prova de vida: o servidor sorteia as direções, e cada desafio
 * vale para uma única tentativa de login, por tempo limitado. Isso impede
 * reaproveitar uma requisição de login capturada.
 *
 * Guardados em memória: suficiente para uma instância da API. Com várias
 * instâncias seria preciso um armazenamento compartilhado (ex.: Redis).
 */
type Challenge = { directions: Direction[]; expiresAt: number };

const MAX_PENDING_CHALLENGES = 10_000;
const challenges = new Map<string, Challenge>();

export class ChallengeUnavailableError extends Error {
  constructor() {
    super("Serviço de verificação ocupado. Tente novamente em instantes.");
  }
}

function purgeExpired(now: number) {
  for (const [id, challenge] of challenges) {
    if (challenge.expiresAt <= now) challenges.delete(id);
  }
}

export function createChallenge() {
  const now = Date.now();
  purgeExpired(now);
  if (challenges.size >= MAX_PENDING_CHALLENGES) throw new ChallengeUnavailableError();

  const challengeId = randomUUID();
  const directions = randomDirections(env.LIVENESS_STEPS, (max) => randomInt(max));
  challenges.set(challengeId, {
    directions,
    expiresAt: now + env.LIVENESS_CHALLENGE_TTL_SECONDS * 1000,
  });

  return { challengeId, directions, expiresIn: env.LIVENESS_CHALLENGE_TTL_SECONDS };
}

/** Retira o desafio da lista (uso único, mesmo que a verificação falhe). */
export function consumeChallenge(challengeId: string): Challenge | null {
  const challenge = challenges.get(challengeId);
  challenges.delete(challengeId);
  if (!challenge || challenge.expiresAt <= Date.now()) return null;
  return challenge;
}

export type MovementStep = { direction: Direction; landmarks: Point[] };

export type MovementExplanation = {
  passed: boolean;
  /** Pose de frente (referência). Null se os pontos faciais não formam um rosto válido. */
  baseline: Pose | null;
  thresholds: Thresholds;
  steps: {
    expected: Direction | null;
    received: Direction;
    /** Null se os pontos do passo não formam um rosto válido. */
    pose: Pose | null;
    /** Movimento em múltiplos do limite (|valor| >= 1 conta como movimento). */
    horizontal: number | null;
    vertical: number | null;
    passed: boolean;
  }[];
};

/**
 * Confere se cada passo mostra a cabeça virada para a direção sorteada,
 * na ordem sorteada, em relação à pose de frente, e devolve os números do cálculo.
 */
export function explainMovements(
  challenge: Challenge,
  neutralLandmarks: Point[],
  steps: MovementStep[],
): MovementExplanation {
  // Pontos faciais com geometria impossível não são um rosto válido: pose fica nula.
  const poseOrNull = (landmarks: Point[]) => {
    try {
      return estimatePose(landmarks);
    } catch {
      return null;
    }
  };

  const baseline = poseOrNull(neutralLandmarks);
  const explained = steps.map((step, index) => {
    const pose = poseOrNull(step.landmarks);
    const offset = pose && baseline ? poseOffset(pose, baseline, DEFAULT_THRESHOLDS) : null;
    const expected = challenge.directions[index] ?? null;
    return {
      expected,
      received: step.direction,
      pose,
      horizontal: offset?.horizontal ?? null,
      vertical: offset?.vertical ?? null,
      passed:
        !!pose &&
        !!baseline &&
        step.direction === expected &&
        matchesDirection(pose, baseline, step.direction, DEFAULT_THRESHOLDS),
    };
  });

  return {
    passed:
      steps.length === challenge.directions.length &&
      baseline !== null &&
      explained.every((step) => step.passed),
    baseline,
    thresholds: DEFAULT_THRESHOLDS,
    steps: explained,
  };
}

export function verifyMovements(
  challenge: Challenge,
  neutralLandmarks: Point[],
  steps: MovementStep[],
): boolean {
  return explainMovements(challenge, neutralLandmarks, steps).passed;
}

/** Só para testes. */
export function clearChallenges() {
  challenges.clear();
}
