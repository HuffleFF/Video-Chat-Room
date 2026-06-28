import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Резолвим @video-chat-room/shared прямым путём к собранному dist — не зависим от
// workspace-симлинка в node_modules (важно для сборки в чистом контейнере).
// dist всегда собран раньше клиента (tsc --build строит shared первым).
const sharedEntry = fileURLToPath(new URL('../../packages/shared/dist/index.js', import.meta.url));

// В dev клиент Vite (5173) и сервер (3000) — разные порты; проксируем
// сигналинг/health на сервер, чтобы фронт ходил на относительные пути.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@video-chat-room/shared': sharedEntry },
  },
  server: {
    port: 5173,
    proxy: {
      '/socket.io': { target: 'http://localhost:3000', ws: true },
      '/health': 'http://localhost:3000',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
