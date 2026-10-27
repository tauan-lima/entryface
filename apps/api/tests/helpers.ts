import type { Direction } from "@repo/liveness";
import { HEAD_POSES, synthesizeLandmarks, type HeadPose } from "@repo/liveness/testing";
import { createApp } from "../src/app";
import { prisma } from "../src/db";
import { FACE_DESCRIPTOR_LENGTH } from "../src/lib/face";

export const app = createApp();

/** Limpa todas as tabelas do banco de teste (ordem respeita as FKs). */
export async function resetDatabase() {
  await prisma.vaultEntry.deleteMany();
  await prisma.category.deleteMany();
  await prisma.user.deleteMany();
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

/** Cadastra um usuário e devolve o token da sessão. */
export async function registerAndGetToken(email: string, seed = 1) {
  const res = await postJson("/auth/register", {
    ...defaultUser,
    email,
    faceDescriptor: makeDescriptor(seed),
  });
  const body = await readJson(res);
  return body.token as string;
}

export type Challenge = { challengeId: string; directions: Direction[]; expiresIn: number };

export async function requestChallenge(): Promise<Challenge> {
  return readJson(await postJson("/auth/login/challenge", undefined));
}

type FaceLoginOptions = {
  /** Descriptor enviado em todas as leituras (padrão: o do usuário padrão). */
  descriptor?: number[];
  /** Pose da cabeça em cada passo. Padrão: a pose certa para a direção sorteada. */
  poseFor?: (direction: Direction) => HeadPose;
  /** Direções declaradas nos passos. Padrão: as do desafio. */
  directions?: (challenge: Challenge) => Direction[];
  /** Simula uma foto (todos os pontos no mesmo plano). */
  flat?: boolean;
};

/** Monta o corpo do login facial respondendo ao desafio como uma pessoa real faria. */
export function buildFaceLogin(
  email: string,
  challenge: Challenge,
  {
    descriptor = defaultUser.faceDescriptor,
    poseFor = (direction) => HEAD_POSES[direction],
    directions = (c) => c.directions,
    flat = false,
  }: FaceLoginOptions = {},
) {
  return {
    email,
    challengeId: challenge.challengeId,
    neutral: { descriptor, landmarks: synthesizeLandmarks({ flat }) },
    steps: directions(challenge).map((direction) => ({
      direction,
      descriptor,
      landmarks: synthesizeLandmarks({ ...poseFor(direction), flat }),
    })),
  };
}

/** Pede um desafio e faz o login facial. */
export async function loginWithFace(email: string, options?: FaceLoginOptions) {
  const challenge = await requestChallenge();
  return postJson("/auth/login/face", buildFaceLogin(email, challenge, options));
}

export const defaultUser = {
  name: "Maria Silva",
  email: "maria@example.com",
  pin: "123456",
  faceDescriptor: makeDescriptor(1),
};
