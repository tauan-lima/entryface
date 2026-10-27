# syntax=docker/dockerfile:1
# Imagem da API (Hono + Bun + Prisma). Contexto de build: raiz do monorepo.

FROM oven/bun:1.4.4-slim AS base
WORKDIR /app
# openssl: exigido pelo schema engine do Prisma (migrations).
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# --- Dependências (camada cacheada enquanto os package.json não mudarem) ---
FROM base AS deps
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/docs/package.json apps/docs/
COPY packages/eslint-config/package.json packages/eslint-config/
COPY packages/typescript-config/package.json packages/typescript-config/
COPY packages/liveness/package.json packages/liveness/
COPY packages/ui/package.json packages/ui/
# Só o workspace da API. O Prisma CLI (devDependency) fica para o serviço de migrations.
RUN bun install --frozen-lockfile --filter api

# --- Runtime ---
FROM deps AS runner
COPY packages/typescript-config packages/typescript-config
COPY packages/liveness packages/liveness
COPY apps/api apps/api
WORKDIR /app/apps/api
# O prisma.config.ts exige DATABASE_URL, mas o generate não conecta no banco.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build bun run db:generate

ENV NODE_ENV=production \
    PORT=3001
USER bun
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=5 \
  CMD ["bun", "-e", "const r = await fetch('http://localhost:3001/health'); process.exit(r.ok ? 0 : 1)"]
CMD ["bun", "run", "src/index.ts"]
