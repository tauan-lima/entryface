import { z } from "zod";

/**
 * Variáveis de ambiente da API, validadas na inicialização.
 * Falha cedo (e de forma explícita) se algo obrigatório estiver faltando.
 */
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().positive().default(3001),
  WEB_ORIGIN: z.url().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL é obrigatória"),

  JWT_SECRET: z.string().min(32, "JWT_SECRET precisa ter ao menos 32 caracteres"),
  JWT_EXPIRES_IN_SECONDS: z.coerce.number().int().positive().default(3600),

  // Senha da área administrativa (cadastro de alunos).
  ADMIN_PASSWORD: z.string().min(8, "ADMIN_PASSWORD precisa ter ao menos 8 caracteres"),

  FACE_ENCRYPTION_KEY: z
    .string()
    .refine(
      (value) => Buffer.from(value, "base64").length === 32,
      "FACE_ENCRYPTION_KEY precisa ter 32 bytes em base64 (openssl rand -base64 32)",
    ),

  // Endereço da catraca na rede local. A API chama http://<TURNSTILE_IP>/open.
  TURNSTILE_IP: z
    .string()
    .trim()
    .refine((value) => {
      try {
        return new URL(`http://${value}`).host === value.toLowerCase();
      } catch {
        return false;
      }
    }, "TURNSTILE_IP precisa ser um IP ou host (ex.: 10.162.191.162 ou 10.162.191.162:8080)"),
  TURNSTILE_TIMEOUT_MS: z.coerce.number().int().min(100).max(30_000).default(3000),

  // Fuso da academia: define qual é "hoje" ao conferir o vencimento do plano.
  GYM_TIMEZONE: z
    .string()
    .default("America/Sao_Paulo")
    .refine((value) => {
      try {
        new Intl.DateTimeFormat("en-CA", { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }, "GYM_TIMEZONE precisa ser um fuso IANA (ex.: America/Sao_Paulo)"),

  FACE_MATCH_THRESHOLD: z.coerce.number().positive().max(1).default(0.5),
  // Bloqueio do login administrativo após senhas erradas seguidas.
  MAX_LOGIN_ATTEMPTS: z.coerce.number().int().positive().default(5),
  LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),

  // Prova de vida na catraca: quantas direções a pessoa precisa olhar.
  LIVENESS_STEPS: z.coerce.number().int().min(1).max(4).default(2),
  // Tempo para concluir o desafio depois de recebê-lo.
  LIVENESS_CHALLENGE_TTL_SECONDS: z.coerce.number().int().min(10).max(600).default(60),
  // Com a cabeça virada o descriptor muda um pouco, então o limite nos passos é mais folgado.
  LIVENESS_FACE_THRESHOLD: z.coerce.number().positive().max(1).default(0.6),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Variáveis de ambiente inválidas:\n${issues}`);
  }
  return parsed.data;
}

export const env = loadEnv();
