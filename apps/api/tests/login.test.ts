import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { sign } from "hono/jwt";
import { prisma } from "../src/db";
import {
  app,
  defaultUser,
  makeDescriptor,
  postJson,
  readJson,
  resetDatabase,
  shiftDescriptor,
} from "./helpers";

const { email, pin, faceDescriptor } = defaultUser;

function getMe(token?: string) {
  return app.request("/auth/me", {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

describe("autenticação", () => {
  beforeEach(async () => {
    await resetDatabase();
    await postJson("/auth/register", defaultUser);
  });
  afterAll(resetDatabase);

  it("o cadastro já retorna um token válido", async () => {
    await resetDatabase();
    const res = await postJson("/auth/register", defaultUser);
    const { token } = await readJson(res);
    expect((await getMe(token)).status).toBe(200);
  });

  describe("POST /auth/login/face", () => {
    it("aceita um rosto parecido (dentro do threshold)", async () => {
      const res = await postJson("/auth/login/face", {
        email,
        faceDescriptor: shiftDescriptor(faceDescriptor, 0.02),
      });
      expect(res.status).toBe(200);

      const body = await readJson(res);
      expect(body.token).toBeString();
      expect(body.expiresIn).toBe(3600);
      expect(body.user.email).toBe(email);
    });

    it("rejeita um rosto diferente (fora do threshold)", async () => {
      const res = await postJson("/auth/login/face", {
        email,
        faceDescriptor: makeDescriptor(99),
      });
      expect(res.status).toBe(401);
      expect(await readJson(res)).toEqual({ error: "Rosto não reconhecido" });
    });

    it("responde igual para email inexistente (sem revelar cadastro)", async () => {
      const res = await postJson("/auth/login/face", {
        email: "ninguem@example.com",
        faceDescriptor,
      });
      expect(res.status).toBe(401);
      expect(await readJson(res)).toEqual({ error: "Rosto não reconhecido" });
    });
  });

  describe("POST /auth/login/pin", () => {
    it("aceita o PIN correto", async () => {
      const res = await postJson("/auth/login/pin", { email, pin });
      expect(res.status).toBe(200);
      expect((await readJson(res)).token).toBeString();
    });

    it("rejeita PIN incorreto", async () => {
      const res = await postJson("/auth/login/pin", { email, pin: "654321" });
      expect(res.status).toBe(401);
      expect(await readJson(res)).toEqual({ error: "Email ou PIN inválidos" });
    });

    it("rejeita email inexistente com a mesma mensagem", async () => {
      const res = await postJson("/auth/login/pin", {
        email: "ninguem@example.com",
        pin,
      });
      expect(res.status).toBe(401);
      expect(await readJson(res)).toEqual({ error: "Email ou PIN inválidos" });
    });
  });

  describe("bloqueio por tentativas", () => {
    it("bloqueia após 5 falhas, inclusive o PIN correto", async () => {
      for (let i = 0; i < 5; i++) {
        await postJson("/auth/login/pin", { email, pin: "000000" });
      }

      const res = await postJson("/auth/login/pin", { email, pin });
      expect(res.status).toBe(429);
      expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);

      const face = await postJson("/auth/login/face", { email, faceDescriptor });
      expect(face.status).toBe(429);
    });

    it("zera o contador após um login bem-sucedido", async () => {
      for (let i = 0; i < 4; i++) {
        await postJson("/auth/login/pin", { email, pin: "000000" });
      }
      expect((await postJson("/auth/login/pin", { email, pin })).status).toBe(200);

      const user = await prisma.user.findUniqueOrThrow({ where: { email } });
      expect(user.failedLoginAttempts).toBe(0);
    });

    it("libera o login quando o bloqueio expira", async () => {
      await prisma.user.update({
        where: { email },
        data: { lockedUntil: new Date(Date.now() - 1000) },
      });
      expect((await postJson("/auth/login/pin", { email, pin })).status).toBe(200);
    });
  });

  describe("GET /auth/me (authGuard)", () => {
    it("retorna o usuário com token válido", async () => {
      const { token } = await readJson(
        await postJson("/auth/login/pin", { email, pin }),
      );
      const res = await getMe(token);
      expect(res.status).toBe(200);
      expect((await readJson(res)).user.email).toBe(email);
    });

    it("retorna 401 sem token", async () => {
      expect((await getMe()).status).toBe(401);
    });

    it("retorna 401 com token adulterado", async () => {
      const { token } = await readJson(
        await postJson("/auth/login/pin", { email, pin }),
      );
      expect((await getMe(`${token}x`)).status).toBe(401);
    });

    it("retorna 401 com token assinado por outro segredo", async () => {
      const forged = await sign(
        { sub: "qualquer", exp: Math.floor(Date.now() / 1000) + 60 },
        "outro-segredo-com-pelo-menos-32-caracteres",
        "HS256",
      );
      expect((await getMe(forged)).status).toBe(401);
    });

    it("retorna 401 com token expirado", async () => {
      const expired = await sign(
        { sub: "qualquer", exp: Math.floor(Date.now() / 1000) - 60 },
        process.env.JWT_SECRET!,
        "HS256",
      );
      expect((await getMe(expired)).status).toBe(401);
    });
  });
});
