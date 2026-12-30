# Estilo de design

Guia operacional para **toda mudança que aparece na tela**, nas duas marcas (VFIT e Gislane). É a fonte canônica do visual. O porquê, as fontes e o checklist completo estão nos [princípios de UX](docs/UX_DESIGN_PRINCIPLES.md). Arquitetura e código: [CODE_STYLE.md](CODE_STYLE.md).

Base no código: `marcas/*/tema.css` (cores), `src/index.css` (plataforma, toque, foco, movimento), `src/ui.tsx` e `src/vidro.tsx` (peças). Onde este guia e o código divergirem, confirme no código e corrija um dos dois na mesma entrega.

## Hierarquia

- **Uma coisa principal por tela ou card.** Ordem de leitura: o quê (título curto) → por quê (1 linha) → o que fazer.
- **Um CTA principal por contexto** (`Botao tipo="primario"`; `tamanho="lg"` quando for a ação da tela). As demais são secundárias ou fantasma.
- **Proximidade:** o que se usa junto fica junto (carga, repetições, RIR e série). Blocos se separam por espaço, não por mais linhas.
- **Saturação é relevância:** cor forte só no que muda a ação. O resto fica neutro.
- **Aviso no nível certo:** o da semana ou do dia aparece uma vez no topo, não em cada card.

## Texto

- Português do Brasil, curto. Título de 2–4 palavras; frase de até ~12; listas com " · ". Linguagem do aluno, sem jargão. Sem emoji.
- Escala: título `text-base`/`text-lg` em negrito; texto `text-sm`; apoio `text-xs text-slate-400`. Título de página: o de `Pagina`.

## Cor e tema

- Use os tokens `marca-*`, `slate-*` e as cores de estado já usadas. **Sem hex solto** em componente.
- Dois temas preservados (`marcas/vfit`, `marcas/gislane`). Não troque tokens ou paleta de forma global numa PR de tela.
- Cor tem um significado no app inteiro e **sempre vem com texto ou ícone**.
- Contraste: texto normal ≥ 4,5:1; texto grande, ícones e bordas essenciais ≥ 3:1. Confira no tema das duas marcas, inclusive hover, foco e desabilitado.

## Forma e superfície

- **Raio por papel e plataforma:** siga a peça existente (`Cartao`: `rounded-2xl`, `ios:rounded-3xl`, `desktop:rounded-xl`; botão `rounded-xl`, o grande `rounded-2xl`; campo `rounded-lg`).
- A plataforma muda o visual (`index.css`): vidro no iPhone, tonal no Android, plano no PC. Não force o vidro nas outras.
- **Menos vidro.** No treino, superfície opaca (`treino.css`): leitura com pressa vem antes do efeito. Sem `backdrop-filter` em tela que desliza.
- Reutilize `Botao`, `Campo`, `Cartao`, `Folha`, `Modal`, `BarraAbas` e os ícones de `src/icones.tsx` antes de criar.

## Toque, teclado e áreas seguras

- Alvo **≥ 44 px** (`min-h-11`); 48 quando houver espaço ou o uso for com pressa. Vizinhos com folga.
- Uma mão: o que se repete fica ao alcance do polegar.
- Respeite as áreas seguras (`pt-topo`, `pb-barra`, `env(safe-area-inset-*)`). Nada clicável colado no topo.
- Teclado certo no celular (`inputMode`). Campo em foco não pode ficar escondido atrás de barra ou teclado.
- No PC: tudo por teclado, ordem lógica, foco visível. Nada depende só de hover ou de gesto.
- Diálogo: o foco entra nele e volta a quem o abriu. Cronômetro não é anunciado a cada segundo.
- Voltar só onde se entra vindo de outra tela; aba do menu não tem. Funções irmãs usam `trocarRota`.

## Movimento

- Curto e com função (retorno do toque, entrada). Use `index.css` e `src/movimento.ts`; não invente transição por tela.
- `prefers-reduced-motion` desliga o que se move. Animação não pode perder carga, posição ou cronômetro.

## Estados

Toda tela com dados diz o que está acontecendo:

| Estado | Regra |
|---|---|
| Carregando | Indicar; não mostrar zero nem lista vazia enquanto carrega |
| Vazio | Dizer que não há dado e o próximo passo |
| Erro | O que falhou e como tentar de novo, sem perder o que foi digitado |
| Offline | Continuar usável; dizer o que depende de rede |
| Pendente | "No aparelho" ou "aguardando envio" |
| Só leitura | Deixar claro por que não edita; não parecer quebrado |

- **"Salvo" ou "sincronizado" só com evidência.** Cache local não é confirmação do servidor.
- Edição é **preservada** (falha, navegação, atualização) e **reversível**: desfazer, ou confirmação proporcional ao risco.

## Dados

- **Ausência não é zero.** Sem dado = dizer "sem registro", em cor neutra; não ligar lacunas no gráfico.
- Métrica com unidade, período e referência. Estimativa identificada como estimativa.
- O motor **não preenche** carga ou registro como se fosse feito. Sugestão aparece como sugestão, editável.
- Sem inferência clínica: dor e esforço são relatos, não diagnóstico.

## Presencial

O coach opera o treino de vários alunos: nome do aluno sempre visível, troca de aluno sem misturar rascunho, escopo de cada ação evidente, mesmas regras de toque e estados.

## Critérios da PR visual

Marque o que verificou; **N/A com justificativa**.

- [ ] Duas marcas (VFIT e Gislane).
- [ ] 320, 360, 390, 820 px e desktop, sem rolagem lateral.
- [ ] Estados afetados (carregando, vazio, erro, offline, pendente, só leitura).
- [ ] Teclado, zoom 200%, foco visível e não encoberto, leitor de tela.
- [ ] Offline e dados: nada se perde; "salvo" só com evidência.
- [ ] Chave ligada e desligada, quando houver; aluno e presencial.
- [ ] Capturas com **dados sintéticos**, comparáveis antes e depois.
- [ ] Gravidade dos achados: **P0** (perda de dado, identidade trocada, segurança, tarefa essencial inacessível) bloqueia; **P1** (contraste, foco, cronômetro, retorno) corrige no fluxo; **P2** é refino.

Teste automático de acessibilidade ajuda, mas não certifica conformidade.

## Achados P1 abertos (para a próxima PR visual)

Calculado pelos tokens, não medido na tela.

1. **Texto branco no hover do botão primário** (`src/ui.tsx`, `hover:bg-marca-400`): 3,23:1 (VFIT) e 3,75:1 (Gislane), abaixo de 4,5:1. Em repouso (`marca-500`): 5,04 e 4,72. `marca-600` daria 6,92 e 6,54. Com mouse, `index.css` ainda aplica `brightness(1.12)` aos botões, o que clareia o fundo (estimativa no `marca-400`: 2,60 e 3,16).
2. **Anel de foco dos campos em azul fixo** (`rgba(63,114,166,0.3)`, o `marca-500` da VFIT) em `Campo` e `CampoNumero` (`src/ui.tsx`) e num campo de `src/features/aluno/Treino.tsx`: aparece azul também na Gislane. A borda em foco já usa o token.

Ao corrigir, confirme o resultado renderizado nas duas marcas e apague o item daqui.

## Segurança em capturas e textos

Este repositório é **público**. Nada de dado real, cliente, credencial ou detalhe de infraestrutura em captura, exemplo ou documento; use dados sintéticos e placeholders. Ver [SECURITY.md](SECURITY.md).
