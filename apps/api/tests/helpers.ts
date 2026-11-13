import { spyOn } from "bun:test";
import type { Direction } from "@repo/liveness";
import { HEAD_POSES, synthesizeLandmarks, type HeadPose } from "@repo/liveness/testing";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { FACE_DESCRIPTOR_LENGTH } from "../src/lib/face";

export const app = createApp();

/** Limpa todas as tabelas do banco de teste. */
export async function resetDatabase() {
  await prisma.member.deleteMany();
}

/** Descriptor determinístico para testes (valores entre -0.5 e 0.5). */
export function makeDescriptor(seed = 1): number[] {
  return Array.from(
    { length: FACE_DESCRIPTOR_LENGTH },
    (_, i) => Math.sin(seed * 1000 + i) * 0.5,
  );
}

/** Desloca todos os valores do descriptor; distância final = |delta| * sqrt(128). */
export function shiftDescriptor(descriptor: number[], delta: number) {
  return descriptor.map((value) => value + delta);
}

/** Lê o corpo JSON sem tipagem estrita (conveniência para asserts). */
export async function readJson(res: Response): Promise<any> {
  return res.json();
}

export function postJson(path: string, body: unknown, token?: string) {
  return sendJson("POST", path, body, token);
}

export function sendJson(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
  token?: string,
) {
  return app.request(path, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export const ADMIN_PASSWORD = "test-admin-password";

export async function adminToken() {
  const res = await postJson("/admin/login", { password: ADMIN_PASSWORD });
  return (await readJson(res)).token as string;
}

/** CPFs válidos (dígitos verificadores corretos) para os testes. */
export const CPFS = ["52998224725", "11144477735", "39053344705"] as const;

export const defaultMember = {
  name: "Maria Silva",
  cpf: "529.982.247-25",
  email: "maria@example.com",
  phone: "(11) 98888-7777",
  plan: "Mensal",
  planExpiresAt: "2099-12-31",
  faceDescriptor: makeDescriptor(1),
};

/** Cadastra um aluno pela API e devolve o corpo da resposta. */
export async function createMember(overrides: Partial<typeof defaultMember> & Record<string, unknown> = {}) {
  const res = await postJson("/members", { ...defaultMember, ...overrides }, await adminToken());
  if (res.status !== 201) throw new Error(`Cadastro falhou: ${res.status} ${await res.text()}`);
  return (await readJson(res)).member;
}

/**
 * Simula a catraca: intercepta o fetch para http://<TURNSTILE_IP>/open.
 * `respond` decide a resposta (padrão: 200). Restaure com `.mockRestore()`.
 */
export function mockTurnstile(respond: () => Response | Promise<Response> = () => new Response("ok")) {
  return spyOn(globalThis, "fetch").mockImplementation((async () => respond()) as unknown as typeof fetch);
}

export type Challenge = { challengeId: string; directions: Direction[]; expiresIn: number };

export async function requestChallenge(): Promise<Challenge> {
  return readJson(await postJson("/access/challenge", undefined));
}

type FaceAccessOptions = {
  /** Descriptor enviado em todas as leituras (padrão: o do aluno padrão). */
  descriptor?: number[];
  /** Pose da cabeça em cada passo. Padrão: a pose certa para a direção sorteada. */
  poseFor?: (direction: Direction) => HeadPose;
  /** Direções declaradas nos passos. Padrão: as do desafio. */
  directions?: (challenge: Challenge) => Direction[];
  /** Simula uma foto (todos os pontos no mesmo plano). */
  flat?: boolean;
};

/** Monta o corpo da passagem respondendo ao desafio como uma pessoa real faria. */
export function buildFaceAccess(
  challenge: Challenge,
  {
    descriptor = defaultMember.faceDescriptor,
    poseFor = (direction) => HEAD_POSES[direction],
    directions = (c) => c.directions,
    flat = false,
  }: FaceAccessOptions = {},
) {
  return {
    challengeId: challenge.challengeId,
    neutral: { descriptor, landmarks: synthesizeLandmarks({ flat }) },
    steps: directions(challenge).map((direction) => ({
      direction,
      descriptor,
      landmarks: synthesizeLandmarks({ ...poseFor(direction), flat }),
    })),
  };
}

/** Pede um desafio e tenta passar na catraca. */
export async function passWithFace(options?: FaceAccessOptions) {
  const challenge = await requestChallenge();
  return postJson("/access/face", buildFaceAccess(challenge, options));
}
