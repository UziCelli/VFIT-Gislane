import { defineConfig } from '@playwright/test'

// Ambiente de demonstração nos emuladores (docs/emuladores-demo.md). Não é o e2e do CI:
// sem webServer próprio; o app já está no ar com `npm run dev:emuladores` (porta 5173).
export default defineConfig({
  testDir: './e2e/demo',
  outputDir: 'test-results/demo-playwright', // o Playwright limpa esta pasta a cada rodada; os prints ficam em test-results/demo
  timeout: 120_000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.DEMO_URL ?? 'http://127.0.0.1:5173',
    locale: 'pt-BR',
    launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined },
  },
})
