import { env } from "../env";
import { euclideanDistance } from "../lib/face";
import type { FaceAccessInput } from "../schemas/access";
import { consumeChallenge, verifyMovements } from "./liveness";
import { accessStatus, findClosestMember, registerAccess, toIsoDate } from "./members";
import { openTurnstile } from "./turnstile";

export class AccessDeniedError extends Error {}

const LIVENESS_FAILED = "Não foi possível confirmar que é uma pessoa real. Siga as setas na câmera.";
const CHALLENGE_EXPIRED = "O tempo para a verificação acabou. Tente de novo.";
const NOT_RECOGNIZED = "Rosto não reconhecido";

/**
 * Passagem na catraca:
 * 1. O desafio (direções sorteadas pelo servidor) precisa existir, estar no prazo e ser usado uma vez.
 * 2. Os pontos faciais de cada passo precisam mostrar a cabeça virada para a direção pedida
 *    (uma foto não muda a geometria do rosto e falha aqui).
 * 3. O rosto de frente identifica o aluno entre todos os cadastrados, e o rosto de
 *    cada passo precisa ser da mesma pessoa (impede trocar de pessoa no meio).
 * 4. Com o aluno ativo e o plano em dia, a catraca é liberada.
 */
export async function passTurnstile(input: FaceAccessInput) {
  const challenge = consumeChallenge(input.challengeId);
  if (!challenge) throw new AccessDeniedError(CHALLENGE_EXPIRED);

  if (!verifyMovements(challenge, input.neutral.landmarks, input.steps)) {
    throw new AccessDeniedError(LIVENESS_FAILED);
  }

  const match = await findClosestMember(input.neutral.descriptor);
  if (!match) throw new AccessDeniedError(NOT_RECOGNIZED);

  const sameFace = input.steps.every(
    (step) => euclideanDistance(match.descriptor, step.descriptor) <= env.LIVENESS_FACE_THRESHOLD,
  );
  if (!sameFace) throw new AccessDeniedError(NOT_RECOGNIZED);

  const { member } = match;
  const status = accessStatus(member);
  const turnstileOpened = status === "granted" ? await openTurnstile() : false;
  if (turnstileOpened) await registerAccess(member.id);

  return {
    granted: status === "granted",
    status,
    turnstileOpened,
    member: {
      name: member.name,
      plan: member.plan,
      planExpiresAt: toIsoDate(member.planExpiresAt),
    },
  };
}
