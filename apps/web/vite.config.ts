/// <reference types="node" />
import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Резолвим @video-chat-room/shared прямым путём к собранному dist — не зависим от
// workspace-симлинка в node_modules (важно для сборки в чистом контейнере).
// dist всегда собран раньше клиента (tsc --build строит shared первым).
const sharedEntry = fileURLToPath(new URL('../../packages/shared/dist/index.js', import.meta.url));

// Цель прокси для сигналинга/health в dev. По умолчанию — локальный сервер на :3000
// (обычный `npm run dev`). В Docker-сети сервер доступен по DNS-имени сервиса —
// переопределяется переменной DEV_SERVER_PROXY (см. deploy/docker-compose.dev.yml).
const devServerProxy = process.env.DEV_SERVER_PROXY ?? 'http://localhost:3000';

// В dev клиент Vite (5173) и сервер (3000) — разные порты; проксируем
// сигналинг/health на сервер, чтобы фронт ходил на относительные пути.
export default defineConfig({
  plugins: [react()],
  // Современный Sass-компилятор вместо устаревшего legacy JS API (убирает deprecation-warning).
  css: {
    preprocessorOptions: {
      scss: { api: 'modern-compiler' },
    },
  },
  resolve: {
    alias: { '@video-chat-room/shared': sharedEntry },
  },
  server: {
    port: 5173,
    proxy: {
      '/socket.io': { target: devServerProxy, ws: true },
      '/health': devServerProxy,
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
