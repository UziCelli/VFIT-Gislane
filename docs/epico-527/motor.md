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
- **Sessão é um instante só:** séries da mesma sessão com `ordem` diferente são registro inconsistente (`TEMPO_DIVERGENTE`). O adaptador A3 deve mandar a mesma `ordem` em todas.

### Adaptador esperado (recorte A3, ainda não escrito)

Cada série entra como `SerieInterpretada`, de um aluno e um exercício:

| Leitura da máquina por série | `maquina` |
| --- | --- |
| `{maquina}` com máquina registrada | `{ chave, unidade }`: `chave` = `ref` + escala (unidade, polia, por lado) |
| `'legado'` | `'legado'` |
| `'desconhecida'` | `'desconhecida'` |
| `{maquina: null}` (sem máquina, sabido) | `'desconhecida'` até o dono decidir se peso livre compara |

Só `unidade: 'kg'` entra na conta; legado, desconhecida, nível ou unidade não reconhecida nunca viram kg, recorde ou referência. `modalidade` (lado e forma) e `esforco` (método, até a falha) vêm preenchidos: vazio não compara. Aquecimento, drop, polimento e isometria vêm em `motivoExclusao`. `chaveAparelho` e `aparelho` da proposta são da mesma máquina.
