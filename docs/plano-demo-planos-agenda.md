# Plano: demo grátis, leads, planos e agenda dos presenciais (01/12/2026)

Pedido do Victor (ideia da Gislane). Vale para as duas marcas; cada coach liga a própria promo.
Decisões do dono: PAR-Q com algum "sim" bloqueia o acesso até a pessoa mandar a liberação médica e o coach confirmar.
Pagamento automático: espera o dono avaliar um repositório grátis; até lá, o pagamento continua pelo Pix que já existe.

## Fases (uma PR por fase, em rascunho, revisão do Codex)

| Fase | O que entrega | Depende de |
|---|---|---|
| 1a | Gerador do treino demo (puro, `src/engine/demo.ts`) + modelos de base + testes | nada |
| 1b (feita, em PR) | Promo sazonal (coach liga/desliga), cadastro demo de 30 dias sem aprovação, anamnese + PAR-Q antes do treino, lista de Leads no coach, "Virar aluno" | 1a; PRs 288 e 292 juntadas (mexem em `firestore.rules` e `acesso.ts`) |
| 2 (feita) | Planos: coach cria (nome, valor, aulas por semana, remarcações por semana) e atribui ao aluno; cobrança pelo Pix atual | 1b |
| 3 (feita) | Agenda presencial: horários fixos do aluno, horários livres do coach, remarcação com 24 h de antecedência dentro do limite do plano, aviso push ao coach e ao aluno | 2 |
| 4 | Novidades do app (nova leva em `Novidades.tsx`) explicando demo, planos e agenda | 3 |
| Depois | Pagamento dentro do app (gateway) | escolha do dono |

## Fase 1a: gerador do treino demo

- Entrada: frequência (2 a 5 treinos por semana), nível (`iniciante` | `intermediario` | `avancado`), tempo por treino (30 a 90 min), início (YYYY-MM-DD), dias da semana opcionais e articulações com dor (ids da anamnese).
- Saída: um `Meso` comum de 5 semanas (35 dias cobrem os 30 da promo; a semana 5 repete as reps da 4), com `tempoLimiteMin` = tempo informado.
- Divisão por frequência: 2 = corpo todo A/B; 3 = corpo todo A/B/C; 4 = superior/inferior x2; 5 = A/B/C/D/E.
- Volume por nível (séries e reps em `progressao`), progressão leve semana a semana, sem métodos avançados.
- Tempo: tira auxiliares do fim até a sessão caber no tempo (`prescreverSessao().tempoMin`), nunca abaixo de 4 exercícios.
- Dor: troca o exercício que carrega a articulação com dor por uma alternativa que não carregue (`articulacoesDo`); sem alternativa, o exercício sai. Nada que carregue a dor volta, mesmo que o treino fique com menos de 4.
- Só exercícios do catálogo; teste garante que todos resolvem.

## Fase 1b: promo, cadastro demo e leads (desenho)

- `config/demo` (por projeto/marca): `{ aberta: bool, ate?: Timestamp }`. Só o coach grava; qualquer pessoa logada lê.
- Cadastro com a promo aberta: `status: 'demo'`, `demoAte = agora + 30 dias` (regra confere `request.time + 30d`). Sem promo: fluxo atual (`aguardando`).
- `liberado()` (regras e `acesso.ts`) passa a aceitar `status == 'demo' && request.time < demoAte`, sem carência.
- Antes do treino: anamnese com PAR-Q obrigatória. Algum "sim" no PAR-Q (`avisoMedico`) = sem treino; tela pede a liberação médica pelo WhatsApp do coach; o coach confirma em "Liberação médica conferida" (já existe `liberadoEm`).
- Sem "sim": o app gera o treino (1a) e grava um meso com `origem: 'demo'` do próprio aluno (regra limita: 1 por lead, só com status demo, tamanho máximo).
- Coach: aba Leads (nome, dias restantes, PAR-Q pendente, treinou ou não) e "Virar aluno" (status `ativo`, `pagoAte`, plano).
- Fim dos 30 dias: acesso pausa sozinho (tela com convite para virar aluno e o WhatsApp do coach). Leads vencidos entram na limpeza LGPD como os demais.

### Decisões da implementação (fase 1b, 01/12/2026)

- **Regra de cadastro:** `status: 'demo'` exige `config/demo` aberta (e `ate` não vencido) e `demoAte` entre agora e agora + 31 dias (30 + 1 dia de folga para o relógio do aparelho). Sem promo, nada muda (`aguardando`). Se a regra recusar o cadastro demo (promo fechou na hora), o app regrava como `aguardando`.
- **`config/demo`** ganhou o campo opcional `whatsapp` (só dígitos): é o único jeito de ter o botão de WhatsApp do coach, porque o app não guarda telefone (LGPD) e `wa.me/?text=` sem número serve só para o coach escolher o contato. O coach cadastra em Alunos > Leads. Sem número, a tela do lead pede para falar com o coach.
- **PAR-Q da demo é mais rígido que o do aluno comum:** qualquer "sim" (7 perguntas) trava, não só os 4 graves; vale para toda anamnese do lead e só `liberadoEm` do coach destrava (botão "Liberar treino" da anamnese do lead). Fonte: `pausadoAvisoMedico` em `src/lib/demo.ts`.
- **Meso demo:** id `demo-{uid}`, só `create` (sem update/delete), `origem: 'demo'`, campos fechados, 5 semanas, progressão só w1..w5 com até 6 séries por semana, sem `progressaoExercicio`, 2 a 5 treinos de até 12 exercícios, sem métodos, trocas nem adições. O teste `src/lib/demo.test.ts` confere que o gerador sempre cabe na regra.
- **Trava também na regra (fechada):** o meso demo só é criado se existir `anamneses/a_{uid}` do próprio lead com as 7 respostas do PAR-Q "não" **ou** `liberadoEm` gravado pelo coach (`anamneseDemoOk` em `firestore.rules`). O lead só cria a anamnese nesse id fixo, uma vez; não altera nem apaga (nem cria outra versão), então não dá para trocar "sim" por "não". `liberadoEm` só o coach grava. Pós-demo (aluno ativo) volta a enviar versões com id automático. O app só libera a montagem com leitura confirmada do servidor (`confirmado` em `useAnamnese`; cache ou gravação pendente = "Confirmando suas respostas…"). "Virar aluno" com "sim" sem liberação avisa o coach e pede confirmação explícita (o aluno pago só trava nos 4 sins graves). Limite que sobra: o próprio lead declara as respostas; o coach apagar a anamnese do lead permite ele refazer.
- **Virar aluno:** `definirAcesso(status: 'ativo', pagoAte)`, o mesmo de Alunos > Liberar, com a conferência de `exclusoes`. `demoAte` fica no perfil sem efeito.
- **Fim dos 30 dias:** `liberado()` falha sozinho (App agenda a reavaliação no `demoAte`); `SemAcesso` mostra `DemoVencida`. O Worker de push não conhece `demo`: lead não recebe lembretes.
- **LGPD:** a Limpeza LGPD só apaga quem tem pedido em `exclusoes`; não existe expurgo de inativos. Lead vencido aparece em Leads com "Apagar" (mesmo `apagarAluno`), que cria o pedido. Expurgo automático de leads vencidos (ex.: 90 dias) ficou como decisão do dono.

## Fases 2 e 3 (desenho resumido)

- `planos/{id}`: `{ coachId, nome, valor, aulasSemana, remarcacoesSemana, ativo }`. Aluno ganha `planoId`. Presencial com app usa `modalidade: 'presencial'` (o campo `presencial` atual continua sendo o aluno sem login).
- `agenda/{alunoId}`: horários fixos (dia da semana + hora). `horarios/{coachId}`: grade de horários livres.
- `remarcacoes/{id}`: `{ alunoId, de, para, criadaEm }`. Regra: `para` e `de` pelo menos 24 h à frente, horário livre, no máximo `remarcacoesSemana` por semana. Push ao coach ("Fulano remarcou para ter 18h") e confirmação ao aluno.

## Fase 2: planos (feita)

- `planos/{id}`: `{ nome 1..40, valor (mesma regra da mensalidade: >0 e <=100000), aulasSemana 1..7, remarcacoesSemana 0..2, ativo, criadoEm }`, campos fechados. Só o coach cria e altera; ninguém apaga (desativar = `ativo: false`). Sem `coachId` (o app tem um coach só por projeto).
- Aluno lê (get) só o plano do próprio `planoId`; lista é do coach. `usuarios/{uid}.planoId` (1 a 64 caracteres) só o coach grava: o update do aluno já era `hasOnly`.
- Atribuir plano grava `planoId` e `mensalidade = plano.valor` numa escrita; tirar plano apaga só o `planoId` (a mensalidade fica). A cobrança segue pelo Pix atual, sem gateway.
- Editar o valor de um plano com alunos mostra a caixa "Atualizar a mensalidade dos N alunos" (desmarcada); marcada, plano e mensalidades vão num `writeBatch` (limite de 500 escritas por lote; sobra folga para a carteira de um personal). N não conta aluno arquivado.
- Plano desativado some da escolha para novos alunos; quem já o usa continua com ele (aparece como "desativado" no seletor). A tela do coach é a rota `#/planos` (botão em Alunos, ao lado de Leads); o cartão do aluno fica no Início e some sem plano ou sem leitura.

## Fase 3: agenda das aulas presenciais (feita)

- Dados: `config/horarios` `{ livres [{dia 0..6, hora 'HH:MM'}] até 60, duracaoMin 30..180 }` (coach grava, logado lê), `agenda/{alunoId}` `{ fixos até 7, atualizadoEm }` (coach grava; aluno lê a própria) e `remarcacoes/{uid}_{semana}_{n}` `{ alunoId, deEm, paraEm, semana, criadaEm }`. Tudo em horário de SP (UTC−03:00 fixo; as regras usam `t - 3h` e `dayOfWeek()/hours()`).
- A regra de criar confere: aluno liberado, com plano ativo, `n` de 1 a `remarcacoesSemana` (o id limita a quantidade por semana sem contar documentos), `deEm` e `paraEm` a 24 h ou mais, mesma semana (segunda 00:00 a segunda 00:00 de SP, `semana` é mesmo uma segunda), `paraEm` em `livres` e `deEm` em `fixos`. Sem update; o aluno cancela só com `deEm` a mais de 24 h; o coach apaga qualquer uma.
- Só no app (as regras não iteram lista nem consultam outros documentos): formato de cada item de `livres`/`fixos` (só o coach grava, `lerHorarios`/`lerFixos` descartam o malformado); `paraEm` não pode cair em outra aula do aluno; a mesma aula não é remarcada duas vezes (o app esconde "Remarcar" na aula já remarcada); fixos acima de `aulasSemana` do plano só avisam.
- Limitação: sem controle de vagas. O aluno não lê a agenda dos outros (privacidade), então dois alunos podem escolher o mesmo horário. O coach vê tudo em Agenda, recebe o push "Aula remarcada" (`remarcou`, 1 a cada 10 min como os outros tipos) e apaga a remarcação.
- Ao trocar os fixos do aluno, remarcações futuras que deixam de valer (aula original removida ou destino igual a um fixo novo) são listadas e, se o coach confirmar, apagadas no mesmo lote que grava `agenda/{alunoId}`.
- Telas: coach `#/agenda` (2 semanas dia a dia, painel de horários livres por período (Manhã/Tarde/Noite, colunas seg..dom, "quebrados" de 15 em 15), apagar remarcação) e editor "Horários das aulas" na engrenagem do aluno com plano; aluno `#/aulas` + cartão "Minhas aulas" no Início. Confirmação ao aluno por push não foi feita: ele vê a mudança na hora na tela.

## Fase 5a: tipos de plano (02/12/2026)

Pedido do dono: consultoria online (só o plano definido), consultoria híbrida (inclui avaliação física) e dois jeitos de plano de personal.

- **Modelo.** `planos/{id}.tipo` opcional: `mensal` (padrão; planos antigos sem `tipo` seguem válidos, sem migração), `pacote`, `online`, `hibrida`. `mensal` e `pacote` exigem `aulasSemana` (1 a 7) e `remarcacoesSemana` (0 a 2). `pacote` exige também `aulasPacote` (1 a 200); `valor` é o preço do pacote. `online` só tem nome e valor. `hibrida` exige `avaliacoesMes` e não tem aulas. `avaliacoesMes` (0 a 4) vale em `mensal`, `pacote` e `hibrida` (padrão na tela: 1 na híbrida, 0 nos de personal) e é proibido no `online`. Nesta fase só se grava e mostra o número; agendar a avaliação é a fase 5b.
- **Cobrança.** Atribuir plano continua gravando `mensalidade = plano.valor` (Pix atual). No pacote o Pix cobra o valor do pacote; a lógica de cobrança não mudou.
- **Pacote do aluno.** `usuarios/{uid}.pacoteDesde` (Timestamp, instante) e `pacoteFeitas` (inteiro 0 a 200: aulas já consumidas antes de `pacoteDesde`); só o coach grava (o update do aluno já é `hasOnly`; a regra confere timestamp e inteiro 0..200). Só contam aulas com início >= `pacoteDesde`: a aula de hoje que já começou não conta, a de mais tarde conta. Atribuir plano de pacote e "Renovar pacote" gravam `pacoteDesde` = instante atual do app (`Timestamp.now()`, o mesmo instante que conta as aulas, também com a gravação offline) e `pacoteFeitas` = 0. Tirar o plano apaga `planoId`, `pacoteDesde` e `pacoteFeitas`; atribuir plano de outro tipo apaga os dois. **Trocar os horários fixos** de aluno com pacote em andamento (EditorFixos -> `salvarFixos`): no mesmo `writeBatch` que grava `agenda/{alunoId}` o perfil recebe `pacoteFeitas` = aulas feitas até agora com os fixos ANTIGOS (`feitasDoPacote`, no máximo o total) e `pacoteDesde` = agora, então as aulas consumidas ficam e os fixos novos valem só dali em diante (ex.: pacote de 08/12 com ter e qui, 2 feitas em 11/12; trocar para seg e qua mantém as 2 e as próximas seguem seg/qua). Sem `pacoteDesde` válido (ausente ou malformado) não há corte de pacote; `pacoteFeitas` ausente ou inválido conta 0.
- **Contas (`src/lib/aulas.ts`, `planos.ts`).** `aulasNoMes(fixos, ano, mes)` conta, no calendário de SP, as ocorrências dos fixos no mês (mês com uma semana ou um dia a mais dá mais aulas pela mesma mensalidade; não desconta remarcação). `aulasDoPacote(fixos, remarcacoes, desde, restantes)` gera as `restantes` (= total - `pacoteFeitas`) primeiras aulas com início >= `desde` (ms), reaproveitando `aulasDasSemanas` semana a semana (teto de 300 semanas; fixos vazios devolvem lista vazia). `situacaoPacote(aulas, total, agora, antes)` dá `feitas` (= `pacoteFeitas` + aulas já começadas desde `desde`), `restantes`, `ultima` (a última das aulas restantes) e `fechado` (feitas >= total). `feitasDoPacote` calcula o que `salvarFixos` grava; `lerPacote(perfil)` lê os dois campos de forma defensiva. `aulasDoAluno(plano, fixos, remarcacoes, { desde, feitas }, agora)` junta tudo para as telas.
- **Pacote fechado.** Nenhuma aula futura aparece para o aluno (Minhas aulas) nem dá para remarcar; aula depois da última do pacote não aparece. Limitação: a regra do Firestore não conta aulas, então o limite do pacote vale só no app. A agenda do coach usa o mesmo corte (`aulasDoAluno(...).doPlano`): consultoria não aparece, pacote só com as aulas dele; quem fechou o pacote aparece como "Pacote fechado" na lista de Alunos.
- **Regras.** `planoValido` com campos por tipo; remarcação só para `mensal`/`pacote` (sem tipo conta como mensal) e usa `plano.get('remarcacoesSemana', 0)`; `pacoteDesde` timestamp e `pacoteFeitas` inteiro 0..200. Testes em `tests/rules.test.ts` (tipos de plano, troca de tipo na edição, `pacoteDesde`/`pacoteFeitas`, lote de fixos + perfil, consultoria não remarca).
- **Telas.** Coach, `#/planos`: 4 botões de tipo; os campos mudam com o tipo; plano que já tem alunos mostra o tipo fixo. Coach, Alunos: "Horários das aulas" só em plano mensal/pacote; linha "Dezembro: 9 aulas" (mensal) ou "6 de 10 aulas · termina qua 17/12" / "Pacote fechado" com "Renovar pacote". Aluno, Início: cartão do plano por tipo (mensal "Dezembro: 9 aulas no seu plano"; pacote "Faltam 4 de 10 aulas · última em qua 17/12" ou "Seu pacote fechou. Fale com o coach para renovar."; online e híbrida mostram o nome do plano, a híbrida com "Inclui N avaliação(ões) física(s) por mês").


## Fase 5b: avaliações físicas agendadas (02/12/2026)

Pedido do dono: agendar avaliação física nos horários livres do app; a híbrida (e o personal com avaliação no plano) tem direito a `avaliacoesMes` por mês; horários recomendados sempre perto da última avaliação, para reproduzir a medição.

- **Dados.** `agendamentosAvaliacao/{alunoId}_{mes}_{n}` = `{ alunoId, em, mes: 'YYYY-MM' (SP), criadaEm }`. O nome `avaliacoes` já guarda as medidas (dado de saúde), por isso a coleção nova. O id com `n` de 1 a `avaliacoesMes` do plano limita a quantidade por mês sem contar documentos (igual à remarcação).
- **Regras.** Aluno cria: liberado, plano ativo que não seja online, `n <= avaliacoesMes`, `mes` igual ao mês de SP de `em`, `em` a 24 h ou mais, em minuto cheio e em um dos horários de `config/horarios.livres` (dia e hora de SP, UTC−03:00 fixo), `criadaEm == request.time`, campos fechados, `alunoId == auth.uid`. Sem update. Aluno apaga só a própria com `em` a mais de 24 h e lê só as próprias. Coach lê tudo, cria para qualquer aluno (mesmo formato de id e campos, sem exigir livres, 24 h nem limite do plano) e apaga qualquer uma. Testes em `tests/rules.test.ts` (`agendamentosAvaliacao`).
- **Última avaliação.** O registro de avaliação física (`avaliacoes`) guarda só a data (AAAA-MM-DD), sem hora, então não serve para medir proximidade de horário. A "última avaliação" é o agendamento mais recente que já passou (`em < agora`). Avaliação feita antes do app agendar não conta: a primeira agendada não tem destaque.
- **Recomendados** (`src/lib/avaliacaoAgenda.ts`, com teste). Horários livres das 4 semanas a partir da segunda da semana de hoje, a mais de 24 h, sem sobrepor (pela duração da aula) uma aula ou agendamento do aluno, e sem mês cujo limite do plano já foi usado. Recomendado = hora do dia a até 60 min da hora da última avaliação, ordenado pela distância e depois pela data. Sem última avaliação: nenhum destaque e o texto "Primeira avaliação: escolha o horário que preferir...". Vale para qualquer plano com `avaliacoesMes > 0`.
- **Aula x avaliação**: em Minhas aulas, a remarcação não oferece horário que sobreponha uma avaliação marcada, e "Cancelar remarcação" some se a aula voltaria para cima de uma avaliação (`bateComAvaliacao`). Vale nas duas ordens das ações. Só no app: a regra do Firestore não cruza remarcações com agendamentos.
- **Telas.** Aluno, Início: cartão "Avaliação física" com todas as avaliações futuras, cada uma com "Cancelar" a mais de 24 h (aparece também para quem não tem plano com avaliação, se o coach marcou uma), e "Agendar avaliação" só com plano ativo que inclui avaliação ("1 de 1 disponível em dezembro" quando nada está marcado). Coach, Agenda: avaliações depois das 2 semanas ficam em "Próximas avaliações". Painel semanal (`AgendarAvaliacao`, setas para as 4 semanas) com `PainelHorarios` ganhando o estado `recomendado` (borda e fundo verdes, aria-label "recomendado") e a linha "Sugeridos: ...". Tocar pede confirmação. Coach, Agenda: avaliações no dia a dia com selo "Avaliação" e "Apagar avaliação". Coach, Alunos, engrenagem: "Agendar avaliação" com o mesmo painel, sem limite do plano ("Já usou 1 de 1 em dezembro"; o id aceita até n = 9 por mês).
- **Push.** Tipo `avaliacao` ("Avaliação agendada") ao coach, igual ao `remarcou` (1 a cada 10 min, ligado/desligado em Conta); disparado por `criarAgendamentoAvaliacao` só quando o aluno agenda. Apagar aluno e a limpeza LGPD também apagam os agendamentos.
- **Limitações.** Sem controle de vagas (o aluno não vê a agenda dos outros; dois alunos podem escolher o mesmo horário e o coach resolve). A regra não confere conflito com as aulas do próprio aluno nem a janela de 4 semanas (só o app). O aluno cancela e agenda de novo livremente (o id volta a ficar livre). Aviso de confirmação ao aluno não existe: ele vê na tela.
