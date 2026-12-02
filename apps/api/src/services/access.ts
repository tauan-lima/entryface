import { env } from "../env";
import { euclideanDistance } from "../lib/face";
import type { FaceAccessInput } from "../schemas/access";
import { openGate } from "./gate";
import { consumeChallenge, verifyMovements } from "./liveness";
import { accessStatus, findClosestResident, registerAccess } from "./residents";

export class AccessDeniedError extends Error {}

const delay = (ms: number) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : null);

const LIVENESS_FAILED = "Não foi possível confirmar que é uma pessoa real. Siga as setas na câmera.";
const CHALLENGE_EXPIRED = "O tempo para a verificação acabou. Tente de novo.";
const NOT_RECOGNIZED = "Rosto não reconhecido";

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
  const challenge = consumeChallenge(input.challengeId);
  if (!challenge) throw new AccessDeniedError(CHALLENGE_EXPIRED);

  if (!verifyMovements(challenge, input.neutral.landmarks, input.steps)) {
    throw new AccessDeniedError(LIVENESS_FAILED);
  }

  const match = await findClosestResident(input.neutral.descriptor);
  if (!match) throw new AccessDeniedError(NOT_RECOGNIZED);

  const sameFace = input.steps.every(
    (step) => euclideanDistance(match.descriptor, step.descriptor) <= env.LIVENESS_FACE_THRESHOLD,
  );
  if (!sameFace) throw new AccessDeniedError(NOT_RECOGNIZED);

  const { resident } = match;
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
