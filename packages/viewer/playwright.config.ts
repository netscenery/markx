import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:31847',
    channel: process.env.PLAYWRIGHT_CHANNEL,
    headless: true,
    trace: 'retain-on-failure',
  },
  webServer: {
    command:
      'go run ./cmd/markx serve --no-build --no-open --port 31847 --root /private/tmp',
    cwd: '../..',
    url: 'http://127.0.0.1:31847/api/info',
    timeout: 60000,
  },
});
