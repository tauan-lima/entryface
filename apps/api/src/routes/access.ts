import { Hono } from "hono";
import { validate } from "../lib/validation";
import { faceAccessSchema } from "../schemas/access";
import { AccessDeniedError, passTurnstile } from "../services/access";
import { ChallengeUnavailableError, createChallenge } from "../services/liveness";

/** Rotas usadas pela tela da catraca (sem login: o aluno é identificado pelo rosto). */
export const accessRoutes = new Hono()
  // Desafio de prova de vida: o cliente pede logo antes de mostrar as setas.
  .post("/challenge", (c) => {
    try {
      return c.json(createChallenge(), 201);
    } catch (error) {
      if (error instanceof ChallengeUnavailableError) {
        return c.json({ error: error.message }, 503);
      }
      throw error;
    }
  })
  .post("/face", validate("json", faceAccessSchema), async (c) => {
    try {
      return c.json(await passTurnstile(c.req.valid("json")), 200);
    } catch (error) {
      if (error instanceof AccessDeniedError) return c.json({ error: error.message }, 401);
      throw error;
    }
  });
