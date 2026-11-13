import { createHash, timingSafeEqual } from "node:crypto";
import { env } from "../env";

export class InvalidPasswordError extends Error {
  constructor() {
    super("Senha incorreta");
  }
}

export class AdminLockedError extends Error {
  constructor(public readonly retryAfterSeconds: number) {
    super("Muitas tentativas falhas. Tente novamente mais tarde.");
  }
}

/**
 * Login da recepção: uma senha única (ADMIN_PASSWORD). Comparação em tempo
 * constante e bloqueio temporário após várias senhas erradas seguidas.
 * O contador fica em memória: suficiente para uma instância da API.
 */
const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
const expected = digest(env.ADMIN_PASSWORD);

let failedAttempts = 0;
let lockedUntil = 0;

export function verifyAdminPassword(password: string) {
  const now = Date.now();
  if (lockedUntil > now) {
    throw new AdminLockedError(Math.ceil((lockedUntil - now) / 1000));
  }

  if (!timingSafeEqual(digest(password), expected)) {
    failedAttempts += 1;
    if (failedAttempts >= env.MAX_LOGIN_ATTEMPTS) {
      failedAttempts = 0;
      lockedUntil = now + env.LOCKOUT_MINUTES * 60_000;
    }
    throw new InvalidPasswordError();
  }

  failedAttempts = 0;
}

/** Só para testes. */
export function resetAdminLockout() {
  failedAttempts = 0;
  lockedUntil = 0;
}
