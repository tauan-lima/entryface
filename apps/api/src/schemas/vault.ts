import { z } from "zod";

/** "" e espaços viram null (campos opcionais vindos de formulários). */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => (value ? value : null));

/** Aceita "github.com" e completa com https://. Só http(s). */
const urlField = z
  .string()
  .trim()
  .max(2048)
  .nullish()
  .transform((value) => {
    if (!value) return null;
    return /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  })
  .pipe(
    z
      .url({ protocol: /^https?$/, error: "URL inválida" })
      .nullable(),
  );

/** Tags: minúsculas, sem duplicadas, até 10 com até 30 caracteres. */
const tagsField = z
  .array(z.string().trim().toLowerCase().min(1).max(30, "Tag com mais de 30 caracteres"))
  .max(10, "Use no máximo 10 tags")
  .transform((tags) => [...new Set(tags)]);

const idField = z.string().min(1).max(64);

export const createEntrySchema = z.object({
  title: z.string().trim().min(1, "Informe um título").max(120),
  username: optionalText(254),
  url: urlField,
  password: z.string().min(1, "Informe a senha").max(1024),
  notes: optionalText(10_000),
  tags: tagsField.default([]),
  categoryId: idField.nullish().transform((value) => value ?? null),
});

/** Atualização parcial: só os campos enviados mudam. */
export const updateEntrySchema = z
  .object({
    title: z.string().trim().min(1, "Informe um título").max(120),
    username: optionalText(254),
    url: urlField,
    password: z.string().min(1, "Informe a senha").max(1024),
    notes: optionalText(10_000),
    tags: tagsField,
    categoryId: idField.nullable(),
  })
  .partial();

export const listEntriesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  categoryId: idField.optional(),
  tag: z.string().trim().toLowerCase().max(30).optional(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Informe um nome").max(40),
});

export const idParamSchema = z.object({ id: idField });

export type CreateEntryInput = z.infer<typeof createEntrySchema>;
export type UpdateEntryInput = z.infer<typeof updateEntrySchema>;
export type ListEntriesQuery = z.infer<typeof listEntriesQuerySchema>;
