import { createMiddleware } from "hono/factory";
import { verifyToken } from "../lib/jwt";

export type AuthEnv = {
  Variables: {
    userId: string;
  };
};

/**
 * Exige `Authorization: Bearer <jwt>` válido e injeta `userId` no contexto.
 * Todas as rotas do cofre usam esse userId para escopar as consultas.
 */
export const authGuard = createMiddleware<AuthEnv>(async (c, next) => {
  const header = c.req.header("Authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : null;

  if (!token) {
    return c.json({ error: "Não autenticado" }, 401);
  }

  try {
    c.set("userId", await verifyToken(token));
  } catch {
    return c.json({ error: "Sessão inválida ou expirada" }, 401);
  }

  await next();
});
