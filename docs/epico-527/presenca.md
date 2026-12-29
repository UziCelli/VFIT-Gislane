# Presença por ocorrência · contrato (#546, Entrega 1)

[Índice](README.md) · [Ocorrência](contexto.md#atendimento) · relação com #532, #502, #498 · **Proposto, não implementado.** O app não grava presença; nenhuma regra, coleção ou dado real foi criado. Prova em [`tests/poc-presenca/`](../../tests/poc-presenca/presenca.test.ts) (só emulador, sem custo).

**Recomendação:** coleção lógica nova `presencas`, um documento por aula e por aluno. Nenhuma estrutura existente serve. Ativar só depois de revisão Astra e do aval do dono.

## Princípios

- Só o coach confirma, com 2º fator (o mesmo `isCoach()`). Ato explícito.
- Confirmação **pós-aula** (decisão do dono, 28/12/2026): a regra só aceita depois do fim (`fimEm`, hora do servidor). O relógio é condição, nunca prova. Sem documento = **pendente**, inclusive o passado anterior ao recurso (nada é reclassificado).
- Não altera crédito, pacote, saldo, cobrança nem treino. Falta continua em `desmarcacoes`. Abrir treino não confirma.
- Marca: cada marca é um projeto Firebase separado (`deploy.yml:73` e `:119`); não há campo de marca nem leitura cruzada.

## Comparação

| Opção | Por que falha |
| --- | --- |
| Tipo novo em `desmarcacoes` | O app antigo ignora tipo desconhecido (`reposicoes.ts:45,51`), acha o `n` livre (`:70-73`) e tenta gravar por cima: recusado (`firestore.rules:878`), travando falta/desmarcação. Gasta a faixa de `n`. O aluno lê e apaga parte da coleção (`:874,:881`). Mistura presença com desmarcação (vetado) |
| Campo em `remarcacoes`/`reposicoes` | A aula fixa comum não tem documento. Regras de campos fechados (`:754,:774`), sem update; o aluno apaga (`:790`) e o coach apaga ao remarcar de novo (`acoes.ts:179`): histórico some |
| Mapa em `agenda/{aluno}` | `salvarFixos` regrava o documento sem merge (`acoes.ts:143`): app antigo apaga tudo ao trocar horários. Campos fechados (`rules:723`); gravar exige novo `atualizadoEm` (`:727`), que corta o passado da agenda (`agendaCoach.ts:96`). Cresce até 1 MiB |
| Campo em `registros` | O id é meso/semana/treino (`rules:478`), não a aula. Aluno sem treino não tem registro. Presença passaria a depender de treino |
| **Coleção `presencas`** | Custa: publicar regra nas duas marcas, ajustar exclusão e migração, leituras novas. App antigo não a conhece e não a estraga (exceções abaixo) |

## Identidade

Id: `{alunoId}_{fixa|reposicao}_{ms da origem}`. **Nunca** o `{aluno}_{AAAA-MM}_{n}`: `n` é reaproveitado depois de apagar (`reposicoes.ts:70-73`; caso no teste).

| Caso | Chave e comportamento |
| --- | --- |
| Aula fixa | origem = o instante dela |
| Remarcada (1 ou 2 vezes) | origem = `deEm`, o horário fixo (`agendaCoach.ts:78`); a mesma presença |
| Voltou ao horário original | mesma chave |
| Reposição | `reposicao` + `desmarcacao.em` (a aula perdida). Apagar e recriar a reposição não muda a chave. Sem desmarcação, não confirmar |
| Fixa e reposição da mesma origem | chaves distintas; se as duas existirem, a tela mostra a contradição |
| Duas desmarcações da mesma origem (a regra atual permite) | uma presença só; o segundo horário aparece como conflito |
| Dupla | um documento por aluno |
| Duas aulas no dia | origens distintas |
| Fixos trocados depois | o documento guarda os fatos; a Agenda lista a presença mesmo sem linha correspondente (como `agendaCoach.ts:98`) |

Campos: `alunoId, especie, origemEm, inicioEm, fimEm, reposicaoId` (só referência; `null` na fixa), `estado` (`presente`|`anulada`), `criadaEm/Por`, `atualizadaEm/Por`, `historico`. Treino ligado fica **fora** da Entrega 1.

A regra confere o formato, não se a aula existe na agenda: exigir isso recusaria confirmação legítima feita depois de a agenda mudar, inclusive a que ficou offline.

## Idempotência e offline

Repetir um `setDoc` é `update`, e a regra recusa (preserva a primeira). A função de escrita lê o documento depois da recusa e devolve `ja-confirmada`, `anulada` ou `conflito` (outro início ou fim). Provado: duplo toque, resposta perdida, dois aparelhos, reconexão, reenvio após anulação.

- Offline a tela mostra "aguardando internet" enquanto `hasPendingWrites`, nunca "salvo".
- Se o app fechar antes de sincronizar, a recusa de um reenvio só devolve o cache ao que está no servidor.
- Relógio do aparelho adiantado: a regra recusa até a hora do servidor; mostrar o erro.

## Correção e conflito

| Formato | Prós | Contras |
| --- | --- | --- |
| **Estado atual + `historico` no documento** | a regra confere que a entrada nova é a versão anterior exata, com hora do servidor; 1 leitura | limite de tamanho (teto técnico proposto: 10 correções) |
| Subdocumento por evento | sem teto | mais leituras e gravações; exclusão LGPD precisa varrer subcoleções |

Correção só com internet (transação). Quem estava com versão velha é recusado ou relê: nenhum evento some. Nada é apagado; "desfazer" é `anulada`. Correção não muda os fatos da aula.

**Falta e presença na mesma aula** (ou desmarcada/cancelada e presença): mostrar "Conferir: faltou e presente", com as duas ações ("Tirar a falta", "Anular presença"). O app não escolhe.

## Quem lê

| Opção | Efeito |
| --- | --- |
| **Só o coach (recomendado)** | menor acesso; nenhuma tela do aluno precisa na Entrega 1. Cópia dos dados sai pelo pedido ao responsável |
| Aluno lê a própria | exige regra com `alunoId`, tela e decisão sobre mostrar correções |

## Nada lê presença

`situacaoPacote` (`aulas.ts:301-305`) conta por horário; saldo (`reposicoes.ts:93`) só por desmarcações e reposições; não há `presencas` em `src/`, `push/`, `conector/` ou `tools/`. Teste: pacote 8 continua 8 e o perfil não muda. Passar a descontar por presença seria outra decisão.

## LGPD, app antigo e leituras

- Confirmação guardada offline e sincronizada durante ou depois da exclusão é recusada: a regra exige perfil existente e sem pedido em `exclusoes` (provado).
- Presença **nova** em perfil antigo com `migradoPara` é recusada, mesmo com o perfil ainda existindo: a fila atrasada ficaria fora do lote de migração. A cópia da migração continua passando (provado). O que foi recusado não é reenviado sozinho: a tela precisa avisar e o coach confirma no perfil novo.
- Exclusão: incluir `presencas` em `apagarAluno` (`acoes.ts:514`) e `tools/limpeza-lgpd.mjs`. App antigo apagando aluno deixa o pedido em `exclusoes`; o workflow atualizado completa. A regra só permite apagar com esse pedido.
- Exportação: não há botão no app (cópia é pedida ao responsável); incluir a coleção no procedimento e citar a presença na Política.
- **Migração presencial → app** (`acoes.ts:361`): o id contém o uid, então é copiar e apagar no mesmo lote (provado). **Risco:** um app antigo migra sem a presença e apaga o perfil antigo; ela fica órfã, fora da exclusão pelo uid novo. Mitigar antes de ativar (ver checklist).
- A migração também não leva `agenda`, `remarcacoes`, `desmarcacoes` e `reposicoes`. A tela só oferece "Horários das aulas" a quem não é presencial (`Alunos.tsx:361`); reconferir se isso mudar.
- Leituras: Agenda consulta `inicioEm` dentro do período visível (índice automático; `firestore.indexes.json` não muda). Cobra 1 leitura por documento devolvido, mínimo 1 por consulta; nunca a coleção inteira. Cada gravação soma as leituras das regras.

## Vínculo do presencial com a aula

`vinculoDaAula` (`src/lib/ocorrencia.ts`, puro). **Desligado:** nenhuma tela chama; zero leitura, listener ou armazenamento. Usa a identidade acima e a sugestão do #574. Não infere presença nem aula dada.

| Conceito | Vale como |
| --- | --- |
| `Snapshot` (`tipo: 'snapshot'`) | o que foi visto antes; nunca a aula atual |
| `Proposta` (`tipo: 'proposta'`) | calculada agora; só com todas as leituras `confirmada` |

Entrada: agenda (ou `null`), leitura, snapshot opcional, `alunoId`, `agora`, `encerrado`. Saída:

- `elegivel`: uma aula em andamento, sem sobreposição, e snapshot ausente ou da mesma origem e início.
- `escolher` (`opcoes`, `divergente`): `nao-confirmada` (cache ou pendente), `divergente`, `varias`, `nenhuma`.
- `abster`: `encerrado`, `carregando`, `erro`, `sem-agenda`, `nao-confirmada`, `sem-aula`, `sem-origem`.

Qualquer snapshot que não bata com a proposta de agora é `divergente` (outra aula, outro dia, cancelada, desmarcada, falta, remarcada ou só terminada): o coach reconcilia. De outro aluno ou malformado é ignorado. `encerrado` é informado por quem chama; com ele nada recria o vínculo.

Duração que não seja número inteiro de 30 a 180 (o limite de `config/horarios`) não é convertida: agenda assim abstém; snapshot assim é ignorado.

### Da leitura da tela à entrada (pronto, desligado)

`src/lib/ocorrenciaDaTela.ts`, puro; nenhuma tela chama.

- `estadoDaLeitura`: junta todas as consultas. Erro > carregando > pendente > cache > confirmada. Consulta ausente ou lista vazia nunca é confirmada.
- `entradaDoVinculo`: alunos, planos, fixos, remarcações, desmarcações, reposições, avaliações e `config/horarios`, cada um com dados e estado, ou `undefined` (consulta não iniciada). A duração é a do documento; ausente ou inválida, o vínculo abstém (sem o padrão de 60).
- Prova sintética dos documentos ao vínculo em `ocorrenciaDaTela.test.ts`.

O que a tela ainda **não** passa:

- Cache e pendente dos alunos: `Inicio.tsx:186` entrega a `AgendaHoje` só `carregando` e `erro`.
- Estado de planos: `Agenda.tsx:50` usa só `usePlanos().dados` (`AgendaHoje.tsx:25` tem o estado inteiro).
- Duração real: `useAgenda.ts:22` e `aulas.ts:72` trocam duração inválida por 60, e `AgendaHoje.tsx:30` e `Agenda.tsx:75` fazem o mesmo com documento ausente. A tela precisa passar o documento cru de `config/horarios`.
- Consulta não iniciada: `useLista(null)` e `useDoc(null)` saem sem carregando, cache nem erro (`hooks.ts:54` e `:36`), iguais a confirmada. Entra como `undefined`.
- Consulta que mudou: nesse render `carregando` ainda não subiu (só no efeito, `hooks.ts:55` e `:37`). Cada leitura leva a `chave` que a produziu; diferente da esperada, ou ausente, é `carregando`. A tela precisa fornecer essas chaves.

### Antes de ligar

Nada disto existe ainda. Cada item precisa de teste.

- [ ] **Consumidor real**, com consultas por janela de datas e custo de leituras medido.
- [ ] **Revalidar no servidor, dentro da transação** que grava o vínculo: a aula existe, não foi cancelada, desmarcada nem remarcada, é do mesmo aluno e do mesmo coach (hoje a agenda não tem campo de coach) e é a mesma versão que foi lida (a agenda não tem número de versão: **a decidir** como comparar).
- [ ] **Janela e fuso:** elegível só do início até início + duração, hora do servidor, dia de São Paulo. Margem antes ou depois: **a decidir** (hoje: nenhuma).
- [ ] **Leitura do servidor:** nunca decidir com cache incompleto ou gravação pendente; sem internet, o coach escolhe e nada é gravado como confirmado.
- [ ] **Idempotência:** repetir o mesmo vínculo (toque duplo, reenvio, dois aparelhos) não duplica nem sobrescreve.
- [ ] **Aula cancelada ou remarcada depois do vínculo:** **a decidir** (manter, avisar ou desfazer). Nada muda sozinho.
- [ ] **Onde guardar o vínculo e quem o vê:** **a decidir** (a presença da Entrega 1 deixa o treino ligado de fora).
- [ ] **Regras e testes nas duas marcas**, no emulador, antes de qualquer escritor.
- [ ] **Limpeza do snapshot** no logout, na troca de usuário e ao encerrar.
- [ ] **Voltar atrás:** ligar por chave desligada por padrão; desligar para de gravar. O que fazer com vínculos já gravados: **a decidir**.

## Por que a fixture não é publicada

`firebase.json:3` aponta só `firestore.rules`; `deploy.yml:73` e `:119` publicam `hosting,firestore:rules,firestore:indexes`; o Hosting serve só `dist` (`firebase.json:19`). O teste entra no CI por `vitest.rules.config.ts:10` (`tests/**/*.test.ts`), com projeto `demo-poc-presenca`, sem trocar as regras dos demais; `npm test` não o inclui.

## Diffs PROPOSTA (não aplicados)

```diff
# PROPOSTA · firestore.rules
+ // funções de tests/poc-presenca/presenca.rules, de idPresenca até saiPorMigracao (inclui alunoExiste), sem alteração
+ match /presencas/{id} {
+   allow read: if isCoach();
+   allow create: if isCoach() && (presencaNova(request.resource.data, id) || copiaDeMigracao(request.resource.data, id));
+   allow update: if isCoach() && correcao();
+   allow delete: if isCoach()
+     && (exists(/databases/$(database)/documents/exclusoes/$(resource.data.alunoId)) || saiPorMigracao(id));
+ }
```

```ts
// PROPOSTA · src/lib/presenca.ts (novo): tipo, id e escrita = tests/poc-presenca/presenca.ts; acrescentar o conversor
export const lerPresenca = (id: string, d: unknown): Presenca | null => /* como lerDesmarcacao: malformado = null */
export const fatosDe = (c: Compromisso): Omit<FatosDaAula, 'reposicaoId' | 'especie'> | null => /* fixa: origem(c), c.inicio, duração de config/horarios */
// reposição: origemEm = desmarcação de id c.reposicaoId (.em); sem ela, null (botão desligado)
```

```diff
# PROPOSTA · telas (chave desligada: PRESENCA_ATIVA = false)
  Presencial.tsx (Membro, linha 265), aula definida (sugestão do #574 ou escolha manual) e já terminada:
+   [Confirmar presença]  -> confirmarPresenca(...)   // um aluno por toque
  Agenda.tsx (folhaDoCompromisso, linha 273), aula já terminada:
+   [Confirmar presença] | "Presença confirmada" [Anular] | "Anulada" [Marcar presente] | "Conferir: faltou e presente"
# PROPOSTA · exclusão e migração
  acoes.ts apagarAluno: + 'presencas' na lista · limpeza-lgpd.mjs: + refsDe('presencas', 'alunoId', uid)
  acoes.ts darAcessoAoApp: para cada presença, lote { set(novoId, {...d, alunoId: uid, migradaDe: id}); delete(antiga) }
```

## Ativação e volta

| Passo | Conferir | Rollback |
| --- | --- | --- |
| 0. Revisão Astra e aval do dono | contrato e POC | nada a desfazer |
| 1. Regra nas duas marcas | testes de regra; coleção vazia | publicar a regra anterior (dados ficam, inacessíveis ao app) |
| 2. Exclusão, migração e leitor | exclusão e migração no emulador; tela sem presença = pendente | reverter o app |
| 3. Escritor com chave desligada | build com a chave desligada | reverter o commit |
| 4. Teste físico, depois ligar | 2 aparelhos, avião, dupla, remarcada, reposição, correção | desligar a chave; registros permanecem |

## Falta antes do escritor

- [ ] **Visibilidade:** só o coach lê (proposta); decidir se o aluno vê e atualizar a Política.
- [ ] **Retroatividade:** decidir se e até quando se confirma aula antiga; a regra de hoje não limita. Nada em massa nem automático.
- [ ] **Migração e app antigo:** `darAcessoAoApp` copiar as presenças; um app antigo migra sem elas e apaga o perfil antigo (órfãs). Só liberar quando versões antigas não puderem migrar, ou com rotina que reconcilie.
- [ ] **Custo de leitura:** medir no emulador (consulta por período e `get` das regras em cada gravação).
- [ ] **Exportação e exclusão:** `apagarAluno` e `tools/limpeza-lgpd.mjs`; incluir no pedido de cópia dos dados.
- [ ] **Aparelhos nas duas marcas:** 2 aparelhos, modo avião e reconexão, com a regra publicada em cada projeto.
- [ ] Convivência com as regras do #544 revista.

Não provado aqui: telas, app antigo real, teste físico, custo medido, convivência com as regras do #544.

## Perguntas ao dono

1. O aluno vê a própria presença? **Recomendo:** não na Entrega 1.
2. O coach pode confirmar aulas antigas, de antes do recurso? **Recomendo:** sim, uma a uma; nada em massa nem automático.
