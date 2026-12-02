import { Hono } from "hono";
import { validate } from "../lib/validation";
import { faceAccessSchema } from "../schemas/access";
import { env } from "../env";
import { AccessDeniedError, explainGate, passGate } from "../services/access";
import { ChallengeUnavailableError, createChallenge } from "../services/liveness";

/** Rotas usadas pela tela da cancela (sem login: o morador é identificado pelo rosto). */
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
      return c.json(await passGate(c.req.valid("json")), 200);
    } catch (error) {
      if (error instanceof AccessDeniedError) return c.json({ error: error.message }, 401);
      throw error;
    }
  })
  // Demonstração: mesma decisão de /face, com os números de cada etapa. Desligada por padrão.
  .post("/face/explain", validate("json", faceAccessSchema), async (c) => {
    if (!env.DEMO_MODE) return c.json({ error: "Rota não encontrada" }, 404);
    return c.json(await explainGate(c.req.valid("json")), 200);
  });
