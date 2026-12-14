# Plano de polimento das animações do app

Discussão de produto: [#358](https://github.com/UziCelli/VFIT-Gislane/discussions/358). Referências de comportamento: #346 e #356. Planejamento apenas; retomar na semana de 14/12. Sem mudanças no app, Actions, notificações ou regras do treino.

## Fase 1: minimizar e voltar

**Situação (14/12/2026):** alternativas A e B implementadas no app (`src/features/coach/presencial/camada.ts` e `Presencial.tsx`), com o fallback de Reduzir Movimento. Com a bolha à vista, vale B: encolhe até o centro real da bolha, inclusive arrastada (o arrasto agora fica guardado em `src/features/treino/posicaoBolha.ts`), só com transform/opacidade e a mesma duração da A. Sem bolha medida (ou fora da tela), vale A. Medições em aparelho real e a escolha final entre A e B ficam pendentes; voltar para só A é tirar o alvo em `alvoBolha`.

Hoje o botão do Presencial troca de tela por navegação interna; o grupo fica montado, mas a troca visual é instantânea. O histórico da #346 mostra que a transição anterior foi retirada para não empurrar o treino nem deslocar a rolagem. Não resolver recolocando a sessão viva dentro de um contêiner de rota que a desmonte ou altere o fluxo. Separar o que está em primeiro plano do ciclo de vida da sessão.

Prototipar duas alternativas com a mesma tela e duração, em ambas as marcas:

- **A (preferida):** destino já visível por trás, treino desliza pouco para baixo, opacidade diminui só no final e bolha recebe o olhar. Voltar inverte a direção. Começar em 180–220 ms; testar desaceleração suave e sem rebote.
- **B:** recolher em direção à bolha. Comparar com a posição real, inclusive arrastada; desistir se gerar salto, tocar em layout a cada quadro ou atrasar o toque.
- **Fallback:** fade breve ou troca instantânea com a bolha bem visível quando o sistema pedir Reduzir Movimento. O retorno precisa ser igualmente fácil.

## Fase 2: padrões pequenos, sem nova biblioteca

- **CSS** para `transform` e `opacity`: deslocamento e fade simples, resposta ao toque e estados pequenos. Evitar animar a altura da tela inteira ou blur grande; medir em aparelho.
- **Motion for React**, já em `package.json` e no app, para transições em que duas camadas precisam se coordenar ou ser interrompidas. Usar tween onde tempo importa; mola bem amortecida só se a bolha ficar mais natural. Verificar acessibilidade do elemento saindo, foco e cliques.
- **View Transition API:** experimento opcional com detecção de suporte e fallback. Não pressupor o mesmo comportamento em PWA instalada e Safari/Chrome. Não trocar a arquitetura só por um efeito.
- Depois da aprovação do primeiro fluxo, inventariar navegação, folhas, modais e microinterações. Separar bugs reproduzidos (passos, marca, aparelho, esperado e observado) de propostas de estética. Padronizar só após aparecer repetição real.

## Aceite e sequência

1. Gravar antes e A/B com dados fictícios e o mesmo treino. Medir toque até primeiro feedback, tempo e frames travados no mesmo aparelho; o teste deve mostrar que o ajuste não piora a interação. Escolher pela clareza e fluidez, não pela quantidade de efeitos.
2. Testar iPhone/Safari instalado e Android/Chrome ou TWA real; conferir tela estreita, duas marcas, perfis coach/aluno, dois alunos no Presencial, descanso ativo, rolagem longa, teclado, VoiceOver/TalkBack, Reduzir Movimento e minimizar/retomar rápido. Garantir que séries, aluno ativo e cronômetro não reiniciam; que Encerrar ainda encerra; e que camadas antigas não capturam toques ou foco.
3. Se o protótipo passar, abrir PR funcional pequena para o primeiro fluxo. Claude implementa quando a equipe retomar; Codex revisa; CI e publicação seguem a fila normal. Nada de redesenho geral, notificação nativa ou campanha nessa PR.

Fontes: [Apple HIG: Motion](https://developer.apple.com/design/human-interface-guidelines/motion), [Motion: transições](https://motion.dev/docs/react-transitions), [Motion: movimento reduzido](https://motion.dev/docs/react-use-reduced-motion), [MDN: View Transition API](https://developer.mozilla.org/en-US/docs/Web/API/View_Transition_API).