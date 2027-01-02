# Prescrição e gestão integradas da VFitCoach

[Épico #527](https://github.com/UziCelli/VFIT-Gislane/issues/527) · **Desenho, não funcionalidade.** Atualizado em 24/12/2026 sobre a `main` [`9701327`](https://github.com/UziCelli/VFIT-Gislane/commit/9701327f3787cfcde9e01df3288c17e4c58c4078).

**Objetivo** — Ao abrir o treino, aluno e coach entendem qual carga foi sugerida, para qual exercício e equipamento, e com base em qual evidência. O que foi feito continua interpretável depois de trocar de academia, máquina ou plano.

**Direção** — Motor **determinístico**: mesmas entradas e versões dão a mesma saída e justificativa. Sem rede treinada, LLM ou probabilidade. A pesquisa [#427](aprendizado.md) foi encerrada como não planejada.

## Como ler as marcações

| Marca | Significado |
| --- | --- |
| **Publicado** | Está na `main` e foi ao ar. Pode ser só parte da issue |
| **Decidido** | Decisão de produto do Celli, ainda sem código |
| **Proposto** | Desenho ou hipótese a validar |
| **Pendente** | Falta decidir, implementar ou validar |

Onde um esboço antigo divergir das decisões ou do parecer de 23/12 (Astra, desenho; Opus, técnica), vale 23/12. Tudo nesta pasta é **Proposto** salvo marca diferente.

## Situação em 24/12

Retrato daquela data. Depois dela, a candidata recebeu recortes do motor **desligados**: a situação atual está em [estado-sessao.md](../estado-sessao.md).

| Item | Estado |
| --- | --- |
| [#550](https://github.com/UziCelli/VFIT-Gislane/pull/550) · volume estimado de máquinas em nível | **Publicado** |
| [#561](https://github.com/UziCelli/VFIT-Gislane/pull/561) · setas e dicas em nível | **Publicado**, falta uso real |
| [#562](https://github.com/UziCelli/VFIT-Gislane/pull/562) · nível, lb e limite da máquina iguais nas telas | **Publicado**, parte de #528; falta uso real |
| [#560](https://github.com/UziCelli/VFIT-Gislane/pull/560) · vários vínculos de academia, principal opcional | **Publicado**, parte de #530 |
| [#548](https://github.com/UziCelli/VFIT-Gislane/pull/548) · calculadora só para o coach | **Publicado** |
| [#538](https://github.com/UziCelli/VFIT-Gislane/pull/538) e [#540](https://github.com/UziCelli/VFIT-Gislane/pull/540) · Evolução e foco de carga | **Publicado** |
| [#557](https://github.com/UziCelli/VFIT-Gislane/pull/557) · avaliações marcadas no Início | **Publicado**, parte de #500 |
| [#544](https://github.com/UziCelli/VFIT-Gislane/pull/544) · trava de reposição | **Pendente.** Rascunho bloqueado: garantia ainda não demonstrada para todas as versões e registros. Não integrar |
| [#555](https://github.com/UziCelli/VFIT-Gislane/pull/555) · prazos de vídeo | **Pendente.** Rascunho. Não ativar expiração |
| Motor, referências de força, aquecimento | **Decidido em parte**, sem código |

## Como as partes se encontram

```mermaid
flowchart TD
  A[Aluno e academia efetiva] --> S[Sessão]
  H[Plano e agenda] --> S
  G[Localização opcional] -. sugestão .-> S
  S --> M[Exercício, máquina e escala]
  M --> R[Referências de força]
  R --> P[Proposta explicada]
  P --> C[Coach confirma, ajusta ou rejeita]
  C --> F[Prescrição futura]
  F --> E[Séries realizadas]
  E -. nova evidência .-> R
  E --> V[Evolução e volume]
  S -. pendência .-> T[Tarefas]
  M -. pendência .-> T
```

## Guias

| Assunto | Guia | Issues |
| --- | --- | --- |
| Motor, fases e confirmação humana | [motor.md](motor.md) | #527 |
| Referências de 1RM e séries equivalentes | [rm.md](rm.md) | #529 |
| Aquecimento e mobilidade | [aquecimento.md](aquecimento.md) | #529 |
| Carga, unidade e registro | [carga.md](carga.md) | #528 |
| Presença por ocorrência (contrato proposto) | [presenca.md](presenca.md) | #546, #532, #502, #498 |
| Academia, mapa, agenda e máquina | [contexto.md](contexto.md) | #530–#533, #497–#502, #541, #546 |
| Evolução, volume previsto e pendências | [decisao.md](decisao.md) | #524, #534, #535 |
| Evidência científica e lacunas | [evidencia.md](evidencia.md) | #527, #529 |
| Cenários de aceite | [aceite.md](aceite.md) | todas |
| Ordem, contratos A–F e próximos passos | [plano.md](plano.md) | todas |
| Escrita do aparelho por série e ranking público (plano) | [escrita.md](escrita.md) | #527, #533 |
| Gate para abrir a escrita do aluno | [escrita-regras.md](escrita-regras.md) | #533 |

## Ao preparar uma PR de código

1. Ler o guia da frente, a issue e o [aceite](aceite.md). Identificar quem produz e quem consome o dado.
2. Descrever issue atendida, vínculo com #527, antes/depois, cenários testados e limites. Fechar só o que foi entregue.
3. Se uma decisão mudar, atualizar a fonte correspondente e dizer o que acontece com registros antigos.
4. PR de documentação não habilita funcionalidade, coleta nem piloto.
