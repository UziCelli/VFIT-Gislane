# Plano — Painel de Evolução (03/10/2026)

Pedido do Victor: painel de evolução do aluno, "marqueteiro", para **manter o aluno motivado**. Vale para o aluno e para o coach.
Escolhas do Victor: conquistas/medalhas, cartão para o Instagram, festa no recorde, toneladas divertidas, e para o coach painel + ranking.
Avaliação física e relatórios escritos ficam para depois (Fase 3).

## Regras gerais
- **Sem mudança em `firestore.rules` e sem dado novo no Firestore.** Tudo é calculado no aparelho a partir de `mesos` e `registros`, que já existem.
  - Aluno: `registros where alunoId == uid` (todos os mesos dele).
  - Coach: lê tudo.
- Toda leitura de cargas passa por `docsParaRegistros(docs, meso)` (peso do corpo). Veja "Pontos sensíveis" em `docs/mapa.md`.
- Exercícios casam entre mesos pelo **nome** (`slot.nome`, já com trocas), igual a `evolucaoExercicio`.
- Textos em pt-BR, tom positivo (nunca "você piorou"). Respeitar `useReducedMotion`.
- Sem biblioteca nova: gráficos com divs/CSS, cartão com Canvas 2D.

## Definições (fonte da verdade do cálculo)
- **Treino feito:** registro com `realizado == true` OU com pelo menos uma carga/rep > 0.
  - Dia (São Paulo, `diaSP`) = `realizadoEm ?? inicioEm ?? atualizadoEm`. Sem nenhuma data, conta no total mas fica fora do calendário.
- **Semana de calendário:** segunda a domingo (São Paulo).
- **Semanas seguidas:** semanas consecutivas com ≥ 1 treino feito, contando para trás a partir da semana atual. A semana atual ainda vazia não quebra a sequência: começa da anterior. Também vale a **melhor sequência** de todos os tempos.
- **Ocorrência de um exercício:** cada vez que ele aparece num treino feito, com `cargaMax` e `volume` de `metricasExercicio` (reps efetivas). Ordem cronológica: `meso.inicio`, semana, treino, posição.
- **Aparelho (#395):** a ocorrência guarda a máquina comprovada daquele treino (`aparelhoDoTreino` em `lib/maquinas.ts`: cópia da prescrição gravada no registro ou ajuste presencial). Treino antigo sem cópia cujo plano tem máquina fica como "Aparelho não confirmado" e não se compara com nenhum aparelho comprovado; sem cópia e sem máquina no plano segue como "sem aparelho". Cargas de aparelhos diferentes, ou com e sem máquina definida, não entram na mesma tendência (maiores evoluções, mais constante, tabela por exercício, 1RM e sinais). Recordes e conquistas seguem pelo nome.
- **Maiores evoluções:** por exercício e aparelho com ≥ 2 ocorrências com carga > 0. De = 1ª carga máx > 0; até = maior carga máx. Mostra kg e %. Um exercício entra uma vez (o melhor aparelho). Top 5 por %, empate por kg.
- **Recorde:** ocorrência cuja carga máx é maior que todas as anteriores do mesmo exercício. A 1ª ocorrência não conta. Total e últimos 30 dias.
- **Mais constante:** exercício com a maior sequência de ocorrências seguidas sem baixar a carga máx (≥ 3).
- **Volume total (kg):** Σ carga × reps efetivas de todos os treinos feitos.
- **Toneladas divertidas:** maior objeto da tabela com qtd ≥ 5. Se nenhum chegar a 5, o maior com qtd ≥ 1.
  - Tabela: piano 0,4 t; carro popular 1 t; hipopótamo 1,5 t; elefante 6 t; ônibus 12 t; caminhão 20 t; avião 737 41 t; baleia-azul 150 t.
  - Exemplo: "48 t ≈ 8 elefantes".
- **Semana completa:** semana de um meso com todos os treinos 1..frequência feitos.
- **Conquistas** (lista fixa no código, ganhas para sempre):
  - treinos feitos: 1, 10, 25, 50, 100, 200;
  - melhor sequência de semanas: 2, 4, 8, 12, 26, 52;
  - recordes: 1, 10, 25, 50;
  - toneladas: 1, 10, 50, 100, 500;
  - semanas completas: 1, 4, 12.
  - Para cada categoria: as ganhas e a próxima, com progresso (0..1) e "faltam N".
- **Filtro:** "Tudo" (padrão) ou "Este meso". Vale para frequência, tabela por exercício, histórico por semana, maiores evoluções, mais constante e totais; cada bloco diz o período. Conquistas sempre usam tudo.
- **Sinais do coach (#395, `src/lib/sinaisEvolucao.ts`)**, no topo da Evolução, com período fixo e escrito em cada linha (não seguem o filtro). Só descrevem; nunca sugerem subir ou baixar carga:
  - **Adesão:** treinos concluídos × frequência do meso que cobre cada uma das 4 últimas semanas completas (a atual fica fora). ≥ 80% = em dia; sem meso nessas semanas = sem dados.
  - **Desempenho comparável:** para cada exercício feito nas últimas 4 semanas, o último treino com carga decide o aparelho; carga máx dele × a do treino anterior nesse mesmo aparelho: subiu, manteve ou caiu. Primeira vez ou troca de aparelho não compara (conta à parte).
  - **Último check-in:** recuperação (sono + estresse + cansaço) do mais recente. Mais de 14 dias = sem dados.

## Peças
1. **`src/lib/evolucao.ts` + `evolucao.test.ts`** (TDD, puro). Funções:
   - `treinosFeitos`;
   - `historicoExercicios`;
   - `painelEvolucao(mesos, registros, agora, mesoId?)`;
   - `comparacaoToneladas(kg)`;
   - `recordeAnterior(historico, nome, excluir?)`;
   - `rankingAlunos(...)`.
2. **`src/features/evolucao/PainelEvolucao.tsx`**: tela única para o aluno (`#/evolucao`) e para o coach (`#/aluno/:uid/evolucao`).
   - Ordem do aluno: números grandes (treinos, semanas seguidas, toneladas) → calendário de dias treinados (12 semanas) e treinos por semana → maiores evoluções → mais constante e recordes → conquistas → tabela por exercício (o que existe hoje em `EvolucaoAluno.tsx`).
   - Ordem do coach (#395, o que decide o próximo treino primeiro): sinais → frequência → por exercício (mais recente primeiro, por aparelho, 1RM) → histórico por semana → maiores evoluções → mais constante → totais → conquistas.
   - `EvolucaoAluno.tsx` passa a usar o painel.
   - Atalho para o editor (#395, só coach): botão abaixo do título que abre o meso atual do aluno (`mesoAtual`), com a linha de apoio dizendo qual. Com "Tudo", avisa que abre o meso atual e não o período todo; meso que ainda não começou ou já terminou tem rótulo próprio; sem meso, leva para a lista de mesos do aluno. Regra em `src/lib/atalhoEditor.ts`.
   - Aba "Evolução" na ficha do editor (`FichaRapida` → `EvolucaoFicha.tsx`): só os sinais do topo, sem links nem botões que mudem de tela, para consultar sem perder o que está sendo editado.
3. **`src/features/evolucao/cartaoStory.ts`** + botão "Compartilhar":
   - imagem 1080×1920 em Canvas 2D com o logo (Path2D a partir dos `d` de `src/Logo.tsx`), primeiro nome e 3 a 4 números;
   - `navigator.share({ files })`; sem suporte, baixa o PNG;
   - CSP: `img-src 'self' data:` (prévia por data URL, não blob).
4. **Festa no recorde** (`Treino.tsx`):
   - ao gravar uma carga que passa `recordeAnterior` do exercício, aparece o aviso "Novo recorde! 🎉" (1× por exercício por treino) e o celular vibra;
   - **não mexer na gravação** (só leitura e aviso).
5. **Coach:**
   - botão "Evolução" em `MesosDoAluno`;
   - página `#/ranking` (`RankingAlunos.tsx`), com dados do meso atual de cada aluno: evolução %, frequência das últimas 4 semanas (feitos/previstos), semanas seguidas, recordes em 30 dias. Quadros: XP (padrão), Volume de carga, Frequência, Sequência, Recordes, Evolução e Em risco; período "Esta semana" / "4 semanas" (semana de segunda a domingo, Brasília) nos quadros de XP, volume, frequência e recordes. Regra do XP em "XP e nível" abaixo;
   - no Início, cartão "Frequência caindo", calculado em `resumoCoach` com os registros de 14 dias já carregados: fez menos da metade do previsto e ainda não está em "Sumidos". O cartão tem link para o ranking;
   - o Início não faz leitura extra.
6. **Testes e docs:**
   - e2e do painel (aluno e coach), do ranking e da festa no recorde;
   - `varredura.spec.ts` com as novas telas;
   - `docs/mapa.md` (arquivos e um ponto sensível), `docs/estado-sessao.md` e `docs/apresentacao.md`.

## XP e nível (ranking do coach)
Calculado no aparelho do coach (`src/lib/xp.ts`, pesos em `PESOS_XP`); o aluno só vê o ranking se optar (próxima seção). Janela = semana atual ou 4 últimas semanas.
- XP = 10 × treinos concluídos + floor(volume de carga em kg medidos ÷ 500; estimativa de nível não conta, #528) + 25 × recordes + 20 × semanas seguidas (sequência atual) + 5 × check-ins respondidos + 3 × cardios registrados.
- Volume, recordes e treinos usam as fórmulas do motor (`metricasExercicio`, `recordesDe`) e só contam o que caiu na janela.
- Nível = floor(√(XP ÷ 50)) + 1; o nível n começa em 50 × (n − 1)² XP. A barra mostra o XP no nível sobre o que falta para o próximo.
- Check-in é dado de saúde: só se conta o número de respostas; nenhuma nota é lida ou mostrada. Cardios e check-ins são lidos só das 4 últimas semanas, por data.
- Limite: os registros vêm só do meso atual de cada aluno, então treinos de um meso anterior dentro da janela não entram.

## Ranking dos alunos (opt-in)
O aluno vê um ranking só com quem aceitou aparecer (`#/ranking`, cartão no Início; `RankingAluno.tsx`). Padrão: desligado.
- **Opt-in:** `usuarios/{uid}.rankingPublico` (boolean), ligado pelo próprio aluno no interruptor "Aparecer no ranking". Ao desligar, o app apaga `ranking/{uid}` no mesmo lote: sai da lista na hora.
- **Privacidade:** `ranking/{uid}` guarda só `nome` (primeiro nome), `xpSemana`, `xp4`, `nivel`, `treinos4`, `volume4` (kg inteiro), `sequencia`, `recordes4` e `atualizadoEm`. Nunca sobrenome, e-mail, check-in, dor, cardio detalhado nem outro dado de saúde. O XP usa as mesmas fórmulas do ranking do coach (`xp.ts`); `src/lib/rankingPublico.ts` só monta o documento.
- **Atualização:** só o app do coach grava (regra Firestore: `isCoach()` com chaves e tipos fixos). Quando o coach abre o ranking e tudo carregou (sem falha nos cardios/check-ins), grava em lote os alunos ativos com `rankingPublico` ligado, só o que mudou, e apaga o doc de quem desligou, foi bloqueado ou arquivado. Ou seja, **os números dos alunos só se atualizam quando o coach abre o ranking**; a tela do aluno mostra "Atualizado em …". Falha na gravação fica no log e não quebra a tela.
- **Leitura:** aluno liberado (ativo e em dia) e coach. Aluno apaga só o próprio doc.
- **LGPD:** `apagarAluno` e a limpeza diária (`tools/limpeza-lgpd.mjs`) apagam `ranking/{uid}`.

## Custo de leitura (plano grátis)
- O aluno lê todos os próprios registros (cerca de 100 a 300 documentos em 1 ano) ao abrir a Evolução e o Treino (por causa do recorde).
- O ranking lê só os mesos atuais, mais os cardios e check-ins das 4 últimas semanas, e a coleção `ranking` (1 doc por participante). O aluno lê a lista inteira ao abrir `#/ranking` (só se participa).
- O Início continua igual.
