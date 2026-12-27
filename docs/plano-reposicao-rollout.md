# Proteção de reposições por aula e transição (#498)

Estado: **fase 1 em rascunho, não publicada. Fase 2 desligada, incompleta e sem aprovação.** Não há garantia global de unicidade nem autorização de migração.

## O que cada fase garante
| | Fase 1 (candidata) | Fase 2 (desenho futuro) |
|---|---|---|
| Origem com trava viva não ganha outro crédito/destino por outro n | sim, inclusive de tela antiga | sim, após conferir todas as rotas |
| App antigo cria reposição sem trava em origem ainda não protegida | sim | não, após barreira compatível e autorizada |
| Mesma aula nunca duas vezes | **não**: legado e origem sem trava | só depois de barrar escritas antigas, reconciliar e provar as invariantes |
| Duas aulas diferentes no mesmo horário | **não** | **não** (escopo separado) |

## Fase 1 (esta PR)
Hosting e regras juntos, apenas depois dos gates de revisão e integração. Telas novas gravam a trava `origensReposicao`; a regra recusa outro crédito ou reposição por n diferente se a origem já tiver uma trava viva. Uma trava é viva só quando a desmarcação ainda é `repoe` da mesma origem/aluno e existe uma reposição do mesmo aluno. Um n reaproveitado em outra aula não mantém a trava viva anterior. Repetir a requisição só confirma o destino se o servidor verificar a identidade da origem, do crédito e do aluno; tomar a mesma decisão em outra aula não é replay.

Cancelar só o destino devolve o crédito. Para desfazer a desmarcação ou convertê-la em falta/cancelada, a reposição ligada precisa estar ausente após a operação; se a tela não viu uma reposição concorrente, a regra recusa a ação e nada parcial é salvo. A exclusão do aluno retira reposições antes de desmarcações e travas, com lotes menores nas três coleções para respeitar o orçamento de leituras das regras. Não altera contratos nem cotas: oito aulas = sete originais + uma reposição.

Antes de gravar, a tela confere a versão publicada e pede recarga se estiver velha (sem resposta em 3 s, segue). Isso só existe em telas desta versão em diante. Um legado sem trava ou crédito duplicado por ids diferentes continua possível na fase 1. Não esconda duplicatas nem some créditos contraditórios por inferência: a mesma aula com 2+ créditos aparece no saldo e na Agenda com aviso, e nenhum deles pode ser marcado até o coach abrir **Conciliar** no aviso e desfazer, com confirmação, a marcação que não vale (pelo documento gravado, mesmo que o horário fixo tenha mudado; só com servidor). Nada é apagado nem recalculado sozinho. **Desfazer, trocar o tipo e apagar/cancelar reposição** (coach e aluno) passam pelo mesmo código: só com o servidor, e abortam se a reposição ou a marcação que a tela mostrou mudaram (sem a origem conhecida, só o coach apaga, e apenas reposição órfã). Erro = “Alteração não confirmada”: o pedido pode ter sido gravado. Desfazer só bloqueia por horário se a aula de origem realmente voltaria à agenda (plano, pacote, fixos e a troca deles) e cairia em cima de outra coisa; erro de leitura trava. **Limites:** nada disso reserva horário (dois aparelhos ainda podem ocupar o mesmo instante: a conferência é só da tela); marcação nova (Desmarcou/Cancelada/Faltou) e exclusão de aluno seguem como antes; no app antigo ou em cache só marcar e excluir aluno continuam (ver [Prova de cancelamento](#prova-de-cancelamento)).

## Roteiro: cliente antigo, cache e troca de versão (só emuladores, dados fictícios)
Depois de `npm ci` (Chromium já instalado: exporte `PW_CHROMIUM=/opt/pw-browsers/chromium`):

```bash
tools/transicao-reposicao.sh vfit
```

```bash
tools/transicao-reposicao.sh gislane
```

O script constrói o app anterior (`aadd63677`; outro commit: `BASE_ANTIGA`) e o atual, e `e2e/transicao/cliente-antigo.spec.ts` serve um e depois o outro no mesmo endereço, com as regras atuais. Confere:
1. App antigo marca reposição sem trava: aceita.
2. App antigo em origem com trava viva: recusado, nada gravado; a mensagem antiga é “Não deu para gravar. Tente de novo.” (não explica o motivo).
3. Com o novo publicado, a aba antiga aberta segue no código antigo até recarregar.
4. Ao recarregar, o service worker troca para o novo sem sair da conta.
5. O novo cancela a reposição feita no antigo, e a marcação seguinte nasce com trava.

### Fila offline do app antigo
`tools/transicao-reposicao.sh vfit fila` (idem `gislane`): Firestore bloqueado, ação no app antigo, navegador fechado, outro aparelho muda o servidor, app atualizado com a fila presa, rede volta.

| Fila antiga | Servidor mudou antes | Resultado |
|---|---|---|
| Aluno marca | mesmo crédito reposto em outro horário | recusada |
| Aluno marca | mesma aula reposta por outro n (trava) | recusada |
| Aluno marca | coach desfez a desmarcação | recusada, nada recriado |
| Coach “Repor aula” | mesma aula já reposta | recusada |
| Aluno cancela | reposição remarcada | recusada (antes apagava o horário novo) |
| Coach apaga | reposição remarcada | recusada |
| Coach “Desfazer” aula sem reposição | desmarcação refeita igual | recusada |
| Coach Cancelada → Faltou | número reaproveitado por outra aula, em horário que outro aluno ocupou | recusada |
| Coach Cancelada → Faltou | o mesmo aluno repôs no horário | recusada |
| Coach Cancelada → Faltou | marcação refeita idêntica | recusada |

- Escrita recusada da fila some **sem aviso**.
- A atualização do service worker do ensaio é intermitente: numa rodada da Gislane o app novo não assumiu em 60 s; a repetição, sem mudança, passou inteira. Online, o app antigo mostra só “Não deu para gravar”.
- Inferido do código, não ensaiado: no “Repor aula” antigo só o primeiro passo fica na fila; sem conflito, sobraria um crédito sem reposição.

## Prova de cancelamento
Apagar uma reposição **ou uma desmarcação**, ou **trocar o tipo** dela, exige `cancelamentosReposicao/{mesmo id}` = `{ alunoId, em, revisao, origemEm, tipo, marca, novoTipo (só na troca), quando }` gravado na **mesma transação** (`em`/`revisao` = a reposição; `origemEm`/`tipo`/`marca` = a desmarcação; o que não existe vai `null`). `marca` é a `criadaEm` da desmarcação e `revisao` é a `criadaEm` da reposição (remarcar apaga e recria, então muda). Vale a `criadaEm` **que a tela mostrava ao abrir a confirmação** (com nanos), nunca a relida na hora de gravar: cancelada e recriada com os mesmos campos, a confirmação antiga é recusada (aluno: “Essa reposição mudou”; coach: “Alteração não confirmada”). A desmarcação segue a mesma regra, com ou sem reposição. Sem a revisão na tela, o app não apaga; `quando` é a hora da transação, então a prova não vale duas vezes. Delete ou troca de tipo sozinhos são recusados. Na troca, `tipo` é a classificação anterior, `novoTipo` a pretendida e `em`/`revisao` são `null`. Exceção: coach com `exclusoes/{aluno}` (LGPD). Sem migração. A prova (aluno e horários) fica guardada até a exclusão do aluno. Ela entra na exclusão pelo app e em `tools/limpeza-lgpd.mjs`; o que um app antigo deixar ao excluir um aluno, a limpeza diária apaga.

- **No app antigo param de funcionar:** cancelar/apagar reposição (inclusive “Desfazer” do aviso), **desfazer qualquer desmarcação** e **qualquer troca de tipo**, inclusive Cancelada ↔ Faltou. Online mostra erro; na fila, some sem aviso. Marcar e excluir aluno continuam.
- **Ordem:** regras primeiro, app em seguida (ver [Publicar](#publicar-regras-primeiro)). App novo com regra antiga não cancela nem exclui aluno (a coleção nova é negada).
- **Reverter:** um procedimento só, em [Reverter](#reverter).
- **Aviso de “marcada”:** não apaga nada; “Conferir reposição” abre o estado atual e cancela pelo caminho normal, com confirmação.
- **Limite:** as regras ligam a prova ao estado atual do servidor; só o app atualizado garante que esse estado é o que a tela mostrou.
- **Limite:** a revisão é a `criadaEm`, que a troca de tipo não muda. Uma marcação que foi e voltou ao mesmo tipo é indistinguível (é o mesmo estado que a tela mostrou).
- **Limite:** não resolve concorrência de horário. A conferência de sobreposição continua só na tela; dois aparelhos online ainda podem ocupar o mesmo horário (ver [Lacuna](#lacuna-mesmo-horário-portão-separado-sem-código)).

## Publicar: regras primeiro
**Não executado. Exige aprovação do Victor.** Vale para VFIT (`forca--app`) e Gislane (`gislane`) juntas.

1. CI verde, revisões no commit exato e checklist de aparelho abaixo.
2. Avisar: entre as regras e o app novo, o app antigo não cancela, não desfaz e não troca tipo; marcar continua.

**Gates antes de publicar (nenhum cumprido):** aceite explícito do Celli sobre os efeitos no app antigo e o checklist em aparelho.
3. Congelar outros merges e disparos do `deploy.yml` (republicariam as regras antigas).
4. Do commit aprovado: `npx firebase deploy --only firestore:rules --project forca--app`, depois `--project gislane`. Conferir as regras ativas no Console.
5. Juntar a PR: o `deploy.yml` publica o app (e as mesmas regras). Conferir os dois jobs: são separados e um pode falhar sozinho.
6. Atualizar um aparelho de cada marca e conferir um cancelamento com aprovação.

Se o passo 5 falhar, as regras ficam: nada é apagado por engano. Publicar o app de novo, sem voltar as regras. Para reverter, também regras primeiro: [Reverter](#reverter).

## Checklist em aparelho (Android; ainda não executado)
Só emuladores e dados fictícios, **uma vez para cada marca** (`vfit`, `gislane`). Senha de todas as contas: `senha123`.

Preparar (na raiz do repositório, com `npm ci` feito):
- [ ] Build antigo: num `git worktree` de `aadd63677` (com `node_modules` ligado), `VITE_USE_EMULATOR=1 npx vite build --mode <marca> --outDir /tmp/p544/antigo`.
- [ ] Build novo, no commit a publicar: o mesmo comando, `--outDir /tmp/p544/novo`.
- [ ] `npx -y firebase-tools@14 emulators:start --only auth,firestore --project demo-forca`, na versão nova (regras novas).
- [ ] `node tools/semente-teste-fisico.mjs` (de novo antes de cada linha abaixo).
- [ ] Servir: `VITE_USE_EMULATOR=1 npx vite preview --outDir /tmp/p544/antigo --port 5173 --strictPort`. Sem a variável, o CSP bloqueia os emuladores e o login diz “Sem internet”.
- [ ] `adb reverse` das portas 5173, 8080 e 9099.
- [ ] No celular, abrir `http://127.0.0.1:5173`, entrar e instalar na tela inicial.

Cache e reconexão. Para cada linha: `adb reverse --remove tcp:8080`, agir no app antigo, fechar o app, subir o **novo** na mesma porta, mudar o servidor pelo computador (janela anônima), abrir no celular, esperar 10 s, fechar, abrir, religar a 8080.
- [ ] `ana` marca reposição; no computador, repor o mesmo crédito em outro horário → só o horário do computador.
- [ ] `bia` cancela reposição; no computador, remarcá-la → o horário novo continua.
- [ ] Coach desfaz a marcação da Duda; no computador, refazê-la igual → continua.
- [ ] Coach troca Caio (hoje 22:00) de Cancelada para Faltou; no computador, repor a Eva hoje 22:00 → **recusado**: Caio segue Cancelada, só a Eva ocupa as 22:00. Fazer antes das 22:00 (Brasília).
- [ ] Depois de cada uma: continua logado, app é o novo, saldo e “Faltam X de 8” iguais aos do computador.

No app novo:
- [ ] Sem internet: cancelar, desfazer e trocar tipo ficam desligados ou não gravam.
- [ ] Trocar Caio Cancelada ↔ Faltou: funciona; “Faltam X de 8” não muda.
- [ ] Abrir a confirmação, refazer no computador, confirmar → recusa; confirmar de novo → funciona.
- [ ] Marcar reposição → “Conferir reposição” → cancelar com confirmação.
- [ ] Cortar a rede logo após confirmar → “Alteração não confirmada”; ao voltar, a tela mostra o servidor.

**Não cobre:** iOS (sem `adb`: precisaria de um projeto Firebase de teste, com aprovação), app fechado por dias. Não está no CI.

## Transição a desenhar antes de publicar uma garantia integral (autorização própria)
1. Identificar **todas** as escritas de crédito e reposição (incluindo cliente antigo, coach/aluno, troca de tipo, exclusão e reconciliação) e exigir proteção canônica por origem para ambas, mantendo o n mensal como cota. A linha comentada `//FASE2` em `firestore.rules` é só uma demonstração parcial: protege novas reposições, não a criação duplicada de crédito nem todo o legado. Não descomentar isoladamente.
2. Planejar uma barreira compatível e explícita às rotas antigas. Testar que crédito existente fica intacto se a versão for recusada, com mensagem de recarga/recusa clara. Não inventar garantias a partir do fail-open na consulta de versão.
3. Depois de barrar a fonte de novas inconsistências, reconciliar o legado com autorização específica. `reconciliarReposicoes` (`src/lib/reconciliarReposicoes.ts`) só relata `criar` (trava que falta), `duplicadas` (mesma aula, 2+ reposições), `semDesmarcacao`. A inspeção precisa também abranger créditos duplicados/sem reposição e travas obsoletas ou inválidas. Registrar contagem de créditos e reposições antes/depois, data, responsáveis e decisão por origem sem expor dados pessoais.
4. Não apagar nem transformar dados históricos por heurística. O coach resolve conflitos explicitamente em fluxo autorizado; o relatório sozinho não altera nada. Só propor preenchimento de índices/travas após prova de identidade e revalidação concorrente. Nenhum script de dados reais nesta PR.
5. Revalidar após a barreira e a reconciliação, inclusive tentativas antigas simultâneas, cliente novo/antigo, coach/aluno, replay, cancelamento/reuso de n, falha intermediária, crédito existente, migração permitida e 8=8. Ausência de duplicatas observadas, 14 dias de teste ou 7 dias sem criação antiga são sinais, não provas. Revisão independente, CI e aceite de transição obrigatórios; não ligar fase 2 só porque passou prazo.

## Parar (não avançar, ou voltar uma fase)
- Qualquer contagem de desmarcações ou reposições diminuir sem ação do coach.
- Duplicação de origem, destino confirmado sem crédito correspondente ou crédito inesperadamente negado.
- Erros `reposicao`/`agenda` com `permission-denied` após publicar.

## Reverter
Procedimento único. **Qualquer passo exige aprovação do Victor.** O `deploy.yml` publica VFIT e Gislane na mesma execução: o procedimento vale para as duas juntas (uma só, apenas por publicação manual aprovada).

Versões: **A** = `aadd63677` (app apaga direto, regras aceitam). **B** = esta entrega (app grava a prova, regras exigem).

Sempre que as regras mudam, elas são publicadas **primeiro**.

**Piso de segurança:** depois de publicar B, não publicar as regras nem o app de A. Só o app de A: cancelar reposição, desfazer e trocar qualquer tipo param. Regras de A: apagar e trocar sem prova voltam a valer, e um pedido antigo na fila pode apagar um horário remarcado ou criar sobreposição.

1. **Defeito fora da reposição:** corrigir ou reverter só aquilo, numa versão nova que mantém `src/lib/reporAula.ts`, quem o chama, os blocos `desmarcacoes`/`reposicoes`/`cancelamentosReposicao` de `firestore.rules` e a limpeza LGPD. Antes de publicar: `tests/rules.test.ts`, `tests/cancelamento.test.ts`, `e2e/repor-aula.spec.ts` e o ensaio de transição, nas duas marcas. Regras iguais às de B: não há janela.
2. **Defeito na prova ou nas regras (cancelar legítimo recusado, ou apagando errado):** abrir a **janela de segurança**. Nela `reposicoes` e `desmarcacoes` só aceitam delete do coach com `exclusoes/{aluno}` (LGPD) e nenhuma marcação muda de tipo: cancelar, desfazer e trocar ficam suspensos para todos; marcar continua; nada é apagado. A proteção não é afrouxada em nenhum passo.
   - **Antes:** aprovação; congelar merges na `main`, não disparar o `deploy.yml` à mão e cancelar execuções na fila (qualquer uma republica as regras do repositório e fecha a janela); avisar coach e alunos.
   - **Gerar:** `node tools/regras-janela.mjs > /tmp/firestore.janela.rules`, a partir do commit que está publicado. Conferir o diff: só mudam as duas regras de delete e a de `update` de `desmarcacoes`.
   - **Publicar:** manual, só as regras, por quem o Victor autorizar. O `firebase.json` publica o arquivo `firestore.rules`, então: numa cópia descartável do repositório, `cp /tmp/firestore.janela.rules firestore.rules` e `npx firebase deploy --only firestore:rules --project forca--app`, depois o mesmo com `--project gislane`. Conferir as regras ativas dos dois no Console. Não commitar essa cópia. Pelo `deploy.yml` não passa: o CI reprovaria os testes de cancelamento legítimo; esse caminho exigiria outra PR, a abrir só no incidente.
   - **Fechar:** corrigir para a frente, passar os testes do passo 1 e `tests/janela-seguranca.test.ts`, publicar regras e app juntos e conferir um cancelamento real com aprovação.
3. **Voltar a apagar sem prova (A):** não faz parte deste procedimento. Exigiria plano próprio aprovado: não há como saber que aparelhos ainda têm pedidos na fila.

Também: não apagar travas nem provas. Fase 2 → 1 só com plano aprovado, sem manter a promessa global depois de reabrir escritas antigas.

**Ensaiado só em emulador** (`tests/janela-seguranca.test.ts`): regras atuais → janela → atuais, app atual e delete antigo, marcação e LGPD. **Não ensaiado:** publicação manual, duração da janela, aparelhos reais. O app atualiza sozinho (PWA), mas o servidor não obriga a versão.

## Lacuna: mesmo horário (portão separado, sem código)
O conflito de horário é conferido só na tela. Uma trava por instante não cobre aulas que se sobrepõem, horário fixo, remarcação nem avaliação, e criaria um segundo índice da agenda.
Antes de prometer isso, desenhar uma serialização por aluno (ex.: contador de revisão que toda mudança de agenda incrementa). Até lá, não afirmar que o app impede dois aparelhos de marcar no mesmo horário.
