import { env } from "../env";
import { euclideanDistance } from "../lib/face";
import type { FaceAccessInput } from "../schemas/access";
import { openGate } from "./gate";
import { consumeChallenge, explainMovements, type MovementExplanation } from "./liveness";
import { accessStatus, rankResidents, registerAccess } from "./residents";

export class AccessDeniedError extends Error {}

const delay = (ms: number) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : null);

const LIVENESS_FAILED = "Não foi possível confirmar que é uma pessoa real. Siga as setas na câmera.";
const CHALLENGE_EXPIRED = "O tempo para a verificação acabou. Tente de novo.";
const NOT_RECOGNIZED = "Rosto não reconhecido";

/** Quantos cadastros mais parecidos aparecem na demonstração. */
const TRACE_CANDIDATES = 3;

/**
 * Números de cada etapa da decisão, para a demonstração.
 * Os outros moradores aparecem só por posição (sem nome).
 */
export type AccessTrace = {
  /** O desafio existia e estava no prazo. */
  challengeValid: boolean;
  liveness: MovementExplanation | null;
  match: {
    threshold: number;
    totalResidents: number;
    candidates: { rank: number; distance: number; withinThreshold: boolean }[];
  } | null;
  sameFace: { threshold: number; distances: number[]; passed: boolean } | null;
  /** Motivo da recusa; null quando o rosto foi aceito. */
  denial: string | null;
};

async function evaluate(input: FaceAccessInput) {
  const trace: AccessTrace = {
    challengeValid: false,
    liveness: null,
    match: null,
    sameFace: null,
    denial: null,
  };
  const deny = (reason: string) => {
    trace.denial = reason;
    return { trace, match: null };
  };

  const challenge = consumeChallenge(input.challengeId);
  if (!challenge) return deny(CHALLENGE_EXPIRED);
  trace.challengeValid = true;

  trace.liveness = explainMovements(challenge, input.neutral.landmarks, input.steps);
  if (!trace.liveness.passed) return deny(LIVENESS_FAILED);

  const ranked = await rankResidents(input.neutral.descriptor);
  const threshold = env.FACE_MATCH_THRESHOLD;
  trace.match = {
    threshold,
    totalResidents: ranked.length,
    candidates: ranked.slice(0, TRACE_CANDIDATES).map(({ distance }, index) => ({
      rank: index + 1,
      distance,
      withinThreshold: distance <= threshold,
    })),
  };
  const [best] = ranked;
  if (!best || best.distance > threshold) return deny(NOT_RECOGNIZED);

  const distances = input.steps.map((step) => euclideanDistance(best.descriptor, step.descriptor));
  trace.sameFace = {
    threshold: env.LIVENESS_FACE_THRESHOLD,
    distances,
    passed: distances.every((distance) => distance <= env.LIVENESS_FACE_THRESHOLD),
  };
  if (!trace.sameFace.passed) return deny(NOT_RECOGNIZED);

  return { trace, match: best };
}

type MatchedResident = Awaited<ReturnType<typeof rankResidents>>[number]["resident"];

async function releaseGate(resident: MatchedResident) {
  const status = accessStatus(resident);
  if (status === "granted") await delay(env.GATE_OPEN_DELAY_MS);
  const gateOpened = status === "granted" ? await openGate() : false;
  if (gateOpened) await registerAccess(resident.id);

  return {
    granted: status === "granted",
    status,
    gateOpened,
    resident: { name: resident.name, unit: resident.unit, vehiclePlate: resident.vehiclePlate },
  };
}

/**
 * Passagem na cancela:
 * 1. O desafio (direções sorteadas pelo servidor) precisa existir, estar no prazo e ser usado uma vez.
 * 2. Os pontos faciais de cada passo precisam mostrar a cabeça virada para a direção pedida
 *    (uma foto não muda a geometria do rosto e falha aqui).
 * 3. O rosto de frente identifica o morador entre todos os cadastrados, e o rosto de
 *    cada passo precisa ser da mesma pessoa (impede trocar de pessoa no meio).
 * 4. Com o morador ativo, espera GATE_OPEN_DELAY_MS (1,5 s) e manda a cancela abrir.
 */
export async function passGate(input: FaceAccessInput) {
  const { trace, match } = await evaluate(input);
  if (!match) throw new AccessDeniedError(trace.denial ?? NOT_RECOGNIZED);
  return releaseGate(match.resident);
}

/**
 * Mesma decisão de `passGate`, mas devolve também os números de cada etapa.
 * Recusa não é erro aqui: o rastro mostra onde e por que o rosto foi barrado.
 * Só deve ser exposto em modo de demonstração.
 */
export async function explainGate(input: FaceAccessInput) {
  const { trace, match } = await evaluate(input);
  return { trace, result: match ? await releaseGate(match.resident) : null };
}
