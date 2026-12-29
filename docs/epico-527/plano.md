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

Triagem de 25/12/2026, atualizada em 29/12/2026. **A1 não está concluído.** "Lacuna" = comportamento atual provado por teste "lacuna A1: …" (`tests/a1-lacunas.test.ts`).

| Escritor de `mesos` | Passado e iniciados | Concorrência |
| --- | --- | --- |
| Alertas → Aplicar (`aplicarSugestaoNoMeso`) | Protegidos (regra do editor, #551) | Transação: relê meso e registros; offline ou versão diferente não grava |
| Máquinas da academia (`aplicarAcademiaNoMeso`, Alunos → academia) | Protegidos (regra do editor) | Transação: relê perfil, meso e registros |
| Máquinas após proposta do conector (`associarMaquinasDaProposta`) | Protegidos (regra do editor); ciclo encerrado não é gravado | Mesma transação da academia; offline não grava |
| Editor do meso (abas e proposta Físio; `salvarMeso`) | Protegidos **pela tela** | **Lacuna:** sem transação; treino iniciado entre a conferência e a gravação (fila offline) muda |
| Início do próximo ciclo (`MesosDoAluno`, `salvarMeso`) | Ciclo ainda não visível ao aluno | **Lacuna:** grava o meso inteiro da tela, sem transação (tela aberta após o ciclo começar) |
| Conector, editar ciclo (`prepararPrescricao`) | Protegidos (regra do editor, mesma função): semana passada vazia, treino iniciado e ajuste presencial ficam; o pedido vale nas próximas sessões e a prévia avisa. Dias com registro mantêm a cópia do aluno (ou referência, como antes) | Condições de versão no commit, inclusive registro que ainda não existe; semana virada entre preparar e confirmar recusa |
| Presencial (`salvarSessaoEditada`) | **Lacuna:** sem trava; muda semana passada vazia e vence a cópia do aluno em treino iniciado ou concluído | Grava só o campo da sessão; offline fica na fila e chega depois |
| Presencial (`voltarAoPlanejado`) | **Lacuna:** descarta a cópia do aluno; o treino passado passa a ler o plano de hoje | Grava só o campo da sessão |
| Dica e foco de carga (`salvarDicaCarga`, `salvarFocoCarga`) | **Lacuna:** sem trava; não mudam séries nem reps | Grava só o campo |
| Novo, cópia, próximo (app e conector), importação (app e `tools/importar-meso.mjs`), demo | Criam documento; não alteram passado | — |
| `marcarAdaptado`, `darAcessoAoApp` | Só o aviso ou o `alunoId`; não mudam prescrição | — |
| Excluir ciclo, excluir aluno, limpeza LGPD | Apagam de propósito, com registros | — |
| `tools/aluno-exemplo.mjs` (manual, aluno de exemplo) | **Fora da proteção:** regrava o meso de exemplo e muda o início de outros mesos do aluno | — |

Catálogo, exercícios próprios, máquinas e academias não gravam em `mesos`. O Worker de push não grava em `mesos`. No registro, a cópia da prescrição (`marcarInicio`) é gravada ao iniciar e o aluno não consegue trocá-la depois (regras).

Limites das rotas protegidas no app (Alertas, academia e máquinas da proposta): treino iniciado só no aparelho do aluno (offline) não é visível ao servidor; versões antigas do app aberto continuam gravando sem a proteção; a data vem do relógio do aparelho do coach. No conector, cópias deduzidas gravadas antes desta mudança continuam sem a marca.

**Conector (semana passada vazia), protegido em 29/12/2026** (`conector/src/prescricao.test.ts`). Nada é congelado em `prescricoesRegistradas`. Passam a ser recusados, com orientação para o próximo ciclo:

- mudar a pausa geral com ajuste presencial numa semana encerrada (o ajuste não guarda a pausa);
- reordenar a divisão num ciclo com passado;
- em ciclo encerrado, exercício novo, semanas novas ou qualquer pedido que só mexeria no passado (renomear continua);
- pedido só de semanas encerradas ou treinos iniciados;
- remover um exercício que vem antes de uma troca feita em semana encerrada, quando há outra semana encerrada sem essa troca (o exercício voltaria como troca numa e adição noutra; o editor do app recusa igual). Sem essa combinação, a remoção com troca é aceita;
- aumentar os dias de treino por semana num ciclo com passado;
- trocar os dias de treino quando isso muda a data de sessão de semana encerrada, de treino iniciado ou de ajuste presencial, mesmo sem registro. Repetir os mesmos dias passa; também passa a troca que só afeta sessões não iniciadas da semana atual ou futuras. O ciclo não guarda dias por semana: a saída é o próximo ciclo. Proposta preparada antes do começo que mude essas datas é recusada se confirmada depois dele.

Cliente antigo (app ou assistente) passa a receber a recusa em vez de gravar, depois de publicado o Worker.

A confirmação reconfere a proposta com o ciclo, os registros e o relógio atuais, pela mesma regra: proposta preparada por Worker anterior que mude o passado, ou sem dados para provar que não muda, é recusada sem gravar. Operação já gravada continua devolvendo sucesso.

Tarefas próprias, ainda abertas:

- editor do app: trocar os dias de treino desloca a data de semana encerrada;
- A1 incompleto: dia já passado e sem registro da semana atual ainda pode mudar de data (regra a definir).

Limite: métodos, pausas e textos livres do assistente (`objetivo`, `destaques`, `motivos`) descrevem o pedido; o aviso da prévia é que informa o que ficou como estava. O Worker só muda em produção quando for publicado.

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
