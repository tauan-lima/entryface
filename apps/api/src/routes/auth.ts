import { Hono, type Context } from "hono";
import { signToken } from "../lib/jwt";
import { validate } from "../lib/validation";
import { authGuard, type AuthEnv } from "../middleware/auth";
import {
  faceLoginSchema,
  pinLoginSchema,
  registerSchema,
} from "../schemas/auth";
import {
  AccountLockedError,
  getPublicUser,
  InvalidCredentialsError,
  loginWithFace,
  loginWithPin,
} from "../services/auth";
import { ChallengeUnavailableError, createChallenge } from "../services/liveness";
import { EmailAlreadyRegisteredError, registerUser } from "../services/users";

type PublicUser = Awaited<ReturnType<typeof registerUser>>;

async function sessionResponse(c: Context, user: PublicUser, status: 200 | 201) {
  const { token, expiresIn } = await signToken(user.id);
  return c.json({ token, expiresIn, user }, status);
}

/** Converte erros de login em respostas HTTP; repassa os demais. */
function handleLoginError(c: Context, error: unknown) {
  if (error instanceof AccountLockedError) {
    c.header("Retry-After", String(error.retryAfterSeconds));
    return c.json(
      { error: error.message, retryAfterSeconds: error.retryAfterSeconds },
      429,
    );
  }
  if (error instanceof InvalidCredentialsError) {
    return c.json({ error: error.message }, 401);
  }
  throw error;
}

export const authRoutes = new Hono<AuthEnv>()
  .post("/register", validate("json", registerSchema), async (c) => {
    try {
      const user = await registerUser(c.req.valid("json"));
      // Já devolve a sessão: o usuário entra no cofre logo após o cadastro.
      return await sessionResponse(c, user, 201);
    } catch (error) {
      if (error instanceof EmailAlreadyRegisteredError) {
        return c.json({ error: error.message }, 409);
      }
      throw error;
    }
  })
  // Desafio de prova de vida: o cliente pede logo antes de mostrar as setas.
  .post("/login/challenge", (c) => {
    try {
      return c.json(createChallenge(), 201);
    } catch (error) {
      if (error instanceof ChallengeUnavailableError) {
        return c.json({ error: error.message }, 503);
      }
      throw error;
    }
  })
  .post("/login/face", validate("json", faceLoginSchema), async (c) => {
    try {
      return await sessionResponse(c, await loginWithFace(c.req.valid("json")), 200);
    } catch (error) {
      return handleLoginError(c, error);
    }
  })
  .post("/login/pin", validate("json", pinLoginSchema), async (c) => {
    const { email, pin } = c.req.valid("json");
    try {
      return await sessionResponse(c, await loginWithPin(email, pin), 200);
    } catch (error) {
      return handleLoginError(c, error);
    }
  })
  .get("/me", authGuard, async (c) => {
    const user = await getPublicUser(c.get("userId"));
    if (!user) return c.json({ error: "Usuário não encontrado" }, 404);
    return c.json({ user });
  });
