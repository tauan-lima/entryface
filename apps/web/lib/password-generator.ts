/**
 * Gerador de senhas com aleatoriedade criptográfica (crypto.getRandomValues).
 * Nada de Math.random: ele é previsível e não serve para senhas.
 */

export const CHARSETS = {
  lowercase: "abcdefghijklmnopqrstuvwxyz",
  uppercase: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.<>?/~",
} as const;

/** Caracteres fáceis de confundir (0/O, 1/l/I). */
const AMBIGUOUS = /[0O1lI|]/g;

export type CharsetName = keyof typeof CHARSETS;

export type PasswordOptions = {
  length: number;
  lowercase: boolean;
  uppercase: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous?: boolean;
};

export const MIN_LENGTH = 8;
export const MAX_LENGTH = 64;

export const DEFAULT_PASSWORD_OPTIONS: PasswordOptions = {
  length: 20,
  lowercase: true,
  uppercase: true,
  digits: true,
  symbols: true,
  excludeAmbiguous: false,
};

/** Inteiro uniforme em [0, max) sem viés de módulo (rejection sampling). */
export function secureRandomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0 || max > 2 ** 32) {
    throw new RangeError("max precisa ser um inteiro entre 1 e 2^32");
  }
  const limit = Math.floor(2 ** 32 / max) * max;
  const buffer = new Uint32Array(1);
  let value: number;
  do {
    crypto.getRandomValues(buffer);
    value = buffer[0]!;
  } while (value >= limit);
  return value % max;
}

function pick(chars: string) {
  return chars[secureRandomInt(chars.length)]!;
}

function shuffle(chars: string[]) {
  for (let i = chars.length - 1; i > 0; i--) {
    const j = secureRandomInt(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars;
}

export function activeCharsets(options: PasswordOptions): string[] {
  return (Object.keys(CHARSETS) as CharsetName[])
    .filter((name) => options[name])
    .map((name) =>
      options.excludeAmbiguous ? CHARSETS[name].replace(AMBIGUOUS, "") : CHARSETS[name],
    );
}

/** Gera a senha garantindo ao menos um caractere de cada conjunto escolhido. */
export function generatePassword(options: PasswordOptions): string {
  const sets = activeCharsets(options);
  if (sets.length === 0) throw new Error("Escolha ao menos um tipo de caractere");

  const length = Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, Math.round(options.length)));
  const all = sets.join("");

  const chars = sets.map(pick);
  while (chars.length < length) chars.push(pick(all));
  return shuffle(chars).join("");
}

export type Strength = { score: 0 | 1 | 2 | 3 | 4; label: string; bits: number };

const LABELS = ["Muito fraca", "Fraca", "Razoável", "Forte", "Muito forte"] as const;

/**
 * Estimativa simples por entropia (tamanho x variedade de caracteres),
 * com penalidade para repetições. Serve de indicação visual, não de auditoria.
 */
export function estimateStrength(password: string): Strength {
  if (!password) return { score: 0, label: LABELS[0], bits: 0 };

  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/\d/.test(password)) pool += 10;
  if (/[^a-zA-Z\d]/.test(password)) pool += 32;

  const uniqueRatio = new Set(password).size / password.length;
  const bits = Math.round(password.length * Math.log2(pool) * Math.min(1, uniqueRatio + 0.3));

  const score = bits < 28 ? 0 : bits < 45 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  return { score, label: LABELS[score], bits };
}
