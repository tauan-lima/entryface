import { prisma } from "../db";
import { env } from "../env";
import { euclideanDistance, openDescriptor } from "../lib/face";
import type { FaceLoginInput } from "../schemas/auth";
import { consumeChallenge, verifyMovements } from "./liveness";
import { publicUserSelect } from "./users";

export class InvalidCredentialsError extends Error {
  constructor(message = "Credenciais inválidas") {
    super(message);
  }
}

export class AccountLockedError extends Error {
  constructor(public readonly retryAfterSeconds: number) {
    super("Muitas tentativas falhas. Tente novamente mais tarde.");
  }
}

// Hash descartável para gastar o mesmo tempo quando o email não existe
// (dificulta descobrir emails cadastrados medindo o tempo de resposta).
const dummyPinHash = Bun.password.hash("000000", { algorithm: "argon2id" });

type UserForLogin = {
  id: string;
  faceDescriptor: string;
  pinHash: string;
  lockedUntil: Date | null;
};

async function findUserForLogin(email: string): Promise<UserForLogin | null> {
  return prisma.user.findUnique({
    where: { email },
    select: { id: true, faceDescriptor: true, pinHash: true, lockedUntil: true },
  });
}

function assertNotLocked(user: UserForLogin) {
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const seconds = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 1000);
    throw new AccountLockedError(seconds);
  }
}

/** Incrementa as falhas de forma atômica e bloqueia ao atingir o limite. */
async function registerFailure(userId: string) {
  const { failedLoginAttempts } = await prisma.user.update({
    where: { id: userId },
    data: { failedLoginAttempts: { increment: 1 } },
    select: { failedLoginAttempts: true },
  });

  if (failedLoginAttempts >= env.MAX_LOGIN_ATTEMPTS) {
    await prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: new Date(Date.now() + env.LOCKOUT_MINUTES * 60_000),
      },
    });
  }
}

async function registerSuccess(userId: string) {
  return prisma.user.update({
    where: { id: userId },
    data: { failedLoginAttempts: 0, lockedUntil: null },
    select: publicUserSelect,
  });
}

const LIVENESS_FAILED = "Não foi possível confirmar que é uma pessoa real. Siga as setas na câmera.";
const CHALLENGE_EXPIRED = "O tempo para a verificação acabou. Tente de novo.";

/**
 * Login facial 1:1 com prova de vida.
 * 1. O desafio (direções sorteadas pelo servidor) precisa existir, estar no prazo e ser usado uma vez.
 * 2. Os pontos faciais de cada passo precisam mostrar a cabeça virada para a direção pedida
 *    (uma foto não muda a geometria do rosto e falha aqui).
 * 3. O rosto de frente e o de cada passo precisam ser da pessoa dona do email.
 * As etapas 1 e 2 não dependem do usuário, então as mensagens não revelam se o email existe.
 */
export async function loginWithFace(input: FaceLoginInput) {
  const challenge = consumeChallenge(input.challengeId);
  const user = await findUserForLogin(input.email);
  if (user) assertNotLocked(user);

  if (!challenge) throw new InvalidCredentialsError(CHALLENGE_EXPIRED);

  if (!verifyMovements(challenge, input.neutral.landmarks, input.steps)) {
    if (user) await registerFailure(user.id);
    throw new InvalidCredentialsError(LIVENESS_FAILED);
  }

  if (!user) throw new InvalidCredentialsError("Rosto não reconhecido");

  const stored = openDescriptor(user.faceDescriptor);
  const sameFace =
    euclideanDistance(stored, input.neutral.descriptor) <= env.FACE_MATCH_THRESHOLD &&
    input.steps.every(
      (step) => euclideanDistance(stored, step.descriptor) <= env.LIVENESS_FACE_THRESHOLD,
    );
  if (!sameFace) {
    await registerFailure(user.id);
    throw new InvalidCredentialsError("Rosto não reconhecido");
  }

  return registerSuccess(user.id);
}

/** Fallback quando a câmera falha ou o rosto não é reconhecido. */
export async function loginWithPin(email: string, pin: string) {
  const user = await findUserForLogin(email);
  if (!user) {
    await Bun.password.verify(pin, await dummyPinHash);
    throw new InvalidCredentialsError("Email ou PIN inválidos");
  }
  assertNotLocked(user);

  if (!(await Bun.password.verify(pin, user.pinHash))) {
    await registerFailure(user.id);
    throw new InvalidCredentialsError("Email ou PIN inválidos");
  }

  return registerSuccess(user.id);
}

export async function getPublicUser(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: publicUserSelect,
  });
}
