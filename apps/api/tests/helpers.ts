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

export const defaultUser = {
  name: "Maria Silva",
  email: "maria@example.com",
  pin: "123456",
  faceDescriptor: makeDescriptor(1),
};
