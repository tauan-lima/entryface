import { prisma } from "../db";
import { env } from "../env";
import { euclideanDistance, openDescriptor, sealDescriptor, type FaceDescriptor } from "../lib/face";
import type { Prisma } from "../generated/prisma/client";
import type { CreateResidentInput, UpdateResidentInput } from "../schemas/residents";

export class NotFoundError extends Error {}
export class ConflictError extends Error {}

/** Dados do morador que saem da API (o descriptor facial nunca sai). */
const residentSelect = {
  id: true,
  name: true,
  cpf: true,
  email: true,
  phone: true,
  unit: true,
  vehiclePlate: true,
  active: true,
  lastAccessAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ResidentSelect;

type ResidentRow = Prisma.ResidentGetPayload<{ select: typeof residentSelect }>;

/** "granted": pode passar; "inactive": morador desativado. */
export type AccessStatus = "granted" | "inactive";

export function accessStatus(resident: { active: boolean }): AccessStatus {
  return resident.active ? "granted" : "inactive";
}

function toPublic(resident: ResidentRow) {
  return { ...resident, status: accessStatus(resident) };
}

export type PublicResident = ReturnType<typeof toPublic>;

/**
 * Identificação 1:N: compara o rosto com o de todos os moradores e devolve o mais
 * parecido, se estiver dentro do limite. Os descriptors são decifrados a cada
 * consulta, o que é rápido para alguns milhares de moradores.
 */
export async function findClosestResident(
  descriptor: FaceDescriptor,
  { excludeId, threshold = env.FACE_MATCH_THRESHOLD }: { excludeId?: string; threshold?: number } = {},
) {
  const residents = await prisma.resident.findMany({
    where: excludeId ? { id: { not: excludeId } } : undefined,
    select: { ...residentSelect, faceDescriptor: true },
  });

  let best: { resident: (typeof residents)[number]; stored: FaceDescriptor; distance: number } | null =
    null;
  for (const resident of residents) {
    const stored = openDescriptor(resident.faceDescriptor);
    const distance = euclideanDistance(stored, descriptor);
    if (distance <= threshold && (!best || distance < best.distance)) {
      best = { resident, stored, distance };
    }
  }
  if (!best) return null;

  const { faceDescriptor: _sealed, ...resident } = best.resident;
  return { resident, descriptor: best.stored, distance: best.distance };
}

/** Um rosto só pode pertencer a um morador, senão a cancela não sabe quem é quem. */
async function assertFaceNotTaken(descriptor: FaceDescriptor, excludeId?: string) {
  const match = await findClosestResident(descriptor, { excludeId });
  if (match) {
    throw new ConflictError(`Este rosto já está cadastrado para ${match.resident.name}`);
  }
}

function isUniqueConstraintError(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

const CPF_TAKEN = "Já existe um morador com este CPF";
const NOT_FOUND = "Morador não encontrado";

/** Busca por nome, unidade, placa ou CPF. */
export async function listResidents(search?: string) {
  const where: Prisma.ResidentWhereInput = {};
  if (search) {
    // Só trata como CPF o texto feito de dígitos e pontuação (senão "ABC-1D" casaria CPFs com "1").
    const digits = /^[\d.\s-]+$/.test(search) ? search.replace(/\D/g, "") : "";
    const plate = search.replace(/[\s-]/g, "").toUpperCase();
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { unit: { contains: search, mode: "insensitive" } },
      ...(plate ? [{ vehiclePlate: { startsWith: plate } }] : []),
      ...(digits ? [{ cpf: { startsWith: digits } }] : []),
    ];
  }
  const residents = await prisma.resident.findMany({
    where,
    select: residentSelect,
    orderBy: { name: "asc" },
  });
  return residents.map(toPublic);
}

export async function getResident(id: string) {
  const resident = await prisma.resident.findUnique({ where: { id }, select: residentSelect });
  if (!resident) throw new NotFoundError(NOT_FOUND);
  return toPublic(resident);
}

export async function createResident(input: CreateResidentInput) {
  const existing = await prisma.resident.findUnique({
    where: { cpf: input.cpf },
    select: { id: true },
  });
  if (existing) throw new ConflictError(CPF_TAKEN);
  await assertFaceNotTaken(input.faceDescriptor);

  try {
    const resident = await prisma.resident.create({
      data: {
        name: input.name,
        cpf: input.cpf,
        email: input.email ?? null,
        phone: input.phone ?? null,
        unit: input.unit,
        vehiclePlate: input.vehiclePlate ?? null,
        active: input.active,
        faceDescriptor: sealDescriptor(input.faceDescriptor),
      },
      select: residentSelect,
    });
    return toPublic(resident);
  } catch (error) {
    // Corrida entre dois cadastros com o mesmo CPF.
    if (isUniqueConstraintError(error)) throw new ConflictError(CPF_TAKEN);
    throw error;
  }
}

export async function updateResident(id: string, input: UpdateResidentInput) {
  const existing = await prisma.resident.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new NotFoundError(NOT_FOUND);
  if (input.faceDescriptor) await assertFaceNotTaken(input.faceDescriptor, id);

  const data: Prisma.ResidentUpdateInput = {
    name: input.name,
    cpf: input.cpf,
    email: input.email,
    phone: input.phone,
    unit: input.unit,
    vehiclePlate: input.vehiclePlate,
    active: input.active,
  };
  if (input.faceDescriptor) data.faceDescriptor = sealDescriptor(input.faceDescriptor);

  try {
    const resident = await prisma.resident.update({ where: { id }, data, select: residentSelect });
    return toPublic(resident);
  } catch (error) {
    if (isUniqueConstraintError(error)) throw new ConflictError(CPF_TAKEN);
    throw error;
  }
}

export async function deleteResident(id: string) {
  const { count } = await prisma.resident.deleteMany({ where: { id } });
  if (count === 0) throw new NotFoundError(NOT_FOUND);
}

export async function registerAccess(id: string) {
  await prisma.resident.update({ where: { id }, data: { lastAccessAt: new Date() } });
}
