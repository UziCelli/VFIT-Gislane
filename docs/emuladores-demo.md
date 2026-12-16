# Modo de teste com emuladores (dados de mentira)

Para testar telas sem login real, sem 2º fator e sem App Check. Tudo roda no computador local (ou na nuvem do agente), com o Firebase Emulator Suite: **nenhum dado de aluno real entra ou sai**. Ao fechar, os dados somem.

## Subir

Precisa de Node e Java (o emulador do Firestore é Java).

```bash
npm ci
npm run dev:emuladores           # VFIT
npm run dev:emuladores:gislane   # marca Gislane
```

Abra http://127.0.0.1:5173 e entre com:

| Conta | E-mail | Senha |
|---|---|---|
| Coach | coach.demo@teste.com | senha123 |
| Aluna (Ana) | ana.demo@teste.com | senha123 |
| Aluno (Bruno) | bruno.demo@teste.com | senha123 |
| Aluna (Carla) | carla.demo@teste.com | senha123 |

Para parar: Ctrl+C.

## O que já vem pronto

- **Ana:** meso de 6 semanas na 3ª semana, 2 semanas feitas, check-ins bons.
- **Bruno:** última sessão abaixo da meta (gera alerta) e check-ins ruins.
- **Carla:** meso acaba em menos de 14 dias, sem o próximo.
- **Diego:** aguardando aprovação. **Eva:** arquivada.
- **Opiniões:** uma com nome (depoimento) e uma anônima.

Os dados ficam em `e2e/demo/popular.spec.ts` (usa os ajudantes de `e2e/seed.ts`).

## Passeio pelas abas do coach

Com o app no ar, em outro terminal:

```bash
npm run demo:abas
```

Abre o app no tamanho de celular, passa por Início, Alunos, Alertas, Opiniões, Guias e Conta, troca rápido entre abas, recarrega e simula o celular bloquear e voltar. Prints e tempos em `test-results/demo/`. Precisa do navegador do Playwright (`npx playwright install chromium`).

### Pelo GitHub, sem instalar nada (botão)

O workflow **Testar telas** (`.github/workflows/testar-telas.yml`) faz o mesmo passeio no GitHub, com o build de produção apontado para os emuladores, e devolve uma tabela de tempos no resumo da rodada e os prints no artifact `telas` (3 dias). Leva ~5 a 8 min por versão e só roda quando alguém pede:

- **Num PR:** pôr a etiqueta `testar-telas`. Funciona mesmo em rascunho, e a etiqueta sai sozinha no fim. Para comparar com outros PRs, uma linha no texto do PR: `Comparar telas com: #417 #418` (até 4).
- **Depois de juntar na main:** Actions → Testar telas → Run workflow, com o campo `prs` opcional.

De cada PR comparado só sai o app; os testes e os dados de mentira saem sempre da versão que roda o workflow.

## Por que é seguro

- O app só usa os emuladores com `VITE_USE_EMULATOR=1` ou sem chave do Firebase (`src/lib/firebase.ts`). Nesse modo o App Check fica desligado e a conta de coach de mentira tem o claim `mfaDispensado`, que só existe no emulador.
- `npm run build` e `npm run build:gislane` param com erro (`tools/verificar-build.mjs`) se o build sair em modo emulador, sem a chave do Firebase ou sem a chave do App Check.
- `e2e/demo/` fica fora do e2e do CI (`testIgnore` em `playwright.config.ts`).
