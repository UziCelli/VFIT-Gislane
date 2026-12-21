# Prescrição e gestão integradas da VFitCoach

[Épico #527](https://github.com/UziCelli/VFIT-Gislane/issues/527) · **Proposta de produto**. As issues registram decisões e progresso. Estes guias descrevem o comportamento desejado. Consulte a versão da aplicação e a PR da entrega para saber o que já existe.

**Objetivo central** — Quando um aluno abre o treino, ele e o coach devem entender qual carga foi sugerida, para qual exercício e equipamento, com base em qual evidência. O que foi feito deve continuar interpretável depois de trocar de academia, alterar uma máquina ou mudar o plano.

## Como as partes se encontram

```mermaid
flowchart TD
  A[Aluno e academias] --> S[Sessão confirmada]
  H[Plano e agenda] --> S
  G[Localização opcional] -. sugestão .-> S
  S --> M[Exercício, máquina e escala]
  M --> R[Referência individual]
  R --> P[Prescrição e orientação do coach]
  P --> E[Séries realizadas]
  E --> V[Evolução e volume]
  E --> F[Revisão para a próxima sessão]
  F --> R
  V -. evidência .-> C[Decisão do coach]
  C --> P
  S -. pendência .-> T[Tarefas]
  M -. pendência .-> T
```

## Caminhos de leitura e entrega

| Frente | Fonte da proposta | Integração |
| --- | --- | --- |
| #528 · Unidades | [Carga](carga.md) | Primeiro corrigir o significado do registro |
| #529 · 1RM e sugestão | [Prescrição](rm.md) | Usa #528, recebe equipamento de #533 |
| #530 · Academias e alunos | [Cadastro](contexto.md#cadastro) | Pode avançar junto com #528 |
| #531 · Mapa | [Localização](contexto.md#localizacao) | Após #530, sempre opcional |
| #532 · Planos e agenda | [Atendimento](contexto.md#atendimento) | Após #530, independente do GPS |
| #533 · Máquinas e exercícios | [Máquina](contexto.md#maquina) | Usa #528 e #530. Começar com seleção manual |
| #534 · Evolução | [Comparações](decisao.md#comparacoes) | #528 primeiro. Integrar #529 e #533 por etapa |
| #535 · Tarefas | [Pendências](decisao.md#pendencias) | Reutilizar a fila atual e integrar cada origem disponível |
| #427 · Pesquisa | [Aprendizado](aprendizado.md) | Estudo paralelo. Avaliação depende de referências comparáveis |

## Ao preparar uma PR

1. Leia o guia da frente, a issue e o [roteiro de aceite](aceite.md). Identifique quem produz e quem consome o dado alterado.
2. Registre na descrição a issue atendida, o vínculo com #527, o antes/depois, os cenários testados e os limites. Feche somente a issue entregue.
3. Se mudar uma decisão, atualize a fonte correspondente e indique a transição dos registros antigos. Quando a regra passar a valer, atualize o guia operacional vinculado.
4. Uma PR de documentação não habilita funcionalidades, coleta ou treino de modelos.
