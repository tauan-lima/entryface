import { config } from "dotenv";
import { defineConfig, env } from "prisma/config";

// O Prisma CLI não recebe o .env automaticamente pelo `bunx`.
// Em testes (NODE_ENV=test) usa o banco separado definido em .env.test.
// Variáveis já definidas no ambiente têm precedência (dotenv não sobrescreve).
config({
  path: process.env.NODE_ENV === "test" ? ".env.test" : ".env",
  quiet: true,
});

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
