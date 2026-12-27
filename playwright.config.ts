import { defineConfig, devices } from '@playwright/test'

const port = 8123

/** Drives the built app the way a visitor does: `npm run build && npm run e2e`. */
export default defineConfig({
  testDir: 'tests/browser',
  fullyParallel: true,
  workers: process.env.CI ? undefined : 4,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  webServer: {
    command: 'node server/index.ts',
    url: `http://localhost:${port}/healthz`,
    env: { PORT: String(port), CLOUDFLARE_API_TOKEN: '', MODEL_URL: '' },
  },
  projects: [
    { name: 'computer', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'phone', use: devices['Pixel 7'] },
  ],
})
