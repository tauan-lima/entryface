import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { sign } from "hono/jwt";
import { prisma } from "../src/db";
import { openDescriptor } from "../src/lib/face";
import { isValidCpf } from "../src/schemas/residents";
import { resetAdminLockout } from "../src/services/admin-auth";
import {
  ADMIN_PASSWORD,
  adminToken,
  app,
  CPFS,
  createResident,
  defaultResident,
  makeDescriptor,
  postJson,
  readJson,
  resetDatabase,
  sendJson,
  shiftDescriptor,
} from "./helpers";

describe("POST /admin/login", () => {
  beforeEach(resetAdminLockout);
  afterAll(resetAdminLockout);

  it("devolve um token com a senha certa", async () => {
    const res = await postJson("/admin/login", { password: ADMIN_PASSWORD });
    expect(res.status).toBe(200);
    const { token, expiresIn } = await readJson(res);
    expect(token).toBeString();
    expect(expiresIn).toBe(3600);

    const me = await app.request("/admin/me", { headers: { Authorization: `Bearer ${token}` } });
    expect(me.status).toBe(200);
  });

  it("rejeita senha errada", async () => {
    const res = await postJson("/admin/login", { password: "errada" });
    expect(res.status).toBe(401);
    expect(await readJson(res)).toEqual({ error: "Senha incorreta" });
  });

  it("bloqueia após 5 senhas erradas, inclusive a certa", async () => {
    for (let i = 0; i < 5; i++) await postJson("/admin/login", { password: "errada" });
    const res = await postJson("/admin/login", { password: ADMIN_PASSWORD });
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
  });
});

describe("/residents", () => {
  beforeEach(async () => {
    resetAdminLockout();
    await resetDatabase();
  });
  afterAll(resetDatabase);

  describe("proteção", () => {
    it("exige o login da portaria", async () => {
      expect((await app.request("/residents")).status).toBe(401);
    });

    it("rejeita token adulterado ou assinado com outro segredo", async () => {
      const token = await adminToken();
      expect((await sendJson("GET", "/residents", undefined, `${token}x`)).status).toBe(401);

      const forged = await sign(
        { sub: "admin", exp: Math.floor(Date.now() / 1000) + 60 },
        "outro-segredo-com-pelo-menos-32-caracteres",
        "HS256",
      );
      expect((await sendJson("GET", "/residents", undefined, forged)).status).toBe(401);
    });

    it("rejeita token válido que não é de administrador", async () => {
      const other = await sign(
        { sub: "qualquer", exp: Math.floor(Date.now() / 1000) + 60 },
        process.env.JWT_SECRET!,
        "HS256",
      );
      expect((await sendJson("GET", "/residents", undefined, other)).status).toBe(401);
    });
  });

  describe("cadastro", () => {
    it("cria o morador, normaliza CPF, email e placa e não devolve o descriptor", async () => {
      const resident = await createResident({ email: "  Maria@Example.COM " });
      expect(resident).toMatchObject({
        name: "Maria Silva",
        cpf: CPFS[0],
        email: "maria@example.com",
        unit: "Bloco B, apto 302",
        vehiclePlate: "ABC1D23",
        active: true,
        status: "granted",
        lastAccessAt: null,
      });
      expect(resident.faceDescriptor).toBeUndefined();
    });

    it("aceita placa no padrão antigo", async () => {
      const resident = await createResident({ vehiclePlate: "abc 1234" });
      expect(resident.vehiclePlate).toBe("ABC1234");
    });

    it("guarda o descriptor cifrado", async () => {
      await createResident();
      const row = await prisma.resident.findUniqueOrThrow({ where: { cpf: CPFS[0] } });
      expect(row.faceDescriptor.startsWith("v1:")).toBe(true);
      expect(openDescriptor(row.faceDescriptor)).toEqual(defaultResident.faceDescriptor);
    });

    it("campos opcionais em branco viram null", async () => {
      const resident = await createResident({ email: "", phone: " ", vehiclePlate: "" });
      expect(resident).toMatchObject({ email: null, phone: null, vehiclePlate: null });
    });

    it("retorna 409 para CPF repetido", async () => {
      await createResident();
      const res = await postJson(
        "/residents",
        { ...defaultResident, faceDescriptor: makeDescriptor(2) },
        await adminToken(),
      );
      expect(res.status).toBe(409);
      expect((await readJson(res)).error).toBe("Já existe um morador com este CPF");
    });

    it("retorna 409 para um rosto que já pertence a outro morador", async () => {
      await createResident();
      const res = await postJson(
        "/residents",
        {
          ...defaultResident,
          cpf: CPFS[1],
          faceDescriptor: shiftDescriptor(defaultResident.faceDescriptor, 0.01),
        },
        await adminToken(),
      );
      expect(res.status).toBe(409);
      expect((await readJson(res)).error).toBe("Este rosto já está cadastrado para Maria Silva");
    });

    it.each([
      ["CPF com dígito errado", { cpf: "529.982.247-26" }, "cpf"],
      ["CPF com dígitos iguais", { cpf: "111.111.111-11" }, "cpf"],
      ["email inválido", { email: "nao-e-email" }, "email"],
      ["telefone inválido", { phone: "abc" }, "phone"],
      ["placa inválida", { vehiclePlate: "AB12345" }, "vehiclePlate"],
      ["unidade vazia", { unit: " " }, "unit"],
      ["nome vazio", { name: " " }, "name"],
      ["descriptor curto", { faceDescriptor: [0.1, 0.2] }, "faceDescriptor"],
    ])("retorna 400 para %s", async (_label, override, field) => {
      const res = await postJson("/residents", { ...defaultResident, ...override }, await adminToken());
      expect(res.status).toBe(400);
      const body = await readJson(res);
      expect(body.details.map((d: { path: string }) => d.path)).toContain(field);
    });
  });

  describe("listagem, edição e exclusão", () => {
    it("lista em ordem alfabética e busca por nome, CPF, unidade ou placa", async () => {
      await createResident();
      await createResident({
        name: "Ana Souza",
        cpf: CPFS[1],
        unit: "Bloco A, apto 101",
        vehiclePlate: "XYZ9876",
        faceDescriptor: makeDescriptor(2),
      });
      const token = await adminToken();
      const search = async (query: string) =>
        (await readJson(await sendJson("GET", `/residents?search=${encodeURIComponent(query)}`, undefined, token)))
          .residents.map((r: { name: string }) => r.name);

      const all = await readJson(await sendJson("GET", "/residents", undefined, token));
      expect(all.residents.map((r: { name: string }) => r.name)).toEqual(["Ana Souza", "Maria Silva"]);

      expect(await search("mar")).toEqual(["Maria Silva"]);
      expect(await search("111.444")).toEqual(["Ana Souza"]);
      expect(await search("bloco a")).toEqual(["Ana Souza"]);
      expect(await search("abc-1d")).toEqual(["Maria Silva"]);
    });

    it("edita os dados sem trocar o rosto", async () => {
      const { id } = await createResident();
      const res = await sendJson(
        "PUT",
        `/residents/${id}`,
        { unit: "Bloco C, apto 12", active: false },
        await adminToken(),
      );
      expect(res.status).toBe(200);
      expect((await readJson(res)).resident).toMatchObject({
        unit: "Bloco C, apto 12",
        status: "inactive",
      });

      const row = await prisma.resident.findUniqueOrThrow({ where: { id } });
      expect(openDescriptor(row.faceDescriptor)).toEqual(defaultResident.faceDescriptor);
    });

    it("troca o rosto quando vem um novo descriptor", async () => {
      const { id } = await createResident();
      await sendJson("PUT", `/residents/${id}`, { faceDescriptor: makeDescriptor(5) }, await adminToken());
      const row = await prisma.resident.findUniqueOrThrow({ where: { id } });
      expect(openDescriptor(row.faceDescriptor)).toEqual(makeDescriptor(5));
    });

    it("exclui o morador", async () => {
      const { id } = await createResident();
      const token = await adminToken();
      expect((await sendJson("DELETE", `/residents/${id}`, undefined, token)).status).toBe(204);
      expect((await sendJson("GET", `/residents/${id}`, undefined, token)).status).toBe(404);
    });
  });
});

describe("isValidCpf", () => {
  it("confere os dígitos verificadores", () => {
    for (const cpf of CPFS) expect(isValidCpf(cpf)).toBe(true);
    expect(isValidCpf("52998224724")).toBe(false);
    expect(isValidCpf("00000000000")).toBe(false);
    expect(isValidCpf("123")).toBe(false);
  });
});
