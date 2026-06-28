# syntax=docker/dockerfile:1

# ───────────────────────── builder ─────────────────────────
# Ставит все зависимости, собирает shared, сервер (prod, без тестов) и клиент (vite).
FROM node:20-alpine AS builder
WORKDIR /app

# Сначала манифесты — кешируемый слой установки зависимостей.
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci

# Исходники и сборка. Используем корневой build (tsc --build резолвит shared через
# project references — надёжно в чистом окружении), затем вырезаем тестовые файлы
# из серверного dist, чтобы они не попали в прод-образ.
COPY . .
RUN npm run build \
  && find apps/server/dist -name '*.test.*' -exec rm -f {} +

# ───────────────────────── runner ─────────────────────────
# Только прод-зависимости + собранные артефакты. Node раздаёт статику и Socket.io.
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

# Прод-зависимости (dev — vite/tsx/playwright — не ставим).
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --ignore-scripts

# Собранные артефакты из builder.
COPY --from=builder /app/packages/shared/dist packages/shared/dist
COPY --from=builder /app/apps/server/dist apps/server/dist
COPY --from=builder /app/apps/web/dist apps/web/dist

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/server/dist/index.js"]
