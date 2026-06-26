import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// В dev клиент Vite (5173) и сервер (3000) — разные порты; проксируем
// сигналинг/health на сервер, чтобы фронт ходил на относительные пути.
export default defineConfig({
  plugins: [react()],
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
