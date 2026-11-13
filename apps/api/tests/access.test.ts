import { afterAll, afterEach, beforeEach, describe, expect, it, setSystemTime } from "bun:test";
import { HEAD_POSES } from "@repo/liveness/testing";
import { prisma } from "../src/db";
import {
  buildFaceAccess,
  CPFS,
  createMember,
  defaultMember,
  makeDescriptor,
  mockTurnstile,
  passWithFace,
  postJson,
  readJson,
  requestChallenge,
  resetDatabase,
  shiftDescriptor,
} from "./helpers";

let turnstile: ReturnType<typeof mockTurnstile>;

describe("catraca", () => {
  beforeEach(async () => {
    await resetDatabase();
    await createMember();
    turnstile = mockTurnstile();
  });
  afterEach(() => turnstile.mockRestore());
  afterAll(resetDatabase);

  describe("POST /access/challenge", () => {
    it("sorteia direções válidas, sem repetir duas seguidas", async () => {
      const res = await postJson("/access/challenge", undefined);
      expect(res.status).toBe(201);

      const challenge = await readJson(res);
      expect(challenge.challengeId).toMatch(/^[0-9a-f-]{36}$/);
      expect(challenge.expiresIn).toBe(60);
      expect(challenge.directions).toHaveLength(2);
      expect(challenge.directions[0]).not.toBe(challenge.directions[1]);
    });
  });

  describe("POST /access/face", () => {
    it("identifica o aluno só pelo rosto, abre a catraca e mostra nome e plano", async () => {
      const res = await passWithFace({ descriptor: shiftDescriptor(defaultMember.faceDescriptor, 0.02) });
      expect(res.status).toBe(200);
      expect(await readJson(res)).toEqual({
        granted: true,
        status: "granted",
        turnstileOpened: true,
        member: { name: "Maria Silva", plan: "Mensal", planExpiresAt: "2099-12-31" },
      });

      expect(turnstile).toHaveBeenCalledTimes(1);
      const [url, init] = turnstile.mock.calls[0]!;
      expect(String(url)).toBe("http://127.0.0.1:9/open");
      expect(init?.method).toBe("GET");

      const member = await prisma.member.findUniqueOrThrow({ where: { cpf: CPFS[0] } });
      expect(member.lastAccessAt).toBeInstanceOf(Date);
    });

    it("escolhe o aluno certo entre vários cadastrados", async () => {
      await createMember({ name: "João", cpf: CPFS[1], plan: "Anual", faceDescriptor: makeDescriptor(2) });
      const res = await passWithFace({ descriptor: makeDescriptor(2) });
      const body = await readJson(res);
      expect(body.member).toMatchObject({ name: "João", plan: "Anual" });
    });

    it("plano vencido: mostra o aluno, mas não abre a catraca", async () => {
      await prisma.member.update({
        where: { cpf: CPFS[0] },
        data: { planExpiresAt: new Date("2020-01-31T00:00:00.000Z") },
      });
      const body = await readJson(await passWithFace());
      expect(body).toMatchObject({ granted: false, status: "expired", turnstileOpened: false });
      expect(body.member.name).toBe("Maria Silva");
      expect(turnstile).not.toHaveBeenCalled();
    });

    it("o plano vale até o fim do dia do vencimento (no fuso da academia)", async () => {
      // 23h de 31/12 em São Paulo = 02h de 01/01 em UTC.
      setSystemTime(new Date("2027-01-01T02:00:00.000Z"));
      try {
        await prisma.member.update({
          where: { cpf: CPFS[0] },
          data: { planExpiresAt: new Date("2026-12-31T00:00:00.000Z") },
        });
        expect((await readJson(await passWithFace())).status).toBe("granted");
      } finally {
        setSystemTime();
      }
    });

    it("aluno desativado: não abre a catraca", async () => {
      await prisma.member.update({ where: { cpf: CPFS[0] }, data: { active: false } });
      const body = await readJson(await passWithFace());
      expect(body).toMatchObject({ granted: false, status: "inactive", turnstileOpened: false });
      expect(turnstile).not.toHaveBeenCalled();
    });

    it("catraca fora do ar: libera o aluno, mas avisa que ela não abriu", async () => {
      turnstile.mockImplementation((async () => {
        throw new TypeError("fetch failed");
      }) as unknown as typeof fetch);
      const body = await readJson(await passWithFace());
      expect(body).toMatchObject({ granted: true, turnstileOpened: false });

      const member = await prisma.member.findUniqueOrThrow({ where: { cpf: CPFS[0] } });
      expect(member.lastAccessAt).toBeNull();
    });

    it("catraca responde com erro HTTP: avisa que ela não abriu", async () => {
      turnstile.mockImplementation((async () => new Response("x", { status: 500 })) as unknown as typeof fetch);
      expect((await readJson(await passWithFace())).turnstileOpened).toBe(false);
    });

    it("rejeita um rosto que não está cadastrado", async () => {
      const res = await passWithFace({ descriptor: makeDescriptor(99) });
      expect(res.status).toBe(401);
      expect(await readJson(res)).toEqual({ error: "Rosto não reconhecido" });
      expect(turnstile).not.toHaveBeenCalled();
    });

    it("rejeita uma FOTO, mesmo girada e inclinada para cada direção", async () => {
      const res = await passWithFace({ flat: true });
      expect(res.status).toBe(401);
      expect((await readJson(res)).error).toContain("pessoa real");
      expect(turnstile).not.toHaveBeenCalled();
    });

    it("rejeita quem não se mexe", async () => {
      const res = await passWithFace({ poseFor: () => ({}) });
      expect(res.status).toBe(401);
    });

    it("rejeita quem vira para a direção errada", async () => {
      const opposite = { up: "down", down: "up", left: "right", right: "left" } as const;
      const res = await passWithFace({ poseFor: (direction) => HEAD_POSES[opposite[direction]] });
      expect(res.status).toBe(401);
    });

    it("rejeita passos fora da ordem sorteada", async () => {
      const res = await passWithFace({ directions: (c) => [...c.directions].reverse() });
      expect(res.status).toBe(401);
    });

    it("o desafio só vale uma vez (não dá para repetir uma requisição capturada)", async () => {
      const body = buildFaceAccess(await requestChallenge());
      expect((await postJson("/access/face", body)).status).toBe(200);

      const replay = await postJson("/access/face", body);
      expect(replay.status).toBe(401);
      expect((await readJson(replay)).error).toContain("tempo para a verificação acabou");
      expect(turnstile).toHaveBeenCalledTimes(1);
    });

    it("rejeita desafio vencido", async () => {
      const challenge = await requestChallenge();
      setSystemTime(new Date(Date.now() + 61_000));
      try {
        const res = await postJson("/access/face", buildFaceAccess(challenge));
        expect(res.status).toBe(401);
      } finally {
        setSystemTime();
      }
    });

    it("rejeita troca de pessoa no meio do desafio", async () => {
      await createMember({ name: "João", cpf: CPFS[1], faceDescriptor: makeDescriptor(2) });
      const body = buildFaceAccess(await requestChallenge());
      body.steps[0]!.descriptor = makeDescriptor(2);
      const res = await postJson("/access/face", body);
      expect(res.status).toBe(401);
      expect(await readJson(res)).toEqual({ error: "Rosto não reconhecido" });
    });

    it("valida o formato dos pontos faciais", async () => {
      const body = buildFaceAccess(await requestChallenge());
      body.neutral.landmarks = body.neutral.landmarks.slice(0, 10);
      expect((await postJson("/access/face", body)).status).toBe(400);
    });
  });
});
