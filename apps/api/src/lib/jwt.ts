import { sign, verify } from "hono/jwt";
import { env } from "../env";

const ALGORITHM = "HS256";

/** Subject dos tokens emitidos pelo login administrativo. */
export const ADMIN_SUBJECT = "admin";

export type TokenPayload = {
  sub: string;
  iat: number;
  exp: number;
};

export async function signToken(subject: string) {
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    sub: subject,
    iat: now,
    exp: now + env.JWT_EXPIRES_IN_SECONDS,
  };
  const token = await sign(payload, env.JWT_SECRET, ALGORITHM);
  return { token, expiresIn: env.JWT_EXPIRES_IN_SECONDS };
}

/** Lança erro se o token for inválido, adulterado ou expirado. Devolve o subject. */
export async function verifyToken(token: string) {
  const payload = await verify(token, env.JWT_SECRET, ALGORITHM);
  if (typeof payload.sub !== "string") {
    throw new Error("Token sem subject");
  }
  return payload.sub;
}
