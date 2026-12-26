import { defineConfig } from '@playwright/test'

// Só por tools/transicao-reposicao.sh: o spec serve os dois builds no mesmo endereço.
export default defineConfig({
  testDir: './e2e/transicao',
  timeout: 120_000,
  workers: 1,
  reporter: [['list']],
  use: { launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined } },
})
