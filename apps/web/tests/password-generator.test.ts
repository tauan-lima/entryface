import { describe, expect, it } from "bun:test";
import {
  CHARSETS,
  DEFAULT_PASSWORD_OPTIONS,
  estimateStrength,
  generatePassword,
  MAX_LENGTH,
  MIN_LENGTH,
  secureRandomInt,
} from "@/lib/password-generator";
import { addTag, MAX_TAGS } from "@/components/vault/tags-input";

const has = (password: string, charset: string) =>
  [...password].some((char) => charset.includes(char));

describe("generatePassword", () => {
  it("respeita o tamanho pedido e os limites", () => {
    expect(generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 32 })).toHaveLength(32);
    expect(generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 2 })).toHaveLength(MIN_LENGTH);
    expect(generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 500 })).toHaveLength(MAX_LENGTH);
  });

  it("inclui ao menos um caractere de cada conjunto escolhido", () => {
    for (let i = 0; i < 200; i++) {
      const password = generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: MIN_LENGTH });
      expect(has(password, CHARSETS.lowercase)).toBe(true);
      expect(has(password, CHARSETS.uppercase)).toBe(true);
      expect(has(password, CHARSETS.digits)).toBe(true);
      expect(has(password, CHARSETS.symbols)).toBe(true);
    }
  });

  it("usa só os conjuntos ligados", () => {
    const password = generatePassword({
      length: 40,
      lowercase: false,
      uppercase: false,
      digits: true,
      symbols: false,
    });
    expect(password).toMatch(/^\d{40}$/);
  });

  it("pode evitar caracteres ambíguos", () => {
    for (let i = 0; i < 50; i++) {
      const password = generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 64, excludeAmbiguous: true });
      expect(password).not.toMatch(/[0O1lI|]/);
    }
  });

  it("falha sem nenhum conjunto", () => {
    expect(() =>
      generatePassword({ length: 10, lowercase: false, uppercase: false, digits: false, symbols: false }),
    ).toThrow();
  });

  it("não repete senhas", () => {
    const passwords = new Set(Array.from({ length: 500 }, () => generatePassword(DEFAULT_PASSWORD_OPTIONS)));
    expect(passwords.size).toBe(500);
  });
});

describe("secureRandomInt", () => {
  it("fica no intervalo e cobre todos os valores", () => {
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const value = secureRandomInt(7);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(7);
      seen.add(value);
    }
    expect(seen.size).toBe(7);
  });

  it("rejeita limites inválidos", () => {
    expect(() => secureRandomInt(0)).toThrow();
    expect(() => secureRandomInt(1.5)).toThrow();
  });
});

describe("estimateStrength", () => {
  it("ordena senhas fracas e fortes", () => {
    expect(estimateStrength("").score).toBe(0);
    expect(estimateStrength("123456").score).toBe(0);
    expect(estimateStrength("aaaaaaaaaaaa").score).toBeLessThanOrEqual(1);
    expect(estimateStrength(generatePassword(DEFAULT_PASSWORD_OPTIONS)).score).toBe(4);
  });
});

describe("addTag", () => {
  it("normaliza, ignora vazias e duplicadas", () => {
    expect(addTag([], "  Dev ")).toEqual(["dev"]);
    expect(addTag(["dev"], "DEV")).toEqual(["dev"]);
    expect(addTag(["dev"], "   ")).toEqual(["dev"]);
  });

  it("respeita o limite de tags", () => {
    const full = Array.from({ length: MAX_TAGS }, (_, i) => `t${i}`);
    expect(addTag(full, "nova")).toBe(full);
  });
});
