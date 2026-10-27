import { afterAll, beforeEach, describe, expect, it, setSystemTime } from "bun:test";
import { HEAD_POSES } from "@repo/liveness/testing";
import { sign } from "hono/jwt";
import { prisma } from "../src/db";
import {
  app,
  buildFaceLogin,
  defaultUser,
  loginWithFace,
  makeDescriptor,
  postJson,
  readJson,
  requestChallenge,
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

  describe("POST /auth/login/challenge", () => {
    it("sorteia direções válidas, sem repetir duas seguidas", async () => {
      const res = await postJson("/auth/login/challenge", undefined);
      expect(res.status).toBe(201);

      const challenge = await readJson(res);
      expect(challenge.challengeId).toMatch(/^[0-9a-f-]{36}$/);
      expect(challenge.expiresIn).toBe(60);
      expect(challenge.directions).toHaveLength(2);
      expect(challenge.directions[0]).not.toBe(challenge.directions[1]);
      for (const direction of challenge.directions) {
        expect(["up", "down", "left", "right"]).toContain(direction);
      }
    });

    it("cada desafio é diferente", async () => {
      const a = await requestChallenge();
      const b = await requestChallenge();
      expect(a.challengeId).not.toBe(b.challengeId);
    });
  });

  describe("POST /auth/login/face", () => {
    it("aceita a pessoa real que virou o rosto para as direções sorteadas", async () => {
      const res = await loginWithFace(email, {
        descriptor: shiftDescriptor(faceDescriptor, 0.02),
      });
      expect(res.status).toBe(200);

      const body = await readJson(res);
      expect(body.token).toBeString();
      expect(body.expiresIn).toBe(3600);
      expect(body.user.email).toBe(email);
    });

    it("rejeita uma FOTO, mesmo girada e inclinada para cada direção", async () => {
      const res = await loginWithFace(email, { flat: true });
      expect(res.status).toBe(401);
      expect((await readJson(res)).error).toContain("pessoa real");
    });

    it("rejeita quem não se mexe (mesma pose em todos os passos)", async () => {
      const res = await loginWithFace(email, { poseFor: () => ({}) });
      expect(res.status).toBe(401);
      expect((await readJson(res)).error).toContain("pessoa real");
    });

    it("rejeita quem vira para a direção errada", async () => {
      const opposite = { up: "down", down: "up", left: "right", right: "left" } as const;
      const res = await loginWithFace(email, {
        poseFor: (direction) => HEAD_POSES[opposite[direction]],
      });
      expect(res.status).toBe(401);
    });

    it("rejeita passos fora da ordem sorteada", async () => {
      const res = await loginWithFace(email, {
        directions: (c) => [...c.directions].reverse(),
      });
      expect(res.status).toBe(401);
      expect((await readJson(res)).error).toContain("pessoa real");
    });

    it("rejeita passos faltando", async () => {
      const res = await loginWithFace(email, {
        directions: (c) => c.directions.slice(0, 1),
      });
      expect(res.status).toBe(401);
    });

    it("o desafio só vale uma vez (não dá para repetir uma requisição capturada)", async () => {
      const challenge = await requestChallenge();
      const body = buildFaceLogin(email, challenge);

      expect((await postJson("/auth/login/face", body)).status).toBe(200);

      const replay = await postJson("/auth/login/face", body);
      expect(replay.status).toBe(401);
      expect((await readJson(replay)).error).toContain("tempo para a verificação acabou");
    });

    it("rejeita desafio inexistente", async () => {
      const fake = { challengeId: crypto.randomUUID(), directions: ["left"], expiresIn: 60 } as const;
      const res = await postJson(
        "/auth/login/face",
        buildFaceLogin(email, { ...fake, directions: [...fake.directions] }),
      );
      expect(res.status).toBe(401);
    });

    it("rejeita desafio vencido", async () => {
      const challenge = await requestChallenge();
      setSystemTime(new Date(Date.now() + 61_000));
      try {
        const res = await postJson("/auth/login/face", buildFaceLogin(email, challenge));
        expect(res.status).toBe(401);
        expect((await readJson(res)).error).toContain("tempo para a verificação acabou");
      } finally {
        setSystemTime();
      }
    });

    it("rejeita um rosto diferente que faz o movimento certo", async () => {
      const res = await loginWithFace(email, { descriptor: makeDescriptor(99) });
      expect(res.status).toBe(401);
      expect(await readJson(res)).toEqual({ error: "Rosto não reconhecido" });
    });

    it("rejeita troca de pessoa no meio do desafio", async () => {
      const challenge = await requestChallenge();
      const body = buildFaceLogin(email, challenge);
      body.steps[0]!.descriptor = makeDescriptor(99);
      const res = await postJson("/auth/login/face", body);
      expect(res.status).toBe(401);
      expect(await readJson(res)).toEqual({ error: "Rosto não reconhecido" });
    });

    it("responde igual para email inexistente (sem revelar cadastro)", async () => {
      const res = await loginWithFace("ninguem@example.com");
      expect(res.status).toBe(401);
      expect(await readJson(res)).toEqual({ error: "Rosto não reconhecido" });
    });

    it("tentativas com foto contam para o bloqueio da conta", async () => {
      for (let i = 0; i < 5; i++) await loginWithFace(email, { flat: true });
      expect((await loginWithFace(email)).status).toBe(429);
    });

    it("valida o formato dos pontos faciais", async () => {
      const challenge = await requestChallenge();
      const body = buildFaceLogin(email, challenge);
      body.neutral.landmarks = body.neutral.landmarks.slice(0, 10);
      const res = await postJson("/auth/login/face", body);
      expect(res.status).toBe(400);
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

      const face = await loginWithFace(email);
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
