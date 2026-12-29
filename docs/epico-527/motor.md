# Motor determinístico de progressão

[Índice](README.md) · [Referências](rm.md) · [Evidência](evidencia.md) · [Plano](plano.md) · **Ligado ao app: nada.** Há um módulo puro e desligado ([abaixo](#módulo-puro-desligado)).

## Fluxo

```mermaid
flowchart TD
  A[Série realizada com contexto da época] --> B[Identidade e comparabilidade]
  B --> C[Referência consolidada e candidata provisória]
  B --> J[Evolução e recordes elegíveis]
  C --> D[Fase, objetivo e estratégia]
  D --> E[Guardas: restrições, recuperação, elegibilidade]
  E --> F[Alternativas e volume previsto]
  F --> G[Proposta explicada ou abstenção]
  G --> H[Coach confirma, ajusta ou rejeita]
  H --> I[Prescrição futura versionada]
  I -. só depois de nova execução .-> A
```

A sugestão nunca vira execução. Uma decisão nova nunca reescreve uma decisão ou série passada. O corte de conhecimento considera quando foi executado e quando foi recebido (sincronização atrasada não muda o que já foi decidido).

## Fases, estratégias e autonomia — Decidido

- **Fases regulares:** progressão, manutenção e polimento. **Redução/retorno** é exceção para quem interrompeu.
- **Estratégias** (eixo separado): acúmulo de volume e intensificação de carga. Ambas cabem na progressão; intensificação também no polimento. Não inferir pela semana nem pela operação da tela.
- A política é **por aluno e fase**. Não exigir configuração por exercício; o exercício dá contexto e limites físicos.
- O motor **sugere** a estratégia. O coach confirma, ajusta ou rejeita. Nada é gravado automaticamente.
- Faltou contexto ou evidência: dizer o que falta e não sugerir.

**Proposto:** política versionada com fase, objetivo, estratégia, prioridade entre carga, repetições e volume, e condições de desempate. Política ausente ou ambígua → sem mudança automática. O app atual **não** guarda fase/objetivo do mesociclo; o objetivo geral da anamnese não os substitui.

## Ordem de precedência

1. Integridade, autorização e sessões protegidas.
2. Restrições, dor e limites físicos.
3. Orientação manual do coach, válida e compatível (não contorna o item 2).
4. Recuperação e elegibilidade.
5. Política de fase e objetivo.
6. Proposta: propor, manter, reduzir, calibrar ou indisponível, sempre com motivo.

## Hipertrofia na progressão — Decidido (23/12 09h22)

É critério de produto do Celli, **não** afirmação científica universal. Vale só quando há previsão de carga confiável em máquina/escala compatível. Volume previsto = soma de carga estimada × repetições × séries de trabalho, respeitando degraus reais.

```mermaid
flowchart TD
  G{Guardas globais: dor, restrição ou falta de dado essencial?}
  G -- "dor ou restrição" --> P[Encerrar: a guarda vence, sem aumento]
  G -- "falta dado essencial" --> X[Encerrar: abstenção, dizer o que falta]
  G -- "nenhuma" --> A{"1. Intensificar (mais carga, menos reps): preserva volume e passa nas guardas próprias?"}
  A -- sim --> OK[Propor esta alternativa ao coach]
  A -- não --> C{"2. Mais reps, carga recalculada: preserva volume e passa nas guardas próprias?"}
  C -- sim --> OK
  C -- não --> E{"3. Degrau de carga, mesmas séries e reps: preserva volume e passa nas guardas próprias?"}
  E -- sim --> OK
  E -- não --> M[4. Manter e explicar]
```

- **Guardas próprias** de cada alternativa: a carga existe como degrau na máquina, há evidência elegível para ela e cabe na faixa prescrita, no tempo e no esforço. Falhou em qualquer uma, **mesmo preservando volume** → testar a próxima.
- **Guardas globais** encerram o percurso em qualquer ponto; nenhuma alternativa as contorna.
- **Manter** = contexto válido, mas nenhuma alternativa passou. **Abstenção** = falta dado essencial para avaliar; não equivale a manter. Falta que atinge só uma alternativa apenas a elimina.

Exemplo sintético, base 3×10×50 = 1500 kg·rep:

| Alternativa | Volume previsto | Resultado |
| --- | --- | --- |
| 3×8×55 | 1320 (−12%) | rejeitar |
| 3×12×45 | 1620 (+8%) | avaliar tempo e esforço |
| 3×12×40 | 1440 (−4%) | rejeitar |
| 3×10×52,5 | 1575 (+5%) | só com degrau real e evidência elegível |

Os exemplos anteriores que aceitavam queda de volume na progressão para hipertrofia estão superados. Polimento pode reduzir de propósito.

**Carga incerta (08h18):** sem previsão confiável, usar séries e repetições (movimentos planejados) como referência provisória e não concluir nada em kg·rep. Desconhecido nunca vira zero.

## Outras fases — Proposto, sem algoritmo numérico

Força priorizaria desempenho específico e intensidade compatível; manutenção sustentaria estímulo e capacidade; polimento aceita redução planejada. Retorno não usa janela nem percentual arbitrário.

## Queda e recuperação — Decidido (09h25)

- Queda **isolada** (ex.: 10, 8, 7 reps onde vinha 3×10×50): **manter**.
- Queda que **persiste** em sessões comparáveis: **sugerir** redução ao coach.
- Não contam como queda: semana incompleta, polimento, troca de equipamento, carga reduzida de propósito, dado ausente.
- Dor, restrição, retorno de interrupção e check-in inválido têm guarda própria: não esperar repetir.

Quantas sessões, em que janela e quanto reduzir: **Pendente**. Sem isso, o motor observa e não propõe redução.

## Abstenção

Códigos ilustrativos, não schema aprovado: `SEM_IDENTIDADE`, `SEM_DEGRAU`, `RM_NAO_CONFIAVEL`, `PARAMETRO_INDEFINIDO:nome`, `PENDENTE_SYNC`, `VERSAO_VENCIDA`. "Manter" com contexto válido não é o mesmo que "não sei". RIR ausente não libera aumento que dependa dele.

## Esforço e RIR — Provisório (29/12)

Sem indicador de esforço comparável (hoje o RIR) não há **sugestão nova** de progressão. A prescrição atual continua e a saída diz o motivo. O treino não é bloqueado e anotar RIR segue opcional.

- **Séries que contam:** as de evidência da referência usada (provisória ou consolidada), as da consolidada e as da sessão mais recente da janela. Série excluída (drop, outro aparelho, digitação…) não conta.
- Falta RIR em **qualquer** uma, ou o valor é inválido: `FALTA:rir`. Nunca vale 0.
- Cada sessão tem um conjunto de valores de RIR (ex.: {0, 1, 2}; repetição e ordem não contam). Conjuntos diferentes entre as sessões: `ESFORCO_NAO_COMPARAVEL`. Menos reps com mais reserva **não** é chamado de queda.
- Nada converte RIR em reps: o 1RM estimado continua o mesmo. Recorde e referências para exibição não mudam (inclusive o campo `queda` de `referencias`, que não olha RIR).
- Dor, restrição e recuperação ruim vencem antes.

## Confirmação humana

A proposta leva entradas, evidências e versão. Ao confirmar, tudo é revalidado.

```mermaid
stateDiagram-v2
  [*] --> Previa
  Previa --> Revalidacao: aceitar ou editar
  Previa --> Rejeitada
  Previa --> Obsoleta: contexto mudou
  Obsoleta --> Revalidacao
  Revalidacao --> Confirmada: válida e autorizada
  Revalidacao --> Previa: proposta mudou
  Revalidacao --> Abstencao: evidência insuficiente ou conflito
  Confirmada --> Obsoleta: mudou antes da execução
```

Repetir o mesmo pedido não duplica. Conflito preserva a evidência e abstém.

## Execução e offline — Proposto

- Onde o motor roda está **em avaliação** (esforço, custo, latência e compatibilidade). Nada foi contratado ou alterado.
- Onde quer que rode: acesso autorizado, versão conhecida, revalidação ao confirmar e repetição sem duplicar.
- **Offline:** registrar treino normalmente e mostrar a última prescrição confirmada com data. Sem proposta nem confirmação nova. O motor indisponível não trava o treino.

## Módulo puro (desligado)

[`referencia.ts`](../../src/engine/referencia.ts) e [`progressaoHipertrofia.ts`](../../src/engine/progressaoHipertrofia.ts). Nenhuma tela ou gravação importa. Entrada inválida vira abstenção com o motivo, sem exceção.

- **Parâmetros sem valor padrão** (ausente ou inválido → nenhuma referência nem proposta): `versao`, `sessoesParaConsolidar`, `janelaSemanas`, `tolerancia`, `saltoMaximo`.
- **Consolidada:** maior nível que N sessões alcançaram dentro de uma mesma janela, em qualquer época. O tempo não apaga nem rebaixa; sem N sessões na janela atual, `estado = sem_confirmacao_na_janela` e não há proposta (salvo provisória). O motor não reduz sozinho.
- **Salto** acima de `saltoMaximo` sobre o já visto: não vira recorde nem referência até outra sessão da janela repetir (`SALTO_A_CONFIRMAR`). Limite: o primeiro registro do histórico não tem com o que comparar.
- **Processamento** (não é critério de treino): reps param na tabela de RM; no máximo 10.000 degraus (`ESCALA_FINA_DEMAIS`); incremento mínimo de 0,001 kg.
- **Resultado calculado** precisa ser finito e maior que zero; senão a série ou sessão fica de fora com o motivo e, sem outra evidência, o motor abstém. Acima de 2^53 gramas a conta perde precisão: carga (`SEM_CARGA`), base e escala são recusadas.
- **Sessão é um instante só:** séries da mesma sessão com `ordem` diferente são registro inconsistente (`TEMPO_DIVERGENTE`). O adaptador A3 manda a mesma `ordem` em todas.

### Adaptador (recorte A3, escrito e desligado)

[`seriesInterpretadas.ts`](../../src/lib/seriesInterpretadas.ts): meso + **todos** os registros do meso, de um aluno e um exercício → `{ series, fora }`. Só o consumidor abaixo, também desligado, importa (há teste de guarda).

| Campo | Regra |
| --- | --- |
| `maquina` | por série (`aparelhoDaSerie`). `chave` = `chaveMaquina`: ref, unidade, polia, por lado, degraus, limites, plaquinhas, níveis e kg por nível (o rótulo não). `{maquina: null}` e valor que não confere = `'desconhecida'`; sem cópia = `'legado'` |
| `sessao` / `ordem` | `meso|semana-treino`; semanas de calendário de São Paulo ÷ 7, únicas entre mesos (`instanteDe` para o `corte`). Vale o **maior** entre o planejado (início da semana na cópia + (treino − 1) / frequência) e o dia do `realizadoEm` |
| `modalidade` | `total` ou `por_lado` + `\|bilateral`, `unilateral` ou `alternado`. Em 2 lados, `kg` é o de **cada lado**, só quando iguais |
| `esforco` | métodos ativos que cobrem a série (unidos por `+`) ou `tradicional` |
| `rir` | o informado (0 a 3; 3 = 3 ou mais). Sem valor válido o campo não existe e sai `lacunas: ['RIR_AUSENTE']` |
| `comprovada` | carga anotada maior que zero e reps feitas anotadas na própria série |
| `motivoExclusao` | `TREINO_NAO_CONCLUIDO`, `CONTEXTO_DEDUZIDO`, `HISTORICO_INCERTO`, `SEM_COPIA_DA_PRESCRICAO`, `DROP`, `SERIE_FORA_DA_PRESCRICAO`, `POLIMENTO`, `REDUCAO_PLANEJADA` (semanas da redução e da volta gradual, em qualquer exercício do meso), `SEMANA_DE_VOLTA`, `ISOMETRIA`, `PESO_DO_CORPO`, `MINI_SERIES` (Rest-pause, Clusterset), `CARGA_INVALIDA`, `LADO_NAO_INFORMADO`, `LADOS_DIFERENTES`, `FORMA_DESCONHECIDA`, `SEM_REPS_FEITAS` |
| `fora` (sem número ou sem posição) | `SEM_CARGA`, `CARGA_INVALIDA`, `PESO_DO_CORPO`, `SEM_DATA_DE_EXECUCAO`, `POSICAO_INVALIDA`, `DATA_INVALIDA`, `SLOT_FORA_DA_PRESCRICAO`, `REGISTRO_DUPLICADO`, `MESO_DUPLICADO`, `ENTRADA_MALFORMADA` |

Mesmo exercício em dois slots do treino: **uma** sessão; cada série uma vez, com a máquina e o método do slot dela.

**Limites:** exercício fora do catálogo e sem resumo não compara (forma desconhecida); 2 lados, forma e peso do corpo usam o catálogo atual quando a cópia não diz; anotação num slot que não aparece em lugar nenhum do meso não é ligada ao exercício; volta de interrupção **entre** mesos (semana 1) não é detectada; `frequencia` mudada depois desloca a posição dentro da semana; redução feita à mão (sem receita, ou com a receita apagada por edição) não é reconhecida.

**Pendente (dono):** política definitiva de RIR (a de cima é provisória); se `{maquina: null}` (peso livre) compara; exercício de texto livre.

### Consumidor (escrito e desligado)

[`propostaDoExercicio.ts`](../../src/lib/propostaDoExercicio.ts): mesos + registros de um aluno, alvo (`mesoId`, semana, treino, `slotId`), `agora`, leitura confirmada, contexto do coach e política → `{ alvo, proposta, base, versoes, series, excluidas, fora }`. Só a folha **Prévia do motor** (semana do aluno, coach) importa, atrás de `VITE_MOTOR_PREVIA=1` (há teste de guarda); nenhuma marca, workflow ou `.env` liga. Não grava nada. A folha usa só a [política do piloto](#política-do-piloto).

- **Do app:** exercício, séries e reps (só quando iguais em todas), aparelho e chave, modalidade, esforço (métodos) e o histórico (adaptador).
- **Do coach, sem padrão:** fase, objetivo, estratégia, dor, restrição, recuperação, faixa, `repsReservaMin`, `repsMaxNoTempo` e `kgBase`. O que faltar vira `FALTA:…` no motor.
- **Protegida ou não comparável** (só abstenção, nesta ordem): `LEITURA_NAO_CONFIRMADA`, `SESSAO_CONCLUIDA`, `SESSAO_AJUSTADA_NO_PRESENCIAL`, `SESSAO_INICIADA`, `SESSAO_PASSADA`, `ALVO_NAO_ENCONTRADO`. Depois da guarda de dor, restrição e recuperação: `ALVO_ISOMETRICO` (alvo em segundos; sem `base` na saída e os segundos não vão ao motor), `POLIMENTO`, `REDUCAO_PLANEJADA`, `SEMANA_DE_VOLTA`, `ESFORCO_MISTO_NA_SESSAO`.
- O corte inclui o que foi feito hoje. Sessão passada = semana encerrada ou, com dias marcados, data anterior a hoje.

**Gate para ligar — o app ainda não guarda:**

- fase, objetivo e estratégia do ciclo;
- faixa de reps e reserva mínima (`repsReservaMin`);
- dor, restrição e recuperação por exercício;
- **carga prescrita** (`kgBase`): a prescrição não tem kg, e a dica do coach é só texto;
- **maior nº de reps que cabe no tempo** (`repsMaxNoTempo`): o motor não tem essa função;
- os números da política para uso além do piloto.

**Separar em outra PR:** guardar fase, objetivo e demais dados do coach (muda o modelo de dados).

**Backlog (não implementar agora):**

- Calculadora do aluno ligada à proposta.
- Feedback curto depois da série.
- Ranking por maior volume.
- Regra de progressão para força.

## Política do piloto

[`politicaPiloto.ts`](../../src/engine/politicaPiloto.ts), versão `piloto-coach-hipertrofia-v1`, aprovada em 29/12 (#527): só o coach, só leitura, desligada (`VITE_MOTOR_PREVIA`). Nada se aplica sozinho. São **escolhas conservadoras de piloto, não verdade fisiológica**; rever com evidência e mudar a versão.

- **2 sessões distintas** e só a referência **consolidada vigente**; a provisória (uma sessão) não governa.
- **Janela de 28 dias:** hoje e os 27 dias antes.
- **Tolerância 0%** sobre o RM estimado: última sessão abaixo da consolidada → manter.
- **Salto 0% sobre o pico de RM estimado:** pico novo só vale depois de repetido em outra sessão. Não é teto da carga proposta (pode vir mais kg com menos reps).
- **RIR** 0, 1, 2 ou 3 ("3 ou mais", categoria). Ausente não é 0; valores diferentes entre sessões não se comparam.
- **Cobertura:** a tela lê só o ciclo atual e o anterior. Qualquer outro ciclo já iniciado, ou sem data legível, dá `HISTORICO_NAO_COBRE_JANELA`; só o que começa no futuro é dispensado. **Consequência:** aluno com 3 ou mais ciclos iniciados não recebe proposta no piloto.
- **Instante real:** treino concluído com horário depois de agora (mesmo hoje) não é evidência (`APOS_CORTE`).
- **Histórico incompleto:** registro ou ciclo que o adaptador não lê por inteiro dá `HISTORICO_INCOMPLETO`; só `SEM_CARGA` e `PESO_DO_CORPO` ficam apenas visíveis.

**Limites:** as propostas serão poucas de propósito.
