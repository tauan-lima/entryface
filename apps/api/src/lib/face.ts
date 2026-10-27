import { z } from "zod";
import { decrypt, encrypt } from "./crypto";

/** O face-api gera descriptors com 128 dimensões. */
export const FACE_DESCRIPTOR_LENGTH = 128;

export const faceDescriptorSchema = z
  .array(z.number().finite().min(-10).max(10))
  .length(
    FACE_DESCRIPTOR_LENGTH,
    `O descriptor facial precisa ter ${FACE_DESCRIPTOR_LENGTH} valores`,
  );

export type FaceDescriptor = z.infer<typeof faceDescriptorSchema>;

/**
 * Distância euclidiana entre dois descriptors.
 * Quanto menor, mais parecidos os rostos (0 = idênticos).
 */
export function euclideanDistance(a: readonly number[], b: readonly number[]) {
  if (a.length !== b.length) {
    throw new Error("Descriptors com tamanhos diferentes");
  }
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i]! - b[i]!;
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

export function isSameFace(
  a: readonly number[],
  b: readonly number[],
  threshold: number,
) {
  return euclideanDistance(a, b) <= threshold;
}

/** O descriptor é dado biométrico: só vai para o banco cifrado. */
export function sealDescriptor(descriptor: FaceDescriptor): string {
  return encrypt(JSON.stringify(descriptor));
}

export function openDescriptor(sealed: string): FaceDescriptor {
  return faceDescriptorSchema.parse(JSON.parse(decrypt(sealed)));
}
