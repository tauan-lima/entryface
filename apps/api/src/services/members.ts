import { prisma } from "../db";
import { env } from "../env";
import { euclideanDistance, openDescriptor, sealDescriptor, type FaceDescriptor } from "../lib/face";
import type { Prisma } from "../generated/prisma/client";
import type { CreateMemberInput, UpdateMemberInput } from "../schemas/members";

export class NotFoundError extends Error {}
export class ConflictError extends Error {}

/** Dados do aluno que saem da API (o descriptor facial nunca sai). */
const memberSelect = {
  id: true,
  name: true,
  cpf: true,
  email: true,
  phone: true,
  plan: true,
  planExpiresAt: true,
  active: true,
  lastAccessAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.MemberSelect;

type MemberRow = Prisma.MemberGetPayload<{ select: typeof memberSelect }>;

/** "granted": pode passar; "inactive": aluno desativado; "expired": plano vencido. */
export type AccessStatus = "granted" | "inactive" | "expired";

/** Data de hoje (AAAA-MM-DD) no fuso da academia. */
export function todayInGym(now = new Date()) {
  // en-CA formata como AAAA-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: env.GYM_TIMEZONE }).format(now);
}

/** Datas @db.Date chegam como meia-noite UTC; só o dia importa. */
export function toIsoDate(date: Date | null) {
  return date ? date.toISOString().slice(0, 10) : null;
}

function fromIsoDate(date: string | null | undefined) {
  if (date === undefined) return undefined;
  return date === null ? null : new Date(`${date}T00:00:00.000Z`);
}

export function accessStatus(member: { active: boolean; planExpiresAt: Date | null }): AccessStatus {
  if (!member.active) return "inactive";
  const expiresAt = toIsoDate(member.planExpiresAt);
  // O plano vale até o fim do dia do vencimento.
  if (expiresAt && expiresAt < todayInGym()) return "expired";
  return "granted";
}

function toPublic(member: MemberRow) {
  return {
    ...member,
    planExpiresAt: toIsoDate(member.planExpiresAt),
    status: accessStatus(member),
  };
}

export type PublicMember = ReturnType<typeof toPublic>;

/**
 * Identificação 1:N: compara o rosto com o de todos os alunos e devolve o mais
 * parecido, se estiver dentro do limite. Os descriptors são decifrados a cada
 * consulta, o que é rápido para alguns milhares de alunos.
 */
export async function findClosestMember(
  descriptor: FaceDescriptor,
  { excludeId, threshold = env.FACE_MATCH_THRESHOLD }: { excludeId?: string; threshold?: number } = {},
) {
  const members = await prisma.member.findMany({
    where: excludeId ? { id: { not: excludeId } } : undefined,
    select: { ...memberSelect, faceDescriptor: true },
  });

  let best: { member: (typeof members)[number]; stored: FaceDescriptor; distance: number } | null =
    null;
  for (const member of members) {
    const stored = openDescriptor(member.faceDescriptor);
    const distance = euclideanDistance(stored, descriptor);
    if (distance <= threshold && (!best || distance < best.distance)) {
      best = { member, stored, distance };
    }
  }
  if (!best) return null;

  const { faceDescriptor: _sealed, ...member } = best.member;
  return { member, descriptor: best.stored, distance: best.distance };
}

/** Um rosto só pode pertencer a um aluno, senão a catraca não sabe quem é quem. */
async function assertFaceNotTaken(descriptor: FaceDescriptor, excludeId?: string) {
  const match = await findClosestMember(descriptor, { excludeId });
  if (match) {
    throw new ConflictError(`Este rosto já está cadastrado para ${match.member.name}`);
  }
}

function isUniqueConstraintError(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

const CPF_TAKEN = "Já existe um aluno com este CPF";

export async function listMembers(search?: string) {
  const where: Prisma.MemberWhereInput = {};
  if (search) {
    const digits = search.replace(/\D/g, "");
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      ...(digits ? [{ cpf: { startsWith: digits } }] : []),
    ];
  }
  const members = await prisma.member.findMany({
    where,
    select: memberSelect,
    orderBy: { name: "asc" },
  });
  return members.map(toPublic);
}

export async function getMember(id: string) {
  const member = await prisma.member.findUnique({ where: { id }, select: memberSelect });
  if (!member) throw new NotFoundError("Aluno não encontrado");
  return toPublic(member);
}

export async function createMember(input: CreateMemberInput) {
  const existing = await prisma.member.findUnique({
    where: { cpf: input.cpf },
    select: { id: true },
  });
  if (existing) throw new ConflictError(CPF_TAKEN);
  await assertFaceNotTaken(input.faceDescriptor);

  try {
    const member = await prisma.member.create({
      data: {
        name: input.name,
        cpf: input.cpf,
        email: input.email ?? null,
        phone: input.phone ?? null,
        plan: input.plan,
        planExpiresAt: fromIsoDate(input.planExpiresAt ?? null),
        active: input.active,
        faceDescriptor: sealDescriptor(input.faceDescriptor),
      },
      select: memberSelect,
    });
    return toPublic(member);
  } catch (error) {
    // Corrida entre dois cadastros com o mesmo CPF.
    if (isUniqueConstraintError(error)) throw new ConflictError(CPF_TAKEN);
    throw error;
  }
}

export async function updateMember(id: string, input: UpdateMemberInput) {
  const existing = await prisma.member.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new NotFoundError("Aluno não encontrado");
  if (input.faceDescriptor) await assertFaceNotTaken(input.faceDescriptor, id);

  const data: Prisma.MemberUpdateInput = {
    name: input.name,
    cpf: input.cpf,
    email: input.email,
    phone: input.phone,
    plan: input.plan,
    planExpiresAt: fromIsoDate(input.planExpiresAt),
    active: input.active,
  };
  if (input.faceDescriptor) data.faceDescriptor = sealDescriptor(input.faceDescriptor);

  try {
    const member = await prisma.member.update({ where: { id }, data, select: memberSelect });
    return toPublic(member);
  } catch (error) {
    if (isUniqueConstraintError(error)) throw new ConflictError(CPF_TAKEN);
    throw error;
  }
}

export async function deleteMember(id: string) {
  const { count } = await prisma.member.deleteMany({ where: { id } });
  if (count === 0) throw new NotFoundError("Aluno não encontrado");
}

export async function registerAccess(id: string) {
  await prisma.member.update({ where: { id }, data: { lastAccessAt: new Date() } });
}
