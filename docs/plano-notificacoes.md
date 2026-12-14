# Notificações: mensalidade e treino pronto (13/10/2026)

Pedido do Victor:
1. avisar os alunos do vencimento da mensalidade;
2. avisar o aluno quando o treino novo está pronto no app;
3. ícone da notificação = letra da marca (V no VFIT, G na Gislane), sem o emoji 💪 de antes.

## Decisões
- Um Worker só (`push/`, já no ar) atende as **duas marcas**: aceita tokens dos projetos `forca--app` e `gislane-personal-trainer`.
  - Nome da instância (Durable Object): VFIT = `uid` (como hoje, nada se perde); Gislane = `gislane-personal-trainer:<uid>`.
- O aluno guarda uma **inscrição fixa** no Worker (chave `fixa` no storage do DO), separada da do descanso (`inscricao`, apagada depois do alarme).
- **Treino pronto:** botão do coach no editor do meso ("Avisar aluno: treino pronto"). Nada automático (o meso grava a cada edição; seria spam).
- **Mensalidade:** workflow diário do GitHub (9h de Brasília, as 2 marcas) lê `usuarios` com a conta de serviço que já existe e manda ao Worker quem vence **em 3 dias** e **hoje**.
  - Sem segredo novo: o workflow assina um JWT com a chave da conta de serviço; o Worker confere a assinatura nas chaves públicas do Google.
- Ícone: `icon` = `/pwa-192x192.png` (já é o da marca); `badge` = `/badge-96.png` novo por marca (letra branca em fundo transparente, que o Android pede).
- Textos sem emoji.

## Contrato do Worker
Todas as rotas POST com `Authorization: Bearer <token>`; respostas JSON; CORS também para `https://app.gislanepersonaltrainer.com` e `https://gislane-personal-trainer.web.app`.
Cabeçalho opcional `X-Firebase-AppCheck: <token>` (liberado no CORS): o app manda quando o App Check está ligado; o Worker repassa igual na leitura de `usuarios/<uid>` no Firestore (sem ele, o Firestore em "Aplicar" recusa com 403). Valor inválido (vazio, com espaço/quebra, > 4096) é ignorado; nunca é logado nem entra no cache de permissão.

| Rota | Quem | Corpo | Resposta |
|---|---|---|---|
| `/agendar`, `/cancelar` | como hoje (agora nas 2 marcas) | como hoje | como hoje |
| `/inscrever` | qualquer usuário com token válido (mesmo bloqueado: precisa do aviso de pagamento) | `{ subscription }` | `{ ok: true }` |
| `/desinscrever` | token válido | `{}` | `{ ok: true }` |
| `/treino-pronto` | coach: o Worker lê `usuarios/<alunoId>` **com o token de quem chama**; só o coach (com 2º fator, pelas regras) consegue ler o perfil de outro; `alunoId` ≠ uid de quem chama e `papel` ≠ `coach` | `{ alunoId }` | `{ ok: true, enviado: boolean }` (`false` = aluno sem notificações ativas) |
| `/aviso-pagamento` | robô: JWT RS256 assinado pela conta de serviço (`iss` = e-mail `…@forca--app.iam.gserviceaccount.com` ou `…@gislane-personal-trainer.iam.gserviceaccount.com`, `aud` = `vfit-push-avisos`, `exp` ≤ `iat` + 600, ainda válido); chave pública em `https://www.googleapis.com/service_accounts/v1/jwk/<iss>` pelo `kid` | `{ projeto, avisos: [{ uid, tipo: 'vence-3d' \| 'vence-hoje' }] }` (máx. 20 por chamada: limite de subpedidos do plano grátis) | `{ ok: true, enviados: n }` |

Mensagem enviada (JSON do push), lida pelo `public/sw-push.js`:

| Tipo | title | body | tag | url |
|---|---|---|---|---|
| descanso | Descanso acabou | Volte para o treino | descanso | `/` |
| treino pronto | Treino novo pronto | Seu próximo treino já está no app. Toque para ver. | treino | `/` |
| vence-3d | Mensalidade vence em 3 dias | Toque para ver como pagar. | mensalidade | `/#/` (Início: abre o pop-up do Pix) |
| vence-hoje | Mensalidade vence hoje | Toque para ver como pagar. | mensalidade | `/#/` (Início: abre o pop-up do Pix) |

Push respondido com 404/410: a inscrição `fixa` é apagada.

---

# 2ª parte (09/11/2026): avisos para o coach, lembrete do treino e aviso escrito

Pedido do Victor: terminar as notificações nas 2 marcas.
- Para o coach: aluno concluiu o treino; aluno escreveu anotação; aluno tocou "Já paguei".
- Para o aluno: lembrete do treino do dia; aviso escrito pelo coach.

## Respostas do Victor
- Lembrete: horário fixo para todos (6h47 de Brasília), disparado pelo Worker (ver "Lembrete na hora certa" abaixo).
- Dias: segunda a sábado, só para quem tem meso em andamento e ainda não treinou hoje.
- Aviso escrito: para todos os alunos ativos ou para um aluno só.
- Aviso escrito é só a notificação: nada gravado no banco (sem regra nova no Firestore, sem dado novo para a LGPD).

## Decisões
- **Sem Cloud Functions e sem segredo novo.** Tudo no Worker `push/` e no workflow "Avisos de mensalidade".
- **Quem é o coach?** O app do coach manda `coach: true` no `/inscrever`. O Worker lê o perfil dele (com o token dele) e, se `papel == 'coach'`, guarda o uid na instância `__coaches:<projeto>` (até 5). Sai da lista ao sair da conta (`/desinscrever`).
- **Aluno avisa o coach** pelo app, logo depois de gravar no Firestore (`avisarCoach`). O texto é fixo e o nome vem do perfil lido pelo Worker, nunca do pedido.
- **Ligar/desligar por tipo:** a lista de tipos desligados fica no aparelho (`forca-avisos-desligados`) e vai ao Worker no `/inscrever` (`desligados`). O Worker não envia tipo desligado. Quem tinha desligado "Treino novo e mensalidade" continua com os dois desligados.
- **Lembrete:** mesmo workflow e mesmo script (`MODO=lembrete`), com um 2º horário. Usa a rota `/aviso-pagamento` com o tipo novo `treino-hoje`.
- **Comentário** = anotação do aluno no exercício. "Sua opinião" fica de fora (pode ser anônima).
- **Regras do Firestore:** não mudam (nenhum dado novo).

## Contrato novo do Worker
| Rota | Quem | Corpo | Resposta |
|---|---|---|---|
| `/inscrever` | token válido | `{ subscription, desligados?: Tipo[], coach?: true }` | `{ ok: true }`; tipo desconhecido = 400 |
| `/desinscrever` | token válido | `{}` | apaga inscrição e preferências; tira o uid da lista de coaches |
| `/avisar-coach` | aluno (perfil lido com o token dele; todos exigem ativo e em dia, menos `pagou`) | `{ tipo: 'iniciou' \| 'concluiu' \| 'comentou' \| 'cardio' \| 'checkin' \| 'pagou' }` | `{ ok: true }` (não diz se o coach recebeu) |
| `/recado` | coach: cada `alunoId` é conferido como no `/treino-pronto` | `{ alunoIds: string[] (1 a 15), texto (1 a 200) }` | `{ ok: true, enviados: n }`; ninguém permitido = 403 |
| `/push-ativos` | coach com 2º fator (papel conferido no perfil) | `{ alunoIds: string[] (1 a 15) }` | `{ ok: true, ativos: n }`: só a contagem de alunos com algum aparelho inscrito, sem dizer quais; falha ao consultar algum aluno = 503, nunca contagem parcial; 20 chamadas por minuto por coach |
| `/campanha` | coach com 2º fator (papel conferido no perfil); a marca vem do token | `{}` lê; `{ ativa: boolean }` liga/pausa a campanha de feedback **desta marca**; `{ publico?: 'piloto' \| 'todos', piloto?: uid[] (até 50) }` troca quem recebe (nunca junto com `ativa`) | `{ ok, ativa, em, historico, publico, piloto, contagem }` (últimas 20 mudanças; contagem = totais sem nomes). Estado na instância `__campanha:<projeto>`; nasce desligado e falha fechado. O disparo da agenda confere o estado na hora do envio e **descarta** (não acumula) item de campanha com a chave desligada, inclusive lote já na fila. Não vale para `pesquisa` mensal nem para avisos operacionais. 20 chamadas por minuto |
| `/convite` | aluno (token) | `{ acao: 'ver' \| 'abordar' \| 'respondeu' \| 'pausar' \| 'agora-nao' \| 'nao-convidar' \| 'reativar' }` | `{ ok, pode, nova, recusou, pausado }`. Estado do convite na instância do próprio aluno (só datas e a preferência, nunca a opinião; ninguém lê pelo app). `abordar` só convida com a campanha ligada e o aluno no público; regras em `push/src/convite.ts`. Resposta anônima não chama `respondeu` (o app oferece `pausar` à parte). 20 por minuto |
| `/campanha-robo` | robô (JWT da conta de serviço) | `{ projeto }` | `{ ok, ativa, publico, piloto }`: o robô só monta convites (`campanha-feedback`, 18h13, 1 dia por semana por aluno) com a campanha ligada; o disparo confere tudo de novo e manda para 1 aparelho só |
| `/aviso-pagamento` | robô (igual) | aceita também `tipo: 'treino-hoje'` e `'antes-treino'` | igual |

Tipos (`Tipo`): aluno `treino`, `mensalidade`, `lembrete`, `recado`; coach `concluiu`, `comentou`, `pagou`.

Limites (memória da instância):
- `/avisar-coach`: 10 por minuto por aluno e 1 por tipo a cada 10 min (concluir, desfazer e concluir de novo manda um só).
- `/recado`: 10 chamadas a cada 10 min por coach; cada aluno recebe no máximo 3 avisos do coach a cada 10 min (somado ao "treino pronto").
- `/inscrever` com `coach: true`: 5 conferências de papel a cada 10 min.

| Tipo | title | body | url |
|---|---|---|---|
| lembrete | Hoje tem treino | Seu treino de hoje está no app. Toque para começar. | `/` |
| recado | Aviso do coach | texto do coach (uma linha) | `/` |
| concluiu | Treino concluído | `<nome> concluiu o treino.` | `/` |
| comentou | Nova anotação | `<nome> escreveu uma anotação no treino.` | `/` |
| pagou | Pagamento informado | `<nome> tocou em "Já paguei". Toque para confirmar.` | `/#/alunos` |

## Critério de pronto
- Testes do Worker (`push/src/*.test.ts`), do robô (`tests/avisos-pagamento.test.ts`) e do app (`src/lib/push.test.ts`) passando.
- e2e `notificacoes.spec.ts`: chaves por tipo na Conta (aluno e coach) e aviso escrito (todos e um aluno).
- Worker publicado pelo `push.yml` e app no ar nas 2 marcas.
- Victor confirma num iPhone e num Android (lista em `docs/estado-sessao.md`).

## Riscos
- **Sem internet na hora:** o aviso ao coach se perde (o dado em si fica gravado; o coach vê no app).
- **Até 3 aparelhos por pessoa** (desde 10/11/2026): cada aparelho guarda a própria inscrição e os tipos que desligou. Antes valia só o último aparelho que abriu o app.
- **Horário do lembrete:** pontual (alarme do Worker). A mensalidade ainda sai quando o robô do GitHub roda (hoje, à tarde).
- **Coach que deixa de ser coach** continua na lista até sair da conta naquele aparelho.
- **Nome do aluno** passa pelo Worker dentro da notificação (criptografada até o celular do coach); nada é guardado nem logado. O texto da Política sobre a Cloudflare foi ajustado, sem pedir novo aceite.
- **Aluno mal-intencionado** só consegue mandar ao coach os 3 textos fixos, com o próprio nome, 1 a cada 10 min por tipo.

# Lembrete na hora certa (10/11/2026)
Medido em 12 dias: o agendador do GitHub rodou o robô das 8h47 entre 13h19 e 18h37. O lembrete das 6h47 chegaria à tarde.
- **Como ficou:** o robô roda 3 vezes por dia (`AGENDAR=1`) só para **entregar** a lista ao Worker, com `quando` = próximas 6h47 de Brasília. O Worker guarda na instância `__agenda:<projeto>` e dispara pelo alarme do Durable Object, que é pontual. Sem segredo novo.
- **Contrato:** `/aviso-pagamento` aceita `quando` (ms, de agora+1 min a agora+36 h) e `inicio` (1º lote: troca a lista guardada para essa hora; lote vazio limpa). Sem `quando`, envia na hora (mensalidade e teste manual do lembrete).
- **No disparo:** um lote (até 20) por alarme; lote com mais de 3 h de atraso é descartado; apaga antes de enviar (alarme repetido não duplica).
- **Quem recebe** (`quaisLembrar`): meso em andamento que pede treino naquele dia. Com "Dias de treino": só nos dias marcados e enquanto faltar treino na semana. Sem eles: calendário automático (`DIAS_AUTO`, igual a `src/lib/agenda.ts`), no dia planejado ou enquanto estiver atrasado na semana.
- **Já treinou hoje:** como a lista sai na véspera, o Worker anota a hora do "concluiu" (`/avisar-coach`) e não manda o lembrete a quem concluiu treino no dia.
- **Limite:** renovação ou meso criado depois da última rodada do robô (em geral à noite) só entra no lembrete do dia seguinte.

# Lembrete antes do treino (01/12/2026)
- **Regra:** o aluno que tem horário habitual recebe **um** aviso ~10 min antes do início usual (tipo `antes-treino`, vira `lembrete` em Conta: o mesmo botão o desliga), no lugar do das 6h47. Quem não tem horário habitual continua com o das 6h47 (`treino-hoje`). Nunca os dois no mesmo dia.
- **Horário habitual** (`horarioHabitual` em `tools/avisos-pagamento.mjs`): `inicioEm` dos registros dos últimos 28 dias, em hora de Brasília. Com 2 ou mais no mesmo dia da semana do aviso, mediana deles; senão, com 3 ou mais no total, mediana geral; senão nenhum. O aviso sai na mediana menos 10 min, arredondado para baixo em faixas de 5 min (alunos parecidos dividem o lote). Antes das 5h ou a partir das 22h: vale o das 6h47.
- **Quem recebe:** o mesmo critério de `quaisLembrar` (sem domingo, sem presencial, meso ativo que pede treino, ainda não concluiu hoje).
- **Envio:** mesmo dia do lembrete das 6h47; um pedido a `/aviso-pagamento` por faixa, com `quando` = a hora da faixa (`inicio: true` no 1º lote da faixa). Faixa a menos de 2 min ou a mais de 35 h: os alunos dela voltam ao lembrete das 6h47. O robô passou a ler `registros` dos últimos 28 dias (antes 8) só para o `inicioEm`.
- **Mensagem:** "Seu treino está chegando" / "Como você dormiu e se alimentou hoje?..." sem dado de saúde. O Worker segue pulando quem já concluiu treino no dia.
- **Um por dia:** o Worker guarda `lembreteEm` ao entregar um `lembrete` e não manda outro no mesmo dia de Brasília; se o horário habitual mudar entre rodadas e sobrar uma faixa antiga, só a primeira a disparar chega.
- **Rodada nova substitui o dia:** o 1º pedido da rodada (o das 6h47) leva `limparDia` (AAAA-MM-DD do aviso); o Worker apaga todos os lotes pendentes que caem nesse dia de Brasília antes de guardar os novos. Lotes de outros dias não são tocados. Quem saiu da lista (bloqueado, mudou o dia, mudou o horário) não recebe mais de uma rodada antiga.

# Vários aparelhos e "Apagar de vez" (10/11/2026)
- **Vários aparelhos:** `fixas` no storage do DO = lista de até 3 `{ i: inscrição, d: tipos desligados, em }`. `/inscrever` atualiza o aparelho pelo `endpoint`; `/desinscrever` com `{ endpoint }` tira só aquele (sem `endpoint`, todos). O aviso vai a todos os aparelhos que não desligaram o tipo; 404/410 apaga só a inscrição morta.
- **`/esquecer`:** JWT da conta de serviço (igual a `/aviso-pagamento`), corpo `{ projeto, uids }` (1 a 20). Apaga tudo o que o Worker guarda da pessoa e tira o uid da lista de coaches. Chamado pela Limpeza LGPD.


# Vídeos (#253, 26/11/2026)
Tipos novos: `video` (coach: "Execução para analisar", url `/#/execucoes`) e `orientacao` (aluno: "Orientação do coach · Chegou um vídeo com orientação. Ligue o som."). Disparados pelo próprio Worker no `/midia/concluir`, uma vez por vídeo. Contrato em `docs/plano-videos.md`.

---

# 3ª parte (01/12/2026): mais avisos das ações do aluno

Pedido do Victor: saber pelo push tudo de importante que o aluno faz no app.
- Novos tipos para o coach (`/avisar-coach`, liga/desliga em Conta): `iniciou` (começou o treino), `cardio` (registrou cardio do dia) e `checkin` (respondeu o check-in).
- Texto fixo, só com o nome: nunca as notas do check-in nem os minutos do cardio (dado de saúde fora do push).
- "Começou" e "concluiu" do mesmo aluno usam a mesma tag: o "concluiu" substitui o "começou" na tela do coach.
- Cardio e check-in avisam só depois que o Firestore aceitou a gravação. Presencial (o coach marca pelo aluno): o Worker ignora, como no "concluiu".

---

# 4ª parte (04/12/2026): atraso, pagamento confirmado e toque abre a tela certa

## Mensalidade
- O robô (`quaisAvisar`) avisa também **atraso de 1, 3 e 6 dias** (tipos `atraso-1`, `atraso-3`, `atraso-6`; o acesso só pausa no 7º dia, `CARENCIA_DIAS`). Só aluno `ativo`.
- Cada aviso de mensalidade leva `valor` (mensalidade, R$) e `venc` (AAAA-MM-DD de Brasília), opcionais. O Worker valida (`validarAvisos`): valor de R$ 0,01 a R$ 100.000, data real, e só nos tipos de mensalidade (nos outros, 400). Robô antigo, sem os dois campos, segue valendo: o texto sai sem valor e data. Exemplo: "R$ 150,00 · venceu 12/10. Toque para pagar."
- Todos usam a tag `mensalidade` (o aviso novo substitui o antigo na tela) e o botão "Vencimento da mensalidade" em Conta.
- **Pagamento confirmado** (tipo `pagamento-confirmado`, novo botão em Conta): ao confirmar o pagamento, o app do coach chama `POST /pagamento-confirmado` `{ alunoId }` depois que o Firestore aceitou a gravação. Mesma barreira do `/treino-pronto` (o Worker lê o perfil do aluno com o token de quem chama, então só o coach dele passa; 3 avisos por 10 min por aluno). O novo vencimento no texto vem do perfil lido pelo Worker, não do pedido. Resposta `{ ok: true, enviado }`.

## Toque abre a tela certa (todas as URLs têm `#`)
| Aviso | Abre |
|---|---|
| mensalidade (vence e atraso) | `/#/?pagar=1`: Início abre o Pix e limpa o parâmetro |
| pagamento confirmado | `/#/` (Início, com o novo vencimento) |
| treino pronto, lembrete do treino | `/#/treino` |
| coach: começou, concluiu, anotou | `/#/meso/<mesoId>/semana/<n>` (sessões e anotações); sem meso, `/#/aluno/<uid>` |
| coach: cardio, check-in | `/#/aluno/<uid>/registros` |
| coach: "Já paguei" | `/#/alunos?aluno=<uid>`: abre e rola até a linha do aluno |
| coach: agenda (avaliação, desmarcou, reposição, remarcou) | `/#/agenda` |
| coach: vídeo | `/#/execucoes` |
- `useRota` agora devolve só o caminho; a consulta fica em `useConsulta` (`src/rota.ts`). Assim `/#/?pagar=1` ainda é o Início.
- O `uid` na URL passa por `uidOk` (letras, números, `_`, `-`) e por `encodeURIComponent`.
- **Texto do coach com treino:** `/avisar-coach` aceita `treino` e `semana` (inteiros de 1 a 99; os dois ou nenhum, senão ignora). Textos: "Ana concluiu o Treino 2 · S3.", "Ana começou o Treino 2 · S3.", "Ana escreveu uma anotação no Treino 2 · S3.". Sem os números, o texto antigo. Mensagens em `push/src/mensagens.ts`.

---

# 5ª parte (05/12/2026): tarefas do aluno

Pedido do Victor: push para o aluno fazer as tarefas do app. Público: aluno `ativo`, em dia, sem presencial. Uma chave em Conta desliga as 4: "Lembretes de tarefas" (tipo `tarefas`, tag `tarefa`). Nenhum dado de saúde no texto, nenhuma regra nova do Firestore, nenhum segredo novo.

| Tarefa | Quem recebe | Quando | Abre |
|---|---|---|---|
| Anamnese (`anamnese`) | Nunca respondeu, ou ciclo terminou há até 30 dias e a última resposta é de antes dos 7 dias finais (igual a `precisaAtualizar`) | 10h12, a cada 3 dias até responder | `/#/anamnese` |
| Pesquisa (`pesquisa`) | 1 vez a cada 30 dias; pula quem enviou "Sua opinião" com nome nos últimos 30 dias e quem recebe a anamnese no dia | 10h12 | `/#/feedback` |
| Cardio (`cardio-hoje`) | Registrou cardio nos 14 dias anteriores e ainda não registrou hoje | 19h02 | `/#/` (cartão do cardio) |
| Check-in | Concluiu um treino sem check-in nas 4 h anteriores | ~30 min depois de concluir | `/#/treino/<mesoId>/<semana>/<treino>?checkin=1` (resumo com o check-in, mesmo se pulado) |

- **Dia do aluno sem guardar nada:** `vezDoAluno(uid, dia, período)` (hash do uid) escolhe em qual dos 3 (anamnese) ou 30 dias (pesquisa) o aluno recebe.
- **Robô** (`tools/avisos-pagamento.mjs`, `quaisTarefas`): nas rodadas agendadas do lembrete, depois dele, entrega ao Worker a lista do mesmo dia (`quando` = 10h12 e 19h02; nunca minuto múltiplo de 5, para não trocar os lotes das faixas do "antes do treino"). Lê só `anamneses.alunoId/em`, `feedbacks.alunoId/em` e `cardios.alunoId/dia`. Teste manual: workflow "Avisos de mensalidade", `modo: tarefas` (envia na hora).
- **Worker:** `/aviso-pagamento` aceita `anamnese`, `pesquisa` e `cardio-hoje` (sem `valor`/`venc`). `/avisar-coach` grava `cardioEm` e `checkinEm` na instância do aluno; no disparo, o cardio é pulado se `cardioEm` é de hoje (Brasília).
- **Check-in:** no `concluiu` (com `mesoId`), o Worker agenda o aviso para +30 min na instância `__tarefas:<projeto>` (separada da `__agenda`, para o `limparDia` do robô não apagar). No disparo, pula se `checkinEm` >= conclusão − 4 h. No máximo 1 por aluno a cada 10 min.
- **LGPD:** `esquecer` já apaga `cardioEm`/`checkinEm` (`deleteAll`). O lote do check-in guarda o uid por ~30 min.

## Limites
- A lista do robô sai na véspera: quem responde a anamnese de manhã antes das 10h12 ainda pode receber 1 aviso.
- Quem envia a pesquisa **anônima** continua recebendo 1 vez por mês (não há como saber quem foi).
- Sem internet ao registrar cardio ou check-in, o aviso pode chegar mesmo assim.
- O 1º aviso de anamnese pode levar até 3 dias.
