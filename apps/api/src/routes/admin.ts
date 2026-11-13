import { Hono } from "hono";
import { ADMIN_SUBJECT, signToken } from "../lib/jwt";
import { validate } from "../lib/validation";
import { adminGuard } from "../middleware/auth";
import { adminLoginSchema } from "../schemas/admin";
import { AdminLockedError, InvalidPasswordError, verifyAdminPassword } from "../services/admin-auth";

export const adminRoutes = new Hono()
  .post("/login", validate("json", adminLoginSchema), async (c) => {
    try {
      verifyAdminPassword(c.req.valid("json").password);
    } catch (error) {
      if (error instanceof AdminLockedError) {
        c.header("Retry-After", String(error.retryAfterSeconds));
        return c.json(
          { error: error.message, retryAfterSeconds: error.retryAfterSeconds },
          429,
        );
      }
      if (error instanceof InvalidPasswordError) return c.json({ error: error.message }, 401);
      throw error;
    }
    return c.json(await signToken(ADMIN_SUBJECT), 200);
  })
  // Usado pelo web para conferir se a sessão ainda vale.
  .get("/me", adminGuard, (c) => c.json({ role: ADMIN_SUBJECT }));
