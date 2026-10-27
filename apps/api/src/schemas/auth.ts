import { DIRECTIONS, LANDMARK_COUNT } from "@repo/liveness";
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

const pointSchema = z.object({
  x: z.number().finite().min(-10_000).max(10_000),
  y: z.number().finite().min(-10_000).max(10_000),
});

/** Uma leitura do rosto: descriptor + os 68 pontos faciais do mesmo frame. */
const faceSampleSchema = z.object({
  descriptor: faceDescriptorSchema,
  landmarks: z.array(pointSchema).length(LANDMARK_COUNT),
});

/**
 * Login facial com prova de vida: leitura de frente (`neutral`) e uma leitura
 * para cada direção do desafio, na ordem sorteada pelo servidor.
 */
export const faceLoginSchema = z.object({
  email: emailSchema,
  challengeId: z.uuid("Desafio inválido"),
  neutral: faceSampleSchema,
  steps: z
    .array(faceSampleSchema.extend({ direction: z.enum(DIRECTIONS) }))
    .min(1)
    .max(4),
});

export type FaceLoginInput = z.infer<typeof faceLoginSchema>;

export const pinLoginSchema = z.object({
  email: emailSchema,
  pin: pinSchema,
});
