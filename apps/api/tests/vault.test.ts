import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { prisma } from "../src/db";
import { readJson, registerAndGetToken, resetDatabase, sendJson } from "./helpers";

let maria: string;
let joao: string;

const github = {
  title: "GitHub",
  username: "maria",
  url: "github.com",
  password: "S3nh@-Sup3r-Secreta!",
  notes: "códigos de recuperação: 1234",
  tags: ["Dev", "git", "dev"],
};

async function createEntry(token: string, body: Record<string, unknown> = github) {
  const res = await sendJson("POST", "/vault/entries", body, token);
  return { res, body: await readJson(res) };
}

describe("cofre", () => {
  beforeEach(async () => {
    await resetDatabase();
    maria = await registerAndGetToken("maria@example.com", 1);
    joao = await registerAndGetToken("joao@example.com", 2);
  });
  afterAll(resetDatabase);

  it("exige autenticação em todas as rotas", async () => {
    for (const [method, path] of [
      ["GET", "/vault/entries"],
      ["POST", "/vault/entries"],
      ["GET", "/vault/categories"],
      ["GET", "/vault/tags"],
    ] as const) {
      expect((await sendJson(method, path)).status).toBe(401);
    }
  });

  describe("entradas", () => {
    it("cria, normaliza e devolve a senha decifrada", async () => {
      const { res, body } = await createEntry(maria);
      expect(res.status).toBe(201);
      expect(body.entry).toMatchObject({
        title: "GitHub",
        username: "maria",
        url: "https://github.com",
        password: github.password,
        notes: github.notes,
        tags: ["dev", "git"],
        category: null,
        hasNotes: true,
      });
    });

    it("guarda senha e anotações cifradas no banco", async () => {
      const { body } = await createEntry(maria);
      const row = await prisma.vaultEntry.findUniqueOrThrow({ where: { id: body.entry.id } });

      expect(row.password.startsWith("v1:")).toBe(true);
      expect(row.password).not.toContain(github.password);
      expect(row.notes!.startsWith("v1:")).toBe(true);
      expect(row.notes).not.toContain("1234");
    });

    it("a listagem não expõe senha nem anotações", async () => {
      await createEntry(maria);
      const body = await readJson(await sendJson("GET", "/vault/entries", undefined, maria));

      expect(body.entries).toHaveLength(1);
      expect(body.entries[0].password).toBeUndefined();
      expect(body.entries[0].notes).toBeUndefined();
      expect(body.entries[0].hasNotes).toBe(true);
    });

    it("atualiza parcialmente (só os campos enviados)", async () => {
      const { body } = await createEntry(maria);
      const res = await sendJson(
        "PUT",
        `/vault/entries/${body.entry.id}`,
        { password: "nova-senha", notes: "" },
        maria,
      );
      expect(res.status).toBe(200);

      const { entry } = await readJson(res);
      expect(entry.password).toBe("nova-senha");
      expect(entry.notes).toBeNull();
      expect(entry.title).toBe("GitHub");
      expect(entry.tags).toEqual(["dev", "git"]);
    });

    it("exclui", async () => {
      const { body } = await createEntry(maria);
      const id = body.entry.id;
      expect((await sendJson("DELETE", `/vault/entries/${id}`, undefined, maria)).status).toBe(204);
      expect((await sendJson("GET", `/vault/entries/${id}`, undefined, maria)).status).toBe(404);
    });

    it.each([
      ["título vazio", { title: " " }, "title"],
      ["senha vazia", { password: "" }, "password"],
      ["URL com outro protocolo", { url: "javascript:alert(1)" }, "url"],
      ["tags demais", { tags: Array.from({ length: 11 }, (_, i) => `t${i}`) }, "tags"],
    ])("valida: %s", async (_label, override, field) => {
      const { res, body } = await createEntry(maria, { ...github, ...override });
      expect(res.status).toBe(400);
      expect(body.details.map((d: { path: string }) => d.path)).toContain(field);
    });
  });

  describe("isolamento entre usuários", () => {
    it("um usuário não lê, altera nem exclui entradas de outro", async () => {
      const { body } = await createEntry(maria);
      const id = body.entry.id;

      expect((await sendJson("GET", `/vault/entries/${id}`, undefined, joao)).status).toBe(404);
      expect(
        (await sendJson("PUT", `/vault/entries/${id}`, { title: "hack" }, joao)).status,
      ).toBe(404);
      expect((await sendJson("DELETE", `/vault/entries/${id}`, undefined, joao)).status).toBe(404);

      const list = await readJson(await sendJson("GET", "/vault/entries", undefined, joao));
      expect(list.entries).toEqual([]);

      const still = await readJson(await sendJson("GET", `/vault/entries/${id}`, undefined, maria));
      expect(still.entry.title).toBe("GitHub");
    });

    it("não permite usar a categoria de outro usuário", async () => {
      const cat = await readJson(
        await sendJson("POST", "/vault/categories", { name: "Trabalho" }, maria),
      );
      const { res } = await createEntry(joao, { ...github, categoryId: cat.category.id });
      expect(res.status).toBe(404);
    });
  });

  describe("categorias", () => {
    it("cria, lista com contagem, renomeia e exclui (entradas ficam sem categoria)", async () => {
      const created = await sendJson("POST", "/vault/categories", { name: "Trabalho" }, maria);
      expect(created.status).toBe(201);
      const { category } = await readJson(created);

      const { body } = await createEntry(maria, { ...github, categoryId: category.id });
      expect(body.entry.category).toEqual({ id: category.id, name: "Trabalho" });

      const list = await readJson(await sendJson("GET", "/vault/categories", undefined, maria));
      expect(list.categories).toEqual([{ id: category.id, name: "Trabalho", entryCount: 1 }]);

      const renamed = await sendJson(
        "PUT",
        `/vault/categories/${category.id}`,
        { name: "Empresa" },
        maria,
      );
      expect((await readJson(renamed)).category.name).toBe("Empresa");

      expect(
        (await sendJson("DELETE", `/vault/categories/${category.id}`, undefined, maria)).status,
      ).toBe(204);
      const entry = await readJson(
        await sendJson("GET", `/vault/entries/${body.entry.id}`, undefined, maria),
      );
      expect(entry.entry.category).toBeNull();
    });

    it("rejeita nome duplicado para o mesmo usuário (409), mas permite para outro", async () => {
      await sendJson("POST", "/vault/categories", { name: "Pessoal" }, maria);
      expect(
        (await sendJson("POST", "/vault/categories", { name: "Pessoal" }, maria)).status,
      ).toBe(409);
      expect((await sendJson("POST", "/vault/categories", { name: "Pessoal" }, joao)).status).toBe(
        201,
      );
    });

    it("lista só as categorias do próprio usuário", async () => {
      await sendJson("POST", "/vault/categories", { name: "Da Maria" }, maria);
      const list = await readJson(await sendJson("GET", "/vault/categories", undefined, joao));
      expect(list.categories).toEqual([]);
    });
  });

  describe("busca, filtros e tags", () => {
    let trabalhoId: string;

    beforeEach(async () => {
      const cat = await readJson(
        await sendJson("POST", "/vault/categories", { name: "Trabalho" }, maria),
      );
      trabalhoId = cat.category.id;

      await createEntry(maria, {
        title: "GitHub",
        username: "maria-dev",
        url: "github.com",
        password: "x",
        tags: ["dev"],
        categoryId: trabalhoId,
      });
      await createEntry(maria, {
        title: "Banco",
        username: "maria",
        url: "banco.com.br",
        password: "x",
        tags: ["financas"],
      });
      await createEntry(maria, {
        title: "GitLab",
        password: "x",
        tags: ["dev", "financas"],
      });
      // Outro usuário com título parecido: nunca pode aparecer na busca da Maria.
      await createEntry(joao, { title: "GitHub do João", password: "x", tags: ["dev"] });
    });

    async function titles(query: string) {
      const body = await readJson(
        await sendJson("GET", `/vault/entries${query}`, undefined, maria),
      );
      return body.entries.map((e: { title: string }) => e.title);
    }

    it("busca por título, login ou URL sem diferenciar maiúsculas", async () => {
      expect(await titles("?search=git")).toEqual(["GitHub", "GitLab"]);
      expect(await titles("?search=MARIA-DEV")).toEqual(["GitHub"]);
      expect(await titles("?search=banco.com")).toEqual(["Banco"]);
    });

    it("filtra por categoria e por tag, combinando com a busca", async () => {
      expect(await titles(`?categoryId=${trabalhoId}`)).toEqual(["GitHub"]);
      expect(await titles("?tag=financas")).toEqual(["Banco", "GitLab"]);
      expect(await titles("?tag=dev&search=lab")).toEqual(["GitLab"]);
    });

    it("lista as tags do usuário com contagem", async () => {
      const body = await readJson(await sendJson("GET", "/vault/tags", undefined, maria));
      expect(body.tags).toEqual([
        { name: "dev", count: 2 },
        { name: "financas", count: 2 },
      ]);
    });
  });
});
