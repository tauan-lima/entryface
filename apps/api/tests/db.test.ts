import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { prisma } from "../src/db";
import { resetDatabase } from "./helpers";

describe("Prisma + PostgreSQL", () => {
  beforeEach(resetDatabase);
  afterAll(resetDatabase);

  it("usa o banco de teste", () => {
    expect(process.env.DATABASE_URL).toEndWith("/entryface_test");
  });

  it("cria e lê um morador com os valores padrão", async () => {
    await prisma.resident.create({
      data: {
        name: "Teste",
        cpf: "52998224725",
        unit: "Bloco A, apto 101",
        faceDescriptor: "cifrado",
      },
    });

    const found = await prisma.resident.findUniqueOrThrow({ where: { cpf: "52998224725" } });
    expect(found.active).toBe(true);
    expect(found.vehiclePlate).toBeNull();
    expect(found.lastAccessAt).toBeNull();
  });

  it("não aceita dois moradores com o mesmo CPF", async () => {
    const data = { name: "A", cpf: "52998224725", unit: "101", faceDescriptor: "x" };
    await prisma.resident.create({ data });
    const duplicate = prisma.resident.create({ data: { ...data, name: "B" } }).then(
      () => null,
      (error: unknown) => error,
    );
    expect(await duplicate).toMatchObject({ code: "P2002" });
  });
});
