import { prisma } from "../db";
import { env } from "../env";
import { euclideanDistance, openDescriptor, type FaceDescriptor } from "../lib/face";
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

/**
 * Login facial 1:1: o email identifica o usuário e o descriptor confirma.
 * Mais confiável que buscar o rosto entre todos os usuários (1:N).
 */
export async function loginWithFace(email: string, descriptor: FaceDescriptor) {
  const user = await findUserForLogin(email);
  if (!user) throw new InvalidCredentialsError("Rosto não reconhecido");
  assertNotLocked(user);

  const distance = euclideanDistance(openDescriptor(user.faceDescriptor), descriptor);
  if (distance > env.FACE_MATCH_THRESHOLD) {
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
