import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "../env";

/**
 * Criptografia simétrica AES-256-GCM para dados sensíveis em repouso
 * (senhas do cofre, anotações e descriptors faciais).
 *
 * Formato salvo no banco: "v1:<iv>:<authTag>:<ciphertext>" (partes em base64).
 * - IV aleatório de 12 bytes por operação (recomendado para GCM).
 * - authTag de 16 bytes garante integridade: qualquer alteração no texto
 *   cifrado faz a decifragem falhar.
 * - O prefixo de versão permite trocar algoritmo/chave no futuro.
 */
const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

const key = Buffer.from(env.VAULT_ENCRYPTION_KEY, "base64");

export function encrypt(plaintext: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    VERSION,
    iv.toString("base64"),
    authTag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":");
}

export function decrypt(payload: string): string {
  const [version, ivB64, tagB64, dataB64] = payload.split(":");
  if (
    version !== VERSION ||
    ivB64 === undefined ||
    tagB64 === undefined ||
    dataB64 === undefined
  ) {
    throw new Error("Formato de dado cifrado inválido");
  }

  const decipher = createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(ivB64, "base64"),
    { authTagLength: AUTH_TAG_LENGTH },
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));

  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

/** Conveniência para campos opcionais (ex.: anotações). */
export function encryptOptional(value: string | null | undefined) {
  return value ? encrypt(value) : null;
}

export function decryptOptional(value: string | null | undefined) {
  return value ? decrypt(value) : null;
}
