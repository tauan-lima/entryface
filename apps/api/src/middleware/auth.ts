import { createMiddleware } from "hono/factory";
import { ADMIN_SUBJECT, verifyToken } from "../lib/jwt";

/**
 * Exige `Authorization: Bearer <jwt>` válido emitido no login administrativo.
 * Protege o cadastro de moradores; a cancela (/access) é pública.
 */
export const adminGuard = createMiddleware(async (c, next) => {
  const header = c.req.header("Authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : null;

  if (!token) {
    return c.json({ error: "Não autenticado" }, 401);
  }

  try {
    if ((await verifyToken(token)) !== ADMIN_SUBJECT) throw new Error("Sem permissão");
  } catch {
    return c.json({ error: "Sessão inválida ou expirada" }, 401);
  }

  await next();
});
