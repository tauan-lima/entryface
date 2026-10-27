import { z } from "zod";
import { faceDescriptorSchema } from "../lib/face";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Email inválido"));

/** PIN numérico de 6 dígitos, usado como fallback do login facial. */
export const pinSchema = z
  .string()
  .regex(/^\d{6}$/, "O PIN precisa ter exatamente 6 dígitos");

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome").max(80),
  email: emailSchema,
  pin: pinSchema,
  faceDescriptor: faceDescriptorSchema,
});

export type RegisterInput = z.infer<typeof registerSchema>;

export const faceLoginSchema = z.object({
  email: emailSchema,
  faceDescriptor: faceDescriptorSchema,
});

export const pinLoginSchema = z.object({
  email: emailSchema,
  pin: pinSchema,
});
