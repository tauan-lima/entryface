import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { prisma } from "../src/db";
import { resetDatabase } from "./helpers";

describe("Prisma + PostgreSQL", () => {
  beforeEach(resetDatabase);
  afterAll(resetDatabase);

  it("usa o banco de teste", () => {
    expect(process.env.DATABASE_URL).toEndWith("/entryface_test");
  });

  it("cria e lê um usuário com categoria e entrada do cofre", async () => {
    const user = await prisma.user.create({
      data: {
        email: "teste@example.com",
        name: "Teste",
        faceDescriptor: "cifrado",
        pinHash: "hash",
        categories: { create: { name: "Trabalho" } },
      },
      include: { categories: true },
    });

    await prisma.vaultEntry.create({
      data: {
        title: "GitHub",
        password: "cifrada",
        tags: ["dev", "git"],
        userId: user.id,
        categoryId: user.categories[0]!.id,
      },
    });

    const found = await prisma.user.findUniqueOrThrow({
      where: { email: "teste@example.com" },
      include: { entries: true },
    });

    expect(found.failedLoginAttempts).toBe(0);
    expect(found.entries).toHaveLength(1);
    expect(found.entries[0]!.tags).toEqual(["dev", "git"]);
  });

  it("remove entradas e categorias em cascata ao excluir o usuário", async () => {
    const user = await prisma.user.create({
      data: {
        email: "cascata@example.com",
        name: "Cascata",
        faceDescriptor: "x",
        pinHash: "x",
        entries: { create: { title: "X", password: "x" } },
        categories: { create: { name: "Y" } },
      },
    });

    await prisma.user.delete({ where: { id: user.id } });

    expect(await prisma.vaultEntry.count()).toBe(0);
    expect(await prisma.category.count()).toBe(0);
  });
});
