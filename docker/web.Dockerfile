# syntax=docker/dockerfile:1
# Imagem do frontend (Next.js). Contexto de build: raiz do monorepo.
# Node roda o Next; o Bun é usado só para instalar dependências e rodar scripts.

FROM oven/bun:1.4.4-slim AS bun

FROM node:26-slim AS base
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# --- Dependências ---
FROM base AS deps
COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/docs/package.json apps/docs/
COPY packages/eslint-config/package.json packages/eslint-config/
COPY packages/typescript-config/package.json packages/typescript-config/
COPY packages/liveness/package.json packages/liveness/
COPY packages/ui/package.json packages/ui/
RUN bun install --frozen-lockfile --filter web

# --- Build ---
FROM deps AS builder
COPY packages packages
COPY apps/web apps/web
# Variáveis NEXT_PUBLIC_* são embutidas no bundle durante o build.
# É a URL que o NAVEGADOR usa para falar com a API (porta publicada no host).
ARG NEXT_PUBLIC_API_URL=http://localhost:3001
ENV NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL}
WORKDIR /app/apps/web
# `build` também copia os modelos do face-api para public/models.
RUN bun run build

# --- Runtime ---
FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder --chown=node:node /app /app
WORKDIR /app/apps/web
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s --retries=5 \
  CMD ["node", "-e", "fetch('http://localhost:3000/').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node_modules/.bin/next", "start", "--port", "3000", "--hostname", "0.0.0.0"]
