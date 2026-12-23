# Motor determinístico de progressão

[Índice](README.md) · [Referências](rm.md) · [Evidência](evidencia.md) · [Plano](plano.md) · **Nada aqui está implementado.**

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
  A[Intensificar: mais carga, menos reps] --> B{Volume previsto cai?}
  B -- não --> OK[Propor, se passar nas guardas]
  B -- sim --> C[Testar mais reps, com carga recalculada para o novo alvo]
  C --> D{Cabe na faixa, tempo e esforço, sem cair?}
  D -- sim --> OK
  D -- não --> E[Manter séries e reps, testar um degrau plausível de carga]
  E --> F{Degrau existe, é elegível e não reduz o volume?}
  F -- sim --> OK
  F -- não --> M[Manter e explicar]
```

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

## Confirmação do coach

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

## Motor protegido no servidor

**Decidido (23/12 08h00):** desenhar um motor modular preparado para rodar no servidor, mantendo a PWA e o registro offline. Antes de escolher o backend, avaliar esforço, autenticação, latência, custo e compatibilidade.

**Proposto:** Worker dedicado e leve na mesma conta Cloudflare, sem mover interface, execução, Firestore ou outros Workers. Rotas de sugestão e de decisão, só para o coach.

- Validar token Firebase, App Check, marca, papel, aluno e MFA quando exigido. O servidor lê o contexto; não aceita papel ou carga "automática" vindos do cliente. Ajuste manual é comando explícito, revalidado.
- Resposta traz proposta, motivo, versão e corte, sem regras nem pesos. Logs mínimos e limite de consultas.
- Reaproveitar só utilidades auditadas (ex.: [`push/src/jwt.ts`](../../push/src/jwt.ts)); não copiar privilégios de administração do conector.
- **Offline:** registrar treino normalmente e mostrar a última prescrição confirmada com data. Sem proposta nem confirmação nova. O motor indisponível não trava o treino.

**Limite:** servidor reduz a exposição do código, mas não impede inferência por consultas. Não prometer sigilo total. Nenhuma infraestrutura foi contratada ou alterada.
