import { defineConfig } from '@playwright/test'
const editions = ['arco', 'antd'].map((name, i) => ({ name, url: 'http://localhost:' + (5173 + i) }))
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90000,
  workers: 1,
  use: {
    channel: process.env.OPSLI_BROWSER,
    viewport: { width: 1440, height: 900 },
    actionTimeout: 8000,
    trace: 'off',
  },
  projects: editions.map(({ name, url }) => ({ name, use: { baseURL: url } })),
  webServer: editions.map(({ name, url }) => ({
    command: 'pnpm dev:' + name,
    url,
    reuseExistingServer: false,
  })),
})
