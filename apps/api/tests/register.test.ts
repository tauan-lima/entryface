import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { prisma } from "../src/db";
import { openDescriptor } from "../src/lib/face";
import { defaultUser, postJson, readJson, resetDatabase } from "./helpers";

describe("POST /auth/register", () => {
  beforeEach(resetDatabase);
  afterAll(resetDatabase);

  it("cria o usuário, retorna só dados públicos e a sessão", async () => {
    const res = await postJson("/auth/register", defaultUser);
    expect(res.status).toBe(201);

    const body = await readJson(res);
    expect(body.user).toMatchObject({
      email: defaultUser.email,
      name: defaultUser.name,
    });
    expect(body.user.pinHash).toBeUndefined();
    expect(body.user.faceDescriptor).toBeUndefined();
    expect(body.token).toBeString();
  });

  it("guarda o PIN com argon2id e o descriptor cifrado", async () => {
    await postJson("/auth/register", defaultUser);
    const user = await prisma.user.findUniqueOrThrow({
      where: { email: defaultUser.email },
    });

    expect(user.pinHash.startsWith("$argon2id$")).toBe(true);
    expect(await Bun.password.verify(defaultUser.pin, user.pinHash)).toBe(true);
    expect(user.faceDescriptor.startsWith("v1:")).toBe(true);
    expect(openDescriptor(user.faceDescriptor)).toEqual(
      defaultUser.faceDescriptor,
    );
  });

  it("normaliza o email (trim + minúsculas)", async () => {
    const res = await postJson("/auth/register", {
      ...defaultUser,
      email: "  Maria@Example.COM ",
    });
    expect(res.status).toBe(201);
    expect((await readJson(res)).user.email).toBe("maria@example.com");
  });

  it("retorna 409 para email duplicado", async () => {
    await postJson("/auth/register", defaultUser);
    const res = await postJson("/auth/register", {
      ...defaultUser,
      email: "MARIA@example.com",
    });
    expect(res.status).toBe(409);
    expect(await readJson(res)).toEqual({
      error: "Este email já está cadastrado",
    });
  });

  it.each([
    ["email inválido", { email: "nao-e-email" }, "email"],
    ["PIN curto", { pin: "123" }, "pin"],
    ["PIN com letras", { pin: "12ab56" }, "pin"],
    ["descriptor curto", { faceDescriptor: [0.1, 0.2] }, "faceDescriptor"],
    ["nome vazio", { name: " " }, "name"],
  ])("retorna 400 para %s", async (_label, override, field) => {
    const res = await postJson("/auth/register", { ...defaultUser, ...override });
    expect(res.status).toBe(400);

    const body = await readJson(res);
    expect(body.error).toBe("Dados inválidos");
    expect(body.details.map((d: { path: string }) => d.path)).toContain(field);
  });

  it("retorna 400 para JSON malformado", async () => {
    const res = await postJson("/auth/register", undefined);
    expect(res.status).toBe(400);
  });
});
