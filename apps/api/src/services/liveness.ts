import { randomInt, randomUUID } from "node:crypto";
import {
  detectDirection,
  estimatePose,
  randomDirections,
  type Direction,
  type Point,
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

/**
 * Confere se cada passo mostra a cabeça virada para a direção sorteada,
 * na ordem sorteada, em relação à pose de frente.
 */
export function verifyMovements(
  challenge: Challenge,
  neutralLandmarks: Point[],
  steps: MovementStep[],
): boolean {
  if (steps.length !== challenge.directions.length) return false;
  try {
    const baseline = estimatePose(neutralLandmarks);
    return steps.every(
      (step, index) =>
        step.direction === challenge.directions[index] &&
        detectDirection(estimatePose(step.landmarks), baseline) === step.direction,
    );
  } catch {
    // Pontos faciais com geometria impossível: não é um rosto válido.
    return false;
  }
}

/** Só para testes. */
export function clearChallenges() {
  challenges.clear();
}
