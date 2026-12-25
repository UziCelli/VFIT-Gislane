# Referências de força por exercício e máquina · #529

[Índice](README.md) · [Motor](motor.md) · [Estimativa existente](../estimativa-rm.md) · [Sugestão atual](../sugestao-carga.md) · [Escalas](carga.md)

## Problema — ainda na `main`

A sugestão segue o último registro **série a série**. Se o aluno testou cargas diferentes na S1–S4, o app volta a sugerir cargas diferentes em quatro séries iguais. A estimativa pessoal de 1RM já existe, mas não gera uma base única. O registro está certo; o que muda é a política de sugestão.

## Três referências, nunca misturadas — Decidido

| Referência | O que é | Para que serve |
| --- | --- | --- |
| **Consolidada** | Base estável, confirmada por sessões comparáveis | Sugestão normal |
| **Provisória** | Evidência nova e superior, ainda não confirmada | Proposta explicada para a próxima sessão |
| **Recorde** | Melhor marca válida | Exibição. Sozinho não governa a progressão |

Última execução continua visível à parte, identificada como tal.

**Exemplo (09h18):** habitual 50 kg × 10; hoje 55 × 10 com o mesmo esforço. Sugerir 55 na próxima, **sem** consolidar. Se as próximas não confirmarem, reavaliar sem apagar o realizado nem inflar a base.

```mermaid
flowchart LR
  A[Séries elegíveis até o corte] --> C[Consolidada]
  A --> P[Provisória]
  A --> R[Recorde]
  P -- confirmada por sessões comparáveis --> C
  P -- não confirmada --> C
```

Na segunda seta a base consolidada fica como estava. Quantas sessões confirmam, em qual janela e com qual tolerância: **Pendente**.

## Regra das séries equivalentes — Decidido

Mesmo aluno, exercício, máquina, escala, lado, forma de execução, meta e esforço → **mesma sugestão** em todas as séries. A ordem da série não muda a base. Diferença só com motivo visível: pirâmide, esforço, método, redução/polimento ou orientação do coach.

## Construção da sugestão — Proposto

1. Recuperar apenas séries compatíveis e anteriores. Excluir aquecimento, registro incerto, isometria, peso corporal sem regra própria, drops e polimento.
2. Fixar a referência no início da sessão. Se a meta mudar, recalcular a partir dela.
3. Usar o modelo pessoal e a curva carga–repetições existentes. Não assumir fórmula única, média ou máximo sem validação, nem extrapolar a faixa validada.
4. Aplicar guardas e escolher um degrau real sem passar do teto. Sem degrau seguro, pedir ajuste.
5. Orientação manual compatível do coach prevalece.

RIR é relato contextual: "3+" não é número exato e ausência não é zero.

## Poucos dados

Um registro elegível → estimativa identificada como provisória. Nenhuma base compatível → calibrar. Nível sem equivalência → acompanhar nível e repetições, sem 1RM em kg. Máquina trocada → outra referência; voltar à anterior recupera a dela. Histórico sem identidade ou escala confiável não vira kg.

## Código existente a reaproveitar

[`src/engine/rm.ts`](../../src/engine/rm.ts), [`src/engine/rmPessoal.ts`](../../src/engine/rmPessoal.ts), [`src/lib/rmPessoal.ts`](../../src/lib/rmPessoal.ts), [`src/lib/rmEvolucao.ts`](../../src/lib/rmEvolucao.ts) e [`src/lib/treino.ts`](../../src/lib/treino.ts). O histórico antigo admite inferências (meta no lugar de reps realizadas, nome igual, máquina não definida) que o desenho novo **não** herda.
