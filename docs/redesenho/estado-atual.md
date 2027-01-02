# Estado atual — app do aluno (28/12/2026)

Conferido **no código** da base `release/2027-01-04` (`6ec99730`). Só o Início foi conferido também em tela (prévias em `2027/`).
`V` = VFITCOACH e `G` = Gislane: o mesmo código, só a marca muda. Os prints de `atual/` são de 13/11/2026 (histórico).

## Telas e estados

Arquivos sem caminho ficam em `src/features/aluno/`.

| Tela / estado | Onde está | Redesenho 2027 |
|---|---|---|
| Barra de abas: Início, Treino, Físio, Evolução, Conta | `AlunoApp.tsx` | **Manter** as 5 (4 abas é decisão em aberto) |
| Treino em andamento (saiu da tela ou recarregou) | `InicioAluno.tsx` (`Retomar`), `treinoEmCurso.ts` | **Mudou:** vira o único próximo passo do Início, se o início já tem hora do servidor e é de menos de 3 h. Hora pendente (offline) ou no futuro: fluxo normal (cartão do dia / aba Treino) |
| Treino minimizado (bolha com descanso) | `features/treino/BolhaTreino.tsx`, `lib/emAndamento.ts` | Manter |
| Treino do dia / próximo / descanso / semana concluída | `InicioAluno.tsx` (`Treinos`) | Manter o cartão |
| Meso não iniciado, encerrado, sem treino | `InicioAluno.tsx` (`Estado`), `Hoje.tsx` | **Mudou** no Início: título + explicação |
| Carregando / erro / sem internet | `Centro`, `ErroCarregar.tsx`, `TEXTO_SEM_INTERNET` | Manter |
| Aba Treino (semanas, travada, semana de volta, reps abaixo) | `Hoje.tsx` | Manter |
| Iniciar / Cancelar / Concluir treino | `Treino.tsx` (`RelogioTreino`, fim da lista) | Manter; lugar do "Cancelar" a rever |
| Offline: faixa "séries esperando internet" | `FaixaPendentes.tsx` | Manter |
| Série OK (confirmar; recolhe o exercício) | `Treino.tsx`, `lib/seriesConfirmadas.ts` | Manter. **Não** liga o descanso sozinha |
| Descanso (play, pausa, barra com Pular) | `Treino.tsx` (`BotaoDescanso`) | Manter (automático é decisão em aberto) |
| Isometria: contagem, Registrar, Pular, tempo sob tensão | `Treino.tsx` | Manter (já entrou) |
| Métodos, grupos (Biset…), drops e Novidades dentro do treino | `Treino.tsx`, `lib/metodos.ts` | Manter |
| Polimento (faixa, selo, aviso no Início) | `Polimento.tsx`, `lib/polimentoAluno.ts` | Manter |
| kg / lb e nível do pino | `Treino.tsx`, `lib/unidades` | Manter |
| Lados diferentes | `Treino.tsx`, `lib/lados.ts` | Manter |
| Peso do corpo | `Treino.tsx` (`LinhaPesoCorpo`) | Manter |
| Anotação, dor e orientação Físio no exercício | `Treino.tsx` | Manter à vista (saúde nunca atrás de um toque a mais) |
| Check-in (começo, lembrete aos 80%, resumo) | `features/fisio/CheckinFim.tsx` | Manter (PR #572 mexe nele) |
| Resumo do fim, recorde | `FimTreino.tsx`, `Treino.tsx` | Manter |
| Vídeos privados do aluno | `features/videos/`, ligado por `VITE_VIDEOS_PRIVADOS` | Manter |
| Vídeos: orientação por ciclo | `lib/midiasCiclo.ts` (`VITE_ORIENTACAO_POR_CICLO`) | **Chave desligada**; não mostrar nem prometer |
| Agenda: aulas, reposição, avaliação marcada | `MinhasAulas.tsx`, `features/agenda/` | Manter (cartões no Início) |
| PAR-Q grave: pausa por saúde | `features/anamnese/PausaSaude.tsx` | Manter: toma a tela (menos anamnese, Conta, Físio) |
| Anamnese pendente | `InicioAluno.tsx` | Manter no topo, acima do próximo passo |
| Físio (aba, cartão no Início, Conta) | `features/fisio/` | **Mudou:** cartão logo abaixo do próximo passo e da semana |
| Relatório / avaliação prontos | `InicioAluno.tsx` | **Mudou:** acima de cardio e opinião |
| Cardio e "Sua opinião" | `CardioHoje.tsx`, `features/feedback/` | **Mudou:** depois dos avisos do coach |
| Corrida (em breve) e Prévia 2027 | `CorridaEmBreve.tsx`, `PreviaAno.tsx` | **Mudou:** fim do Início |
| Pagamento, Evolução, Avaliações, Guia, plano, ranking | `InicioAluno.tsx` | Manter |
| Conta (peso, avisos, mensalidade, anamnese, tour, sair) | `ContaAluno.tsx` | Manter (não mexido neste recorte) |
| Tutorial / Novidades / onboarding do beta | `Tutorial.tsx`, `Novidades.tsx`, `features/report/` | Outro recorte |
| Demo: anamnese, montar, pausa, faixa, vencida | `features/demo/` | Manter |
| Pagamento vencido (tolerância 7 dias) / acesso pausado | `AvisoAtraso.tsx`, `App.tsx` (`SemAcesso`) | Manter |

## Recorte atrás da chave `VITE_INICIO_2027`

A tabela acima é o que o aluno vê hoje (chave desligada, o padrão). O Publicar liga a chave nas duas marcas a partir de 04/01 (ainda não publicado). Com `VITE_INICIO_2027=1` no build:

- **Início:** saudação com a logo → anamnese → próximo passo → Sua semana → Físio (se houver) → "Para você" (mensalidade, relatório, avaliação, cardio, opinião; um por vez) → cartões da agenda.
- **Barra:** Início, Treino, Evolução, Você. As rotas não mudam.
- **Você:** Meu corpo · Plano · App · Privacidade e sair. Recebe ranking, corrida e prévia 2027; "Sair" sai do topo do Início.
- **Treino:** atalho do Físio para quem tem orientação.
- Ligar nas duas marcas: autorizado pelo Celli em 02/01.

## O que da proposta de novembro ficou superado

- "A isometria ainda não entrou": **entrou**. A ordem "treino só depois da isometria" já está cumprida.
- "Senti dor" e check-in mudaram depois do retrato (check-in no começo do treino e lembrete aos 80%).
- A tela do treino ganhou série OK com recolhimento do exercício: parte do "saber onde estou" já existe.
- Entraram depois: kg/lb, nível do pino, polimento, vídeos privados, agenda no Início, demo, prévia 2027, faixa de séries pendentes.
- As contagens (≈70 toques, 3,7 telas) e os prints de `atual/` são de novembro; não foram remedidos.
- "Início: Sair vai para Você" e "quatro quadros saem": **não** feito; depende das abas e da fila única (em aberto).

## O que NÃO é problema (manter)

Gravação campo a campo e offline; número cinza da semana passada; cores dos métodos e grupos ligados; confirmação antes de concluir; festa de recorde; marca por `marcas/<id>/`.
