# Visual por plataforma

O app tem três visuais, escolhidos pelo aparelho (`src/plataforma.ts` põe `<html data-plataforma>`):

| Plataforma | Visual | Como aparece |
|---|---|---|
| `ios` (iPhone, iPad) | Vidro (Liquid Glass) | padrão: classes `.vidro*`, `.lente`, `<Brilho />` |
| `android` | Material 3 | superfícies tonais da marca, sem borda de vidro, barra de abas de ponta a ponta com pílula 64×32 |
| `desktop` (o resto) | Plano | cor chapada, borda fina, sem brilho, sombra nem gradiente |

- **Telas novas:** use `Quadro`, `.vidro-*` e `BarraAbas`. Elas já trocam sozinhas; não escreva cor de vidro à mão.
- **Ajuste só de uma plataforma:** variantes do Tailwind `android:` e `desktop:` (iOS é o padrão, sem prefixo).
- **Ver cada uma no navegador:** `/?plataforma=ios|android|desktop`. Prints: `PRINTS=<pasta> e2e/plataforma-visual.spec.ts`.
- Atenção: regra fora de `@layer` vence o Tailwind (ver `.bolha-aba`); dentro de `@layer components` o Tailwind vence.
