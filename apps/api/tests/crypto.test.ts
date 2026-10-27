import { describe, expect, it } from "bun:test";
import { decrypt, encrypt } from "../src/lib/crypto";
import {
  euclideanDistance,
  isSameFace,
  openDescriptor,
  sealDescriptor,
} from "../src/lib/face";
import { makeDescriptor, shiftDescriptor } from "./helpers";

describe("AES-256-GCM", () => {
  it("cifra e decifra (round-trip), inclusive unicode", () => {
    const secret = "s3nh@ çom acentuação 🔐";
    expect(decrypt(encrypt(secret))).toBe(secret);
  });

  it("usa IV aleatório: o mesmo texto gera cifras diferentes", () => {
    expect(encrypt("igual")).not.toBe(encrypt("igual"));
  });

  it("não guarda o texto puro no payload", () => {
    const payload = encrypt("minha-senha-secreta");
    expect(payload.startsWith("v1:")).toBe(true);
    expect(payload).not.toContain("minha-senha-secreta");
  });

  it("detecta adulteração do texto cifrado", () => {
    const [v, iv, tag, data] = encrypt("valor").split(":");
    const tampered = Buffer.from(data!, "base64");
    tampered[0] = tampered[0]! ^ 0xff;
    expect(() =>
      decrypt([v, iv, tag, tampered.toString("base64")].join(":")),
    ).toThrow();
  });

  it("rejeita formato inválido", () => {
    expect(() => decrypt("qualquer-coisa")).toThrow();
  });
});

describe("descriptor facial", () => {
  it("distância zero para descriptors iguais", () => {
    const d = makeDescriptor(1);
    expect(euclideanDistance(d, d)).toBe(0);
  });

  it("aplica o threshold", () => {
    const d = makeDescriptor(1);
    // 0.02 * sqrt(128) ≈ 0.226 (mesmo rosto); 0.06 * sqrt(128) ≈ 0.679 (outro rosto)
    expect(isSameFace(d, shiftDescriptor(d, 0.02), 0.5)).toBe(true);
    expect(isSameFace(d, shiftDescriptor(d, 0.06), 0.5)).toBe(false);
  });

  it("sela e abre o descriptor cifrado", () => {
    const d = makeDescriptor(7);
    const sealed = sealDescriptor(d);
    expect(sealed).not.toContain(String(d[0]));
    expect(openDescriptor(sealed)).toEqual(d);
  });
});
