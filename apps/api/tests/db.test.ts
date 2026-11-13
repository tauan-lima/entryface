import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { prisma } from "../src/db";
import { resetDatabase } from "./helpers";

describe("Prisma + PostgreSQL", () => {
  beforeEach(resetDatabase);
  afterAll(resetDatabase);

  it("usa o banco de teste", () => {
    expect(process.env.DATABASE_URL).toEndWith("/entryface_test");
  });

  it("cria e lê um aluno com os valores padrão", async () => {
    await prisma.member.create({
      data: {
        name: "Teste",
        cpf: "52998224725",
        plan: "Mensal",
        planExpiresAt: new Date("2026-12-31T00:00:00.000Z"),
        faceDescriptor: "cifrado",
      },
    });

    const found = await prisma.member.findUniqueOrThrow({ where: { cpf: "52998224725" } });
    expect(found.active).toBe(true);
    expect(found.lastAccessAt).toBeNull();
    // Coluna DATE: só o dia é guardado.
    expect(found.planExpiresAt?.toISOString()).toBe("2026-12-31T00:00:00.000Z");
  });

  it("não aceita dois alunos com o mesmo CPF", async () => {
    const data = { name: "A", cpf: "52998224725", plan: "Mensal", faceDescriptor: "x" };
    await prisma.member.create({ data });
    const duplicate = prisma.member.create({ data: { ...data, name: "B" } }).then(
      () => null,
      (error: unknown) => error,
    );
    expect(await duplicate).toMatchObject({ code: "P2002" });
  });
});
