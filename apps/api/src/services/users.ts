import { prisma } from "../db";
import { sealDescriptor } from "../lib/face";
import type { RegisterInput } from "../schemas/auth";

export class EmailAlreadyRegisteredError extends Error {
  constructor() {
    super("Este email já está cadastrado");
  }
}

/** Dados públicos do usuário (nunca expor hash do PIN nem descriptor). */
export const publicUserSelect = {
  id: true,
  email: true,
  name: true,
  createdAt: true,
} as const;

export async function registerUser(input: RegisterInput) {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existing) throw new EmailAlreadyRegisteredError();

  const pinHash = await Bun.password.hash(input.pin, { algorithm: "argon2id" });

  try {
    return await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        pinHash,
        faceDescriptor: sealDescriptor(input.faceDescriptor),
      },
      select: publicUserSelect,
    });
  } catch (error) {
    // Corrida entre duas requisições com o mesmo email (violação do índice único).
    if (isUniqueConstraintError(error)) throw new EmailAlreadyRegisteredError();
    throw error;
  }
}

function isUniqueConstraintError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "P2002"
  );
}
