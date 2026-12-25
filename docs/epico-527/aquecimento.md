# Aquecimento e mobilidade · #529

[Índice](README.md) · [Referências](rm.md) · [Evidência](evidencia.md) · **Decidido em parte; sem código.**

## Regras — Decidido (23/12 09h05)

- **Opcional e pulável.** Quem ignora segue o treino sem toque extra.
- **0 a 3 séries por sessão**, somando os exercícios. 1–2 é a referência de produto. Ao chegar à terceira, aviso discreto de que excesso pode gastar energia; a quarta não é oferecida. É decisão de tela, não limite fisiológico nem promessa de segurança.
- Série **extra**: 4×10 continua 4×10 de trabalho.
- Marcada por **ação explícita**. Carga baixa não vira aquecimento sozinha.
- Sem percentual, repetições ou descanso obrigatórios. **40% foi só exemplo, não aprovado.**
- Alongamento/mobilidade: opcionais, foto basta, sem bloquear se faltar imagem.

## Métricas e tempo separados — Decidido

| Medida | Aquecimento entra? |
| --- | --- |
| Volume físico realizado (unidade conhecida) | Sim, discriminado |
| Média de carga de trabalho, 1RM, recorde | Não |
| Metas, aderência e séries prescritas | Não |
| Tempo de treino de trabalho (previsto e realizado) | Não |
| Duração real total | Sim, tempo de preparação separado |

Mobilidade sem carga não vira kg·rep. Tempo desconhecido não é zero. Histórico antigo não é reinterpretado.

## Fluxo — Proposto

```mermaid
flowchart LR
  E[Card do exercício] -- ignora --> T[Série de trabalho]
  E -- Aquecer --> R["Carga, reps, Registrar ou Cancelar"]
  R --> D{Aquecer mais?}
  D -- "sim, até 3 na sessão" --> R
  D -- "Estou pronto" --> T
```

- Destaque discreto nos primeiros multiarticulares; os demais pelo menu. O aluno escolhe por onde começar.
- Cronômetro de trabalho não começa na preparação e pausa se ela for aberta depois.
- Correção explícita de registro errado da sessão atual libera a vaga. Cancelar não cria série.
- Offline e reload: identidade estável, sem contar duas vezes. Dois aparelhos acima de 3: tratar como conflito, **sem apagar o realizado**.

**Exemplo:** supino 20 kg × 8 e remada 25 kg × 6 → contador 2/3, 310 kg·rep de aquecimento, trabalho intacto.

## Pendente

Base de um eventual percentual, sugestão de reps/descanso, apresentação e catálogo. Há 40 candidatos em [`exercicios-novos.csv`](../catalogo/exercicios-novos.csv), a revisar pelo coach antes de publicar.
