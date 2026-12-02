import { z } from "zod";
import { faceDescriptorSchema } from "../lib/face";

/** CPF válido (dígitos verificadores conferidos), guardado só com os 11 dígitos. */
export function isValidCpf(digits: string) {
  if (!/^\d{11}$/.test(digits) || /^(\d)\1{10}$/.test(digits)) return false;
  const checkDigit = (length: number) => {
    let sum = 0;
    for (let i = 0; i < length; i++) sum += Number(digits[i]) * (length + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return checkDigit(9) === Number(digits[9]) && checkDigit(10) === Number(digits[10]);
}

const cpfSchema = z
  .string()
  .transform((value) => value.replace(/\D/g, ""))
  .refine(isValidCpf, "CPF inválido");

/** Campo opcional: texto vazio vira null (o formulário manda "" quando o campo fica em branco). */
function optional<T extends z.ZodType>(schema: T) {
  return z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    schema.nullable().optional(),
  );
}

const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Email inválido"));

const phoneSchema = z
  .string()
  .trim()
  .regex(/^[\d\s()+-]{8,20}$/, "Telefone inválido");

/** Placa no padrão antigo (ABC1234) ou Mercosul (ABC1D23). Guardada sem hífen e em maiúsculas. */
const vehiclePlateSchema = z
  .string()
  .transform((value) => value.replace(/[\s-]/g, "").toUpperCase())
  .refine((value) => /^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(value), "Placa inválida");

const residentFields = {
  name: z.string().trim().min(2, "Informe o nome").max(80),
  cpf: cpfSchema,
  email: optional(emailSchema),
  phone: optional(phoneSchema),
  unit: z.string().trim().min(1, "Informe a unidade").max(40),
  vehiclePlate: optional(vehiclePlateSchema),
  active: z.boolean(),
};

export const createResidentSchema = z.object({
  ...residentFields,
  active: residentFields.active.default(true),
  faceDescriptor: faceDescriptorSchema,
});

/** Na edição todos os campos são opcionais; o rosto só é trocado se vier um novo descriptor. */
export const updateResidentSchema = z
  .object({ ...residentFields, faceDescriptor: faceDescriptorSchema })
  .partial();

export type CreateResidentInput = z.infer<typeof createResidentSchema>;
export type UpdateResidentInput = z.infer<typeof updateResidentSchema>;

export const listResidentsQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
});

export const idParamSchema = z.object({
  id: z.string().min(1).max(40),
});
