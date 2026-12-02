import { DIRECTIONS, LANDMARK_COUNT } from "@repo/liveness";
import { z } from "zod";
import { faceDescriptorSchema } from "../lib/face";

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
 * Passagem na cancela com prova de vida: leitura de frente (`neutral`) e uma
 * leitura para cada direção do desafio, na ordem sorteada pelo servidor.
 * Não há email nem documento: o morador é identificado só pelo rosto.
 */
export const faceAccessSchema = z.object({
  challengeId: z.uuid("Desafio inválido"),
  neutral: faceSampleSchema,
  steps: z
    .array(faceSampleSchema.extend({ direction: z.enum(DIRECTIONS) }))
    .min(1)
    .max(4),
});

export type FaceAccessInput = z.infer<typeof faceAccessSchema>;
