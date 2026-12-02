import { afterAll, afterEach, beforeEach, describe, expect, it, setSystemTime } from "bun:test";
import { HEAD_POSES } from "@repo/liveness/testing";
import { prisma } from "../src/db";
import { env } from "../src/env";
import {
  buildFaceAccess,
  CPFS,
  createResident,
  defaultResident,
  makeDescriptor,
  mockGate,
  passWithFace,
  postJson,
  readJson,
  requestChallenge,
  resetDatabase,
  shiftDescriptor,
} from "./helpers";

let gate: ReturnType<typeof mockGate>;

describe("cancela", () => {
  beforeEach(async () => {
    await resetDatabase();
    await createResident();
    gate = mockGate();
  });
  afterEach(() => gate.mockRestore());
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
    it("identifica o morador só pelo rosto, abre a cancela e mostra nome e unidade", async () => {
      const res = await passWithFace({ descriptor: shiftDescriptor(defaultResident.faceDescriptor, 0.02) });
      expect(res.status).toBe(200);
      expect(await readJson(res)).toEqual({
        granted: true,
        status: "granted",
        gateOpened: true,
        resident: { name: "Maria Silva", unit: "Bloco B, apto 302", vehiclePlate: "ABC1D23" },
      });

      expect(gate).toHaveBeenCalledTimes(1);
      const [url, init] = gate.mock.calls[0]!;
      expect(String(url)).toBe("http://127.0.0.1:9/open");
      expect(init?.method).toBe("GET");

      const resident = await prisma.resident.findUniqueOrThrow({ where: { cpf: CPFS[0] } });
      expect(resident.lastAccessAt).toBeInstanceOf(Date);
    });

    it("espera GATE_OPEN_DELAY_MS depois da prova de vida antes de chamar /open", async () => {
      const original = env.GATE_OPEN_DELAY_MS;
      env.GATE_OPEN_DELAY_MS = 1500;
      try {
        const started = Date.now();
        let calledAfterMs = -1;
        gate.mockImplementation((async () => {
          calledAfterMs = Date.now() - started;
          return new Response("ok");
        }) as unknown as typeof fetch);

        const body = await readJson(await passWithFace());
        expect(body.gateOpened).toBe(true);
        expect(calledAfterMs).toBeGreaterThanOrEqual(1450);
      } finally {
        env.GATE_OPEN_DELAY_MS = original;
      }
    });

    it("não espera nem chama a cancela quando o morador está inativo", async () => {
      const original = env.GATE_OPEN_DELAY_MS;
      env.GATE_OPEN_DELAY_MS = 1500;
      try {
        await prisma.resident.update({ where: { cpf: CPFS[0] }, data: { active: false } });
        const started = Date.now();
        await passWithFace();
        expect(Date.now() - started).toBeLessThan(1000);
        expect(gate).not.toHaveBeenCalled();
      } finally {
        env.GATE_OPEN_DELAY_MS = original;
      }
    });

    it("escolhe o morador certo entre vários cadastrados", async () => {
      await createResident({
        name: "João",
        cpf: CPFS[1],
        unit: "Bloco A, apto 101",
        faceDescriptor: makeDescriptor(2),
      });
      const res = await passWithFace({ descriptor: makeDescriptor(2) });
      const body = await readJson(res);
      expect(body.resident).toEqual({
        name: "João",
        unit: "Bloco A, apto 101",
        vehiclePlate: "ABC1D23",
      });
    });

    it("morador desativado: não abre a cancela", async () => {
      await prisma.resident.update({ where: { cpf: CPFS[0] }, data: { active: false } });
      const body = await readJson(await passWithFace());
      expect(body).toMatchObject({ granted: false, status: "inactive", gateOpened: false });
      expect(body.resident.name).toBe("Maria Silva");
      expect(gate).not.toHaveBeenCalled();
    });

    it("cancela fora do ar: libera o morador, mas avisa que ela não abriu", async () => {
      gate.mockImplementation((async () => {
        throw new TypeError("fetch failed");
      }) as unknown as typeof fetch);
      const body = await readJson(await passWithFace());
      expect(body).toMatchObject({ granted: true, gateOpened: false });

      const resident = await prisma.resident.findUniqueOrThrow({ where: { cpf: CPFS[0] } });
      expect(resident.lastAccessAt).toBeNull();
    });

    it("cancela responde com erro HTTP: avisa que ela não abriu", async () => {
      gate.mockImplementation((async () => new Response("x", { status: 500 })) as unknown as typeof fetch);
      expect((await readJson(await passWithFace())).gateOpened).toBe(false);
    });

    it("rejeita um rosto que não está cadastrado", async () => {
      const res = await passWithFace({ descriptor: makeDescriptor(99) });
      expect(res.status).toBe(401);
      expect(await readJson(res)).toEqual({ error: "Rosto não reconhecido" });
      expect(gate).not.toHaveBeenCalled();
    });

    it("rejeita uma FOTO, mesmo girada e inclinada para cada direção", async () => {
      const res = await passWithFace({ flat: true });
      expect(res.status).toBe(401);
      expect((await readJson(res)).error).toContain("pessoa real");
      expect(gate).not.toHaveBeenCalled();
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
      expect(gate).toHaveBeenCalledTimes(1);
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
      await createResident({ name: "João", cpf: CPFS[1], faceDescriptor: makeDescriptor(2) });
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
