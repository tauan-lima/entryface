import { prisma } from "../db";
import { decrypt, decryptOptional, encrypt, encryptOptional } from "../lib/crypto";
import type { Prisma } from "../generated/prisma/client";
import type {
  CreateEntryInput,
  ListEntriesQuery,
  UpdateEntryInput,
} from "../schemas/vault";

/**
 * Regras do cofre. Toda consulta é escopada por userId: um usuário nunca
 * enxerga (nem descobre a existência de) dados de outro. Não encontrado = 404.
 */

export class NotFoundError extends Error {}
export class ConflictError extends Error {}

const summarySelect = {
  id: true,
  title: true,
  username: true,
  url: true,
  tags: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true } },
} satisfies Prisma.VaultEntrySelect;

type EntryRow = Prisma.VaultEntryGetPayload<{ select: typeof summarySelect }>;

/** Resumo para listagem: sem senha e sem anotações (só indica se existem). */
function toSummary({ notes, ...entry }: EntryRow) {
  return { ...entry, hasNotes: notes !== null };
}

async function assertCategoryOwnership(userId: string, categoryId: string | null | undefined) {
  if (!categoryId) return;
  const category = await prisma.category.findFirst({
    where: { id: categoryId, userId },
    select: { id: true },
  });
  if (!category) throw new NotFoundError("Categoria não encontrada");
}

// --- Entradas ---------------------------------------------------------------

export async function listEntries(userId: string, query: ListEntriesQuery) {
  const where: Prisma.VaultEntryWhereInput = { userId };

  if (query.search) {
    const contains = { contains: query.search, mode: "insensitive" } as const;
    where.OR = [{ title: contains }, { username: contains }, { url: contains }];
  }
  if (query.categoryId) where.categoryId = query.categoryId;
  if (query.tag) where.tags = { has: query.tag };

  const entries = await prisma.vaultEntry.findMany({
    where,
    select: summarySelect,
    orderBy: [{ title: "asc" }, { createdAt: "desc" }],
  });
  return entries.map(toSummary);
}

/** Detalhe completo, com senha e anotações decifradas. */
export async function getEntry(userId: string, id: string) {
  const entry = await prisma.vaultEntry.findFirst({
    where: { id, userId },
    select: { ...summarySelect, password: true },
  });
  if (!entry) throw new NotFoundError("Entrada não encontrada");

  const { password, notes, ...rest } = entry;
  return {
    ...toSummary({ ...rest, notes }),
    password: decrypt(password),
    notes: decryptOptional(notes),
  };
}

export async function createEntry(userId: string, input: CreateEntryInput) {
  await assertCategoryOwnership(userId, input.categoryId);

  const entry = await prisma.vaultEntry.create({
    data: {
      userId,
      title: input.title,
      username: input.username,
      url: input.url,
      tags: input.tags,
      categoryId: input.categoryId,
      password: encrypt(input.password),
      notes: encryptOptional(input.notes),
    },
    select: { id: true },
  });
  return getEntry(userId, entry.id);
}

export async function updateEntry(userId: string, id: string, input: UpdateEntryInput) {
  const existing = await prisma.vaultEntry.findFirst({
    where: { id, userId },
    select: { id: true },
  });
  if (!existing) throw new NotFoundError("Entrada não encontrada");
  await assertCategoryOwnership(userId, input.categoryId);

  const data: Prisma.VaultEntryUncheckedUpdateInput = {
    title: input.title,
    username: input.username,
    url: input.url,
    tags: input.tags,
    categoryId: input.categoryId,
  };
  if (input.password !== undefined) data.password = encrypt(input.password);
  if (input.notes !== undefined) data.notes = encryptOptional(input.notes);

  await prisma.vaultEntry.update({ where: { id }, data });
  return getEntry(userId, id);
}

export async function deleteEntry(userId: string, id: string) {
  const { count } = await prisma.vaultEntry.deleteMany({ where: { id, userId } });
  if (count === 0) throw new NotFoundError("Entrada não encontrada");
}

// --- Categorias ---------------------------------------------------------------

export async function listCategories(userId: string) {
  const categories = await prisma.category.findMany({
    where: { userId },
    select: { id: true, name: true, _count: { select: { entries: true } } },
    orderBy: { name: "asc" },
  });
  return categories.map(({ _count, ...category }) => ({
    ...category,
    entryCount: _count.entries,
  }));
}

function isUniqueConstraintError(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

export async function createCategory(userId: string, name: string) {
  try {
    const category = await prisma.category.create({
      data: { userId, name },
      select: { id: true, name: true },
    });
    return { ...category, entryCount: 0 };
  } catch (error) {
    if (isUniqueConstraintError(error)) throw new ConflictError("Já existe uma categoria com esse nome");
    throw error;
  }
}

export async function renameCategory(userId: string, id: string, name: string) {
  const existing = await prisma.category.findFirst({ where: { id, userId }, select: { id: true } });
  if (!existing) throw new NotFoundError("Categoria não encontrada");
  try {
    const category = await prisma.category.update({
      where: { id },
      data: { name },
      select: { id: true, name: true, _count: { select: { entries: true } } },
    });
    const { _count, ...rest } = category;
    return { ...rest, entryCount: _count.entries };
  } catch (error) {
    if (isUniqueConstraintError(error)) throw new ConflictError("Já existe uma categoria com esse nome");
    throw error;
  }
}

/** As entradas da categoria continuam no cofre, só ficam sem categoria. */
export async function deleteCategory(userId: string, id: string) {
  const { count } = await prisma.category.deleteMany({ where: { id, userId } });
  if (count === 0) throw new NotFoundError("Categoria não encontrada");
}

// --- Tags ---------------------------------------------------------------------

export async function listTags(userId: string) {
  const entries = await prisma.vaultEntry.findMany({ where: { userId }, select: { tags: true } });
  const counts = new Map<string, number>();
  for (const { tags } of entries) {
    for (const tag of tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
