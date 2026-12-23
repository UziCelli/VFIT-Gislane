import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

// Testes das regras do Firestore: precisam do emulador (npm run test:rules).
export default defineConfig({
  // tests/academias-acoes importa src/lib/acoes, que lê a marca.
  define: { __VERSAO__: '"teste"' },
  resolve: { alias: { '@marca': resolve('marcas/vfit') } },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    fileParallelism: false, // todos os arquivos usam o mesmo emulador
  },
});
