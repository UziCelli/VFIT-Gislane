# Ordem, contratos e próximos passos

[Índice](README.md) · [Aceite](aceite.md) · Planejamento até 31/12: **desenhar e organizar**, não publicar o épico.

## Contratos A–F — Proposto, revisado por Astra 6.3 e Opus

Implementados só recortes do A1: Alertas, máquinas da proposta e cópia deduzida do conector ([estado](#a1--estado-por-escritor-de-prescrição)). Os recortes A1–A4 não são os casos A1–A9 do [aceite](aceite.md).

| | Recorte | Contrato | Depende de |
| --- | --- | --- | --- |
| **A1** | Integridade do passado | Todo escritor de prescrição, inclusive alertas, associação de máquina e conector, preserva sessões passadas ou iniciadas, com leitura autoritativa e proteção contra concorrência. Contexto **inferido** fica distinto de **registrado** | — |
| **A2** | Contexto físico por série | Contrato opcional e retrocompatível de máquina, escala e identidade; leitores defensivos. Origem incerta → abstenção. Histórico nunca é atribuído à máquina atual | A1 |
| **A3** | Leitores e comparações | Comparam por contexto e série, sem contar duas vezes; preservam volume, unidade, evidência e histórico | A2 |
| **A4** | Escrita do novo contexto | **Bloqueada** até provar compatibilidade entre versões e proteção nas duas marcas. Sem ativação nem migração | A1–A3 |
| **B** | Referência de RM | Consolidada, provisória e recorde independentes ([rm.md](rm.md)). Desenho e testes após A3; escrita e rollout que usem o contexto novo só após A4 | A3 (escrita: A4) |
| **C** | Guardas e tendência | Restrição, recuperação e retorno → segue, mantém, revisa ou abstém | A, B e parâmetros |
| **D** | Alternativas | Ordem de hipertrofia e guardas de cada alternativa ([motor.md](motor.md)) | B, C e parâmetros |
| **E** | Confirmação humana | Proposta mostra entradas, evidências e versão; revalida ao confirmar; repetir não duplica; nunca vira execução | A–D |
| **F** | Aquecimento | Recorte opcional e separado ([aquecimento.md](aquecimento.md)). Desenho e testes após A3; escrita e rollout que usem o contexto novo só após A4 | A3 (escrita: A4) |

```mermaid
flowchart LR
  A1 --> A2 --> A3 --> A4[A4: escrita bloqueada por gate]
  A3 --> B[B: RM] --> C --> D --> E[E: confirmação humana]
  A3 --> F[F: aquecimento]
  P[Parâmetros aprovados] --> C
  P --> D
```

C e D não recebem limiares universais: sem parâmetro aprovado, abstêm no que depender dele. B e F podem ser desenhados e testados após A3. Qualquer escrita ou rollout que dependa do contexto novo, em qualquer recorte, só depois que A4 comprovar a compatibilidade nas duas marcas. C e D dependem dos parâmetros.

**Simplicidade:** sem banco novo, coleção de referências, segunda fórmula de volume, fila offline paralela ou tela de configuração sem necessidade provada. Campos só somados; nada histórico é regravado.

## A1 · estado por escritor de prescrição

Triagem de 25/12/2026, atualizada em 28/12/2026. **A1 não está concluído.**

| Escritor | Passado e iniciados | Concorrência |
| --- | --- | --- |
| Alertas → Aplicar (`aplicarSugestaoNoMeso`) | Protegidos (regra do editor, #551) | Transação: relê meso e registros; offline ou versão diferente não grava |
| Editor do meso (inclui abas e proposta Físio) | Protegidos | Só aviso de conflito na tela; grava sem transação |
| Máquinas após proposta do conector (`associarMaquinasDaProposta`) | Protegidos (regra do editor); ciclo encerrado não é gravado | Mesma transação da academia: relê perfil, meso e registros; offline não grava |
| Conector, editar ciclo | Guarda cópia dos dias com registro; sem a cópia do aluno ela é marcada como referência (não atribui máquina), salvo ajuste presencial. **Semana passada vazia pode mudar** | Condições de versão no commit |
| Presencial (`salvarSessaoEditada`, `voltarAoPlanejado`) | **Sem trava na gravação** | Grava só o campo da sessão |
| Início do próximo ciclo (`MesosDoAluno`) | Ciclo ainda não visível ao aluno | Grava o meso inteiro da tela |
| Dica e foco de carga | **Sem trava na gravação**; não mudam séries nem reps | Grava só o campo |
| Novo, cópia, próximo, importação, demo | Criam documento; não alteram passado | — |

Limites das rotas protegidas no app (Alertas, academia e máquinas da proposta): treino iniciado só no aparelho do aluno (offline) não é visível ao servidor; versões antigas do app aberto continuam gravando sem a proteção; a data vem do relógio do aparelho do coach. No conector, cópias deduzidas gravadas antes desta mudança continuam sem a marca.

**Pendente no conector (semana passada vazia):** aplicar `protegerPassado` no Worker é tecnicamente possível, mas passaria a recusar pedidos que o lote aceita hoje: remover exercício quando há troca numa semana encerrada, e mudar a pausa geral quando há ajuste presencial numa semana encerrada (o ajuste não guarda a pausa). Alternativas a decidir: (a) recusar esses casos e orientar o próximo ciclo; (b) antes, ensinar a proteção a congelar esses dias (cópia da prescrição, como o conector já faz para dias com registro) e usá-la nos dois lados.

## Gates antes de qualquer PR de código

- Inventário de campos existentes e lacunas nas duas marcas.
- Integridade do passado demonstrada em todos os escritores (A1).
- Compatibilidade com dados antigos e versões diferentes do app.
- Chave desligada mantém o comportamento atual.
- Verificações com dados sintéticos na PR de código, não nesta.
- Astra revisa o desenho; Celli recebe o resumo do recorte antes do código.
- Nota no histórico do app na própria PR que mudar a tela.

## Janelas até 31/12 (flexíveis)

| Janela | Entrega de desenho | Saída |
| --- | --- | --- |
| 23–24/12 | #528, #529, #533 | Evidência e lacunas, fluxos, interfaces, testes sintéticos |
| 26–27/12 | #530–#532 e agenda (#498, #500, #502, #541, #546) | Créditos, reposição, confirmação de aula, exportação, GPS/manual |
| 28–29/12 | #524, #534, #535 | Volume previsto, evolução, calculadora do coach, fila |
| 30–31/12 | Revisão geral | Backlog priorizado, contratos versionados, aceite e implantação |

O que não couber fica registrado para janeiro.

## Dúvidas em aberto

1. As duas estratégias podem coexistir na mesma ocorrência? Qual vence?
2. Parâmetros das [lacunas](evidencia.md#lacunas).
3. Quem define a faixa de repetições usada para testar "mais reps"?
4. Onde o motor é executado, com qual custo e latência?
5. Aquecimento: base do percentual, se algum dia houver sugestão.
6. Reposição: como garantir a transição entre versões antes de integrar (#544)?
7. Falta, cancelamento e aula extra: mantêm as regras vigentes até decisão.
