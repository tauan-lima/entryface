import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { env } from "./env";
import { authRoutes } from "./routes/auth";
import { healthRoutes } from "./routes/health";
import { vaultRoutes } from "./routes/vault";

export function createApp() {
  const app = new Hono();

  if (env.NODE_ENV !== "test") {
    app.use("*", logger());
  }
  app.use("*", secureHeaders());
  app.use(
    "*",
    cors({
      origin: env.WEB_ORIGIN,
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
      maxAge: 600,
    }),
  );
  // Nenhum payload legítimo passa de alguns KB (o descriptor tem 128 números).
  app.use(
    "*",
    bodyLimit({
      maxSize: 64 * 1024,
      onError: (c) => c.json({ error: "Requisição muito grande" }, 413),
    }),
  );

  app.route("/health", healthRoutes);
  app.route("/auth", authRoutes);
  app.route("/vault", vaultRoutes);

  app.notFound((c) => c.json({ error: "Rota não encontrada" }, 404));

  app.onError((error, c) => {
    if (error instanceof HTTPException) {
      return c.json({ error: error.message }, error.status);
    }
    // Não vaza detalhes internos para o cliente.
    console.error(error);
    return c.json({ error: "Erro interno do servidor" }, 500);
  });

  return app;
}

export type App = ReturnType<typeof createApp>;
