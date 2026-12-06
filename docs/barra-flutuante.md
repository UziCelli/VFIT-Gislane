# Barras e botões flutuantes

Guia para toda barra ou botão que fica preso embaixo (ou em cima) enquanto a tela rola: barra de "próxima ação", Salvar, Próximo, descanso, avisos.

## Regra

1. **Use `BarraAcao`** (`src/ui.tsx`) para a próxima ação do coach. Ela já resolve tudo abaixo. Passe só o layout dos botões em `className` (ex.: `flex gap-2`, `space-y-2`, `lg:max-w-2xl`).
2. **Nunca `sticky bottom-*`** para algo que flutua sobre a página. No iPhone (Safari e PWA, 120 Hz) o `sticky` de baixo é recalculado durante a rolagem e a barra treme para cima e para baixo. Foi o bug das Propostas e da Anamnese (06/12/2026). `sticky top-0` em cabeçalho continua ok.
3. **`fixed` dentro de `Fixo`** (portal no `<body>`). Fora dele, o `fixed` usa a `Camada` da `Tela` (que anima `transform`) como referência e pula no fim da animação.
4. **Nada de JS no scroll** para posicionar ou medir: sem `onScroll`, `scrollY`, `getBoundingClientRect` por quadro, nem altura animada. Medir com `ResizeObserver` é ok (dispara quando o conteúdo muda, não ao rolar).
5. **Espaçador no fim da página** com a altura da barra, para o último conteúdo não ficar escondido atrás dela. `BarraAcao` já põe.
6. **Área segura:** some `env(safe-area-inset-bottom)` no `bottom`/`padding`. Coach no celular: a barra fica acima das abas, em `bottom-[calc(66px+1rem+env(safe-area-inset-bottom))]`; no computador (`lg`), `bottom-2` e `left-64` (menu lateral).
7. **Alturas de tela:** use `dvh`/`svh`/`lvh`, nunca `vh` (no iPhone, `100vh` muda com a barra do Safari).
8. **Camadas:** barra flutuante `z-30`; abas `z-40`; folhas e modais `z-50`.
9. **Sem `backdrop-filter`** em peça fixa sobre conteúdo que rola (fundo chapado `bg-slate-950/95`).

## Exemplo

```tsx
<BarraAcao className="flex gap-2">
  <Botao className="flex-1">Voltar</Botao>
  <Botao tipo="primario" className="flex-[2]">Próximo</Botao>
</BarraAcao>
```

## Teste

No e2e da tela, guarde o `boundingBox().y` do botão, role com `page.mouse.wheel` e confira que o `y` não mudou e que o botão fica acima das abas (`anamnese-coach.spec.ts`, `confirmar-treino-mcp.spec.ts`).
