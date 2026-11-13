import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { sign } from "hono/jwt";
import { prisma } from "../src/db";
import { openDescriptor } from "../src/lib/face";
import { isValidCpf } from "../src/schemas/members";
import { resetAdminLockout } from "../src/services/admin-auth";
import {
  ADMIN_PASSWORD,
  adminToken,
  app,
  CPFS,
  createMember,
  defaultMember,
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

describe("/members", () => {
  beforeEach(async () => {
    resetAdminLockout();
    await resetDatabase();
  });
  afterAll(resetDatabase);

  describe("proteção", () => {
    it("exige o login administrativo", async () => {
      expect((await app.request("/members")).status).toBe(401);
    });

    it("rejeita token adulterado ou assinado com outro segredo", async () => {
      const token = await adminToken();
      expect((await sendJson("GET", "/members", undefined, `${token}x`)).status).toBe(401);

      const forged = await sign(
        { sub: "admin", exp: Math.floor(Date.now() / 1000) + 60 },
        "outro-segredo-com-pelo-menos-32-caracteres",
        "HS256",
      );
      expect((await sendJson("GET", "/members", undefined, forged)).status).toBe(401);
    });

    it("rejeita token válido que não é de administrador", async () => {
      const other = await sign(
        { sub: "qualquer", exp: Math.floor(Date.now() / 1000) + 60 },
        process.env.JWT_SECRET!,
        "HS256",
      );
      expect((await sendJson("GET", "/members", undefined, other)).status).toBe(401);
    });
  });

  describe("cadastro", () => {
    it("cria o aluno, normaliza CPF e email e não devolve o descriptor", async () => {
      const member = await createMember({ email: "  Maria@Example.COM " });
      expect(member).toMatchObject({
        name: "Maria Silva",
        cpf: CPFS[0],
        email: "maria@example.com",
        plan: "Mensal",
        planExpiresAt: "2099-12-31",
        active: true,
        status: "granted",
        lastAccessAt: null,
      });
      expect(member.faceDescriptor).toBeUndefined();
    });

    it("guarda o descriptor cifrado", async () => {
      await createMember();
      const row = await prisma.member.findUniqueOrThrow({ where: { cpf: CPFS[0] } });
      expect(row.faceDescriptor.startsWith("v1:")).toBe(true);
      expect(openDescriptor(row.faceDescriptor)).toEqual(defaultMember.faceDescriptor);
    });

    it("campos opcionais em branco viram null", async () => {
      const member = await createMember({ email: "", phone: " ", planExpiresAt: "" });
      expect(member).toMatchObject({ email: null, phone: null, planExpiresAt: null });
    });

    it("retorna 409 para CPF repetido", async () => {
      await createMember();
      const res = await postJson(
        "/members",
        { ...defaultMember, faceDescriptor: makeDescriptor(2) },
        await adminToken(),
      );
      expect(res.status).toBe(409);
      expect((await readJson(res)).error).toBe("Já existe um aluno com este CPF");
    });

    it("retorna 409 para um rosto que já pertence a outro aluno", async () => {
      await createMember();
      const res = await postJson(
        "/members",
        {
          ...defaultMember,
          cpf: CPFS[1],
          faceDescriptor: shiftDescriptor(defaultMember.faceDescriptor, 0.01),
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
      ["data inválida", { planExpiresAt: "31/12/2026" }, "planExpiresAt"],
      ["plano vazio", { plan: " " }, "plan"],
      ["nome vazio", { name: " " }, "name"],
      ["descriptor curto", { faceDescriptor: [0.1, 0.2] }, "faceDescriptor"],
    ])("retorna 400 para %s", async (_label, override, field) => {
      const res = await postJson("/members", { ...defaultMember, ...override }, await adminToken());
      expect(res.status).toBe(400);
      const body = await readJson(res);
      expect(body.details.map((d: { path: string }) => d.path)).toContain(field);
    });
  });

  describe("listagem, edição e exclusão", () => {
    it("lista em ordem alfabética e busca por nome ou CPF", async () => {
      await createMember();
      await createMember({ name: "Ana Souza", cpf: CPFS[1], faceDescriptor: makeDescriptor(2) });
      const token = await adminToken();

      const all = await readJson(await sendJson("GET", "/members", undefined, token));
      expect(all.members.map((m: { name: string }) => m.name)).toEqual(["Ana Souza", "Maria Silva"]);

      const byName = await readJson(await sendJson("GET", "/members?search=mar", undefined, token));
      expect(byName.members).toHaveLength(1);

      const byCpf = await readJson(await sendJson("GET", "/members?search=111.444", undefined, token));
      expect(byCpf.members[0].name).toBe("Ana Souza");
    });

    it("edita os dados sem trocar o rosto", async () => {
      const { id } = await createMember();
      const res = await sendJson(
        "PUT",
        `/members/${id}`,
        { plan: "Anual", planExpiresAt: "2020-01-01", active: true },
        await adminToken(),
      );
      expect(res.status).toBe(200);
      expect((await readJson(res)).member).toMatchObject({ plan: "Anual", status: "expired" });

      const row = await prisma.member.findUniqueOrThrow({ where: { id } });
      expect(openDescriptor(row.faceDescriptor)).toEqual(defaultMember.faceDescriptor);
    });

    it("troca o rosto quando vem um novo descriptor", async () => {
      const { id } = await createMember();
      await sendJson("PUT", `/members/${id}`, { faceDescriptor: makeDescriptor(5) }, await adminToken());
      const row = await prisma.member.findUniqueOrThrow({ where: { id } });
      expect(openDescriptor(row.faceDescriptor)).toEqual(makeDescriptor(5));
    });

    it("exclui o aluno", async () => {
      const { id } = await createMember();
      const token = await adminToken();
      expect((await sendJson("DELETE", `/members/${id}`, undefined, token)).status).toBe(204);
      expect((await sendJson("GET", `/members/${id}`, undefined, token)).status).toBe(404);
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
