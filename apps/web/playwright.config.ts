import { defineConfig, devices } from '@playwright/test';

/**
 * E2E-конфиг (TDD §11). Прогон требует установленных браузеров Playwright
 * и собранных клиента+сервера:
 *   npm run build            # из корня репозитория
 *   npx playwright install chromium
 *   npm run e2e --workspace @video-chat-room/web
 *
 * webServer поднимает прод-сервер, который раздаёт собранный клиент (apps/web/dist)
 * и Socket.io. Фейковые устройства — через флаги Chromium (без реальной камеры).
 */
const PORT = 3100;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  use: {
    baseURL: `http://localhost:${PORT}`,
    launchOptions: {
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node ../server/dist/index.js',
    url: `http://localhost:${PORT}/health`,
    reuseExistingServer: !process.env.CI,
    env: { PORT: String(PORT), NODE_ENV: 'production' },
    timeout: 60_000,
  },
});
