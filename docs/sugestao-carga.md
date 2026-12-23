# Sugestão de carga do coach (#424)

Parte do mecanismo de carga (#421), Fase 2. Código: `src/engine/sugestaoCarga.ts` (regra) e `src/lib/sugestaoCarga.ts`
(quais check-ins contam). A carga continua sendo do aluno: o coach pode dar sua dica ou aplicar as sugestões do algoritmo para uma semana.

## Regra, em ordem

1. **Check-ins**: das 2 semanas logo antes da semana sugerida. Nas semanas 1 e 2 do meso, o que falta vem do fim do meso
   anterior, caso haja. Precisa de frequência × 2, nunca menos de 3. Abaixo: **manter**.
2. **Outra máquina** no último treino (#262): **manter**.
3. **Alguma série abaixo das reps do alvo**: **manter**. Série com mais de 15 reps (feitas ou no alvo): **manter**, a tabela de RM não serve de base.
4. **Recuperação** (sono + estresse + cansaço, média dos check-ins): baixa = **manter**; média = sobe no máximo 2,5%; boa = no máximo 5%.
   Faixas iguais às do resto do app (média/3 abaixo de 2,5 baixa, abaixo de 3,5 média).
5. **Folga de reps** (tabela de Nuzzo 2023, a mesma do RM do app): perto de 10 reps, 1 rep a mais ≈ 2,4% e 2 reps a mais ≈ 5%.
   A série mais justa manda. Folga abaixo de 2,5%: **manter**.
6. **Degraus do equipamento** (setas da Fase 1): a faixa vai do primeiro degrau acima da carga até o último dentro do limite.
   Se nem o primeiro degrau cabe: **manter**, dizendo o degrau. Séries com cargas diferentes (pirâmide) sobem cada uma
   a partir da própria carga.
7. **Degrau grande**: se todas as séries tiveram 3 reps ou mais acima do alvo, sugere o próximo peso mesmo passando do limite.

## Exemplos (entrada → saída → motivo)

Todos: frequência 3 (precisa de 6 check-ins), alvo 10 reps, barra de 2,5 kg, salvo quando dito.

| # | Entrada | Saída | Motivo |
|---|---|---|---|
| 1 | 100 kg, fez 12/12/12; 6 check-ins, recuperação 12/15 | **Subir 2,5% a 5% (102,5 a 105 kg)** | 2 reps de folga; recuperação boa |
| 2 | Igual ao 1, mas 5 check-ins | **Manter** | Só 5 de 6 check-ins nas últimas 2 semanas |
| 3 | 100 kg, fez 11/11/11 | **Manter** | 1 rep a mais ≈ 2,4%: sem sobra |
| 4 | 100 kg, fez 12/12/9 | **Manter** | Ficou abaixo das reps em 1 de 3 séries |
| 5 | Igual ao 1, recuperação 9/15 | **Subir 2,5% (102,5 kg)** | Recuperação média: no máximo 2,5% |
| 6 | Igual ao 1, recuperação 7/15 | **Manter** | Recuperação baixa |
| 7 | Halter 12 kg, fez 12/12/12 | **Manter** | O menor degrau (14 kg, +16,7%) passa do limite de 5%; só 2 reps acima |
| 8 | Pilha de 5 kg, 60 kg, fez 12/12/12 | **Manter** | O menor degrau (65 kg, +8,3%) passa do limite |
| 9 | Passo de 1 kg, 100 kg, fez 12/12/12 | **Subir 1% a 5% (101 a 105 kg)** | Degrau pequeno cabe várias vezes |
| 10 | Último treino em outra máquina | **Manter** | Não mistura máquinas (#262) |
| 11 | Frequência 1, 3 check-ins | Segue a regra (precisa de 3) | Mínimo de 3 |
| 12 | Pirâmide 100 kg × 12 e 80 kg × 12 | **Subir cada série da própria carga** (S1 102,5 a 105; S2 82,5) | Folga nas duas |
| 13 | 100 kg × 12 (alvo 10) e 100 kg × 20 (alvo 20) | **Manter** | Mais de 15 reps: sem base de RM |
| 14 | Halter 12 kg, fez 13/14/13 | **Subir para 14 kg** | 3 reps ou mais acima do alvo em todas as séries |
| 15 | Semana 1 do meso, meso anterior de 5 semanas | Conta os check-ins das semanas 4 e 5 do anterior | Meso anterior, caso haja |

## Decisões do Celli (16/12)

- **A. Degrau grande**: "Pode ser" → sugere o próximo peso com 3 reps ou mais acima do alvo (regra 7, exemplo 14).
- **B. Semanas 1 e 2 do meso**: "Meso anterior caso haja" → regra 1, exemplo 15. Sem meso anterior: manter.

## Pontos que seguem como estão

- **C. 1 rep a mais** não basta (exemplo 3). Precisa de 2.
- **D. Recuperação média** limita a 2,5% (exemplo 5).
- **E. Degrau menor que 2,5%** deixa a faixa começar abaixo de 2,5% (exemplo 9).

## Dica do coach para o aluno (#425)

Código: `src/lib/sugestaoCarga.ts` (`ultimoTreinoDoExercicio`, `sugestaoDoExercicio`), `src/lib/dicaCarga.ts`,
`src/features/coach/semana/SugestaoCarga.tsx` e a linha no `src/features/aluno/Treino.tsx`.

- **Onde o coach vê**: Ficha do aluno → Ver e editar a semana, na semana em curso e nas futuras, embaixo de cada exercício.
  Semana passada (só leitura, #422) e treino já feito não mostram. Isometria, peso do corpo, drops e polimento: sem sugestão.
- **Último treino**: mesma ordem e mesmo critério de "mesmo exercício" da carga em cinza do aluno (mesmo treino nas semanas
  anteriores, depois outro treino, depois o meso anterior). Reps não anotadas valem as prescritas. 2 lados: kg de cada lado.
- **Usar**: grava a dica com um número por série (o primeiro degrau da faixa ao subir; a carga do último treino ao manter).
  **Ajustar/Mudar**: campos com as setas ▲▼ (#423), um por série. **Tirar**: apaga a dica.
- **Gravação**: `mesos/{id}.dicasCarga["semana-treino"][slotId] = { kg: [...], aceitou, exercicio, maquina, doisLados }`
  (`aceitou` = usou a sugestão sem mudar; `exercicio`, `maquina` (ref ou null) e `doisLados` = o exercício como estava
  quando o coach gravou). Fica fora do `Meso`: editor, próximo ciclo, cópia e conector não a leem nem a apagam. Se o coach
  trocar o exercício, a máquina ou a modalidade de lados no mesmo slot, a dica deixa de aparecer (100 kg numa máquina não
  vira 100 kg em outra; 100 kg no total não vira 100 kg em cada lado) até ele gravar de novo.
- **Série vazia no meio** do último treino (ex.: 100, vazio, 60): sem sugestão, porque a dica trocaria as séries de lugar.
- **Aluno**: vê "Coach sugeriu X kg" (ou "S1 X · S2 Y kg"; "em cada lado" em 2 lados) acima da linha "Cargas em cinza".
  **O campo de carga continua em branco** e o registro só guarda o que o aluno digitou ou escolheu.

## Do histórico à progressão

Em **Aluno → Evolução → Volume de carga**, filtre o gráfico semanal por grupo, exercício e aparelho. O mesmo gráfico aparece em **Editar treino → Progressão**. A aba **Reps** compara o prescrito com o feito. **Vol. (kg)** soma carga × reps, inclusive as séries anotadas em treinos parciais. Sem reps anotadas vale a meta. Nível de máquina entra como estimativa (≈), só com os kg da escala gravada no treino e à parte dos kg medidos; o que não converte aparece como sem equivalência (—), nunca como zero. Isometrias ficam fora. A sugestão de carga, o 1RM, o XP e os recordes não usam a estimativa. Nada antigo é reescrito ou migrado.

As últimas 2, 4 ou 8 semanas de treino terminam na última semana com registro do aluno. Podem atravessar mesos. A variação e a linha entre pontos só aparecem com cobertura completa nos dois lados: treinos concluídos (nunca zero), nenhum treino previsto pendente, nenhuma série ou drop sem carga (mini do rest-pause só conta se já foi anotada, reconhecida pela prescrição gravada no dia — treino antigo sem ela não ensina isso) ou sem equivalência e a mesma escala; no intervalo por datas, também período encerrado e o mesmo número de treinos. Fora disso os volumes continuam na tela, marcados como parciais. Intervalo que termina hoje ou depois está em andamento: os pontos aparecem sem linha. Um exercício que nunca teve carga anotada não é detectado como faltando. **Todas** inclui o planejamento futuro. O grupo é o principal do catálogo. Exercícios livres sem cadastro aparecem em **Sem grupo**.

No período personalizado, as datas inicial e final são inclusivas no fuso de São Paulo. A data do registro é `realizadoEm`, ou `inicioEm` e, na falta dele, `atualizadoEm`. Registros sem timestamp ficam fora do gráfico. A comparação usa o intervalo imediatamente anterior com o mesmo número de dias.

- **Notas do coach** guarda o recorte, o total e a decisão, visíveis só ao coach com segundo fator. A nota acompanha o aluno.
- **Ajustar no meso** abre a prévia de Progressão no meso atual. **Usar no ajuste** faz o mesmo dentro do editor. O alvo são os exercícios correspondentes da divisão. Revise as semanas, aplique e salve o meso.
- **Priorizar carga na semana** na Evolução mostra a prévia para os treinos que ainda não começaram. Aplicar salva um foco por semana do meso. Outro foco substitui o anterior após confirmação. O coach pode retirar as sugestões.

O foco usa o maior degrau dentro da faixa de cada série, até 2,5% ou 5% conforme a recuperação. Usa a maior meta de reps entre o treino anterior e o planejado. Exige treino concluído com séries completas, mesma quantidade de séries e mesma escala. Bloqueia degrau grande, semana de volta e dor persistente informada no último check-in. Mantém as demais proteções da sugestão comum.

A sugestão é calculada ao aplicar. Para considerar dados novos, refaça a prévia. Mudança de exercício, máquina, lados, meta ou método invalida a indicação. **Algoritmo sugeriu** só aparece sem dica manual. Ao gravar uma dica manual, o app remove a automática daquele exercício na mesma gravação. Nenhuma das duas preenche a carga.

## Calculadora de carga (#426, Fase 3)

O botão **Calcular carga** fica temporariamente só no presencial do coach, ao lado de "Senti dor".
A prévia acompanha a tela do aluno. Simular não grava nada. "Usar essa carga" preenche a próxima série livre.
Código: `src/lib/calculadoraCarga.ts`,
`src/engine/anilhas.ts`, `src/data/fatoresImplemento.ts`, tela `src/features/aluno/CalculadoraCarga.tsx`.

- **Referência**: abre com a 1ª série já anotada hoje (reps feitas, ou as prescritas); sem isso, vazio. A carga cinza
  não entra: `estimada` vale para o exercício inteiro e a S1 pode ter ficado com as reps de outro dia. O coach muda à vontade (fica só na janela).
- **Outras reps**: tabela de RM (`cargaEquivalente`): base até 15 reps, alvo até 20; fora disso, "fora da faixa".
  Resultado no degrau das setas ▲▼ do exercício.
- **Trocar implemento**: outras variações do mesmo `movimento` do catálogo. Só a tabela validada pelo Celli
  (16/12/2026: Tríceps Pulley Barra Reta → Barra V = 1,05; o contrário ÷ 1,05). Sem linha: "Sem fator ainda".
  Linha nova só entra depois da validação dele (a tabela do workflow "Fatores de implemento (leitura)" é só proposta).
- **Anilhas por lado**: liga sozinha em barra (20 kg), barra W (10 kg) e hexagonal (20 kg); nos outros, "Montar na barra".
  O peso da barra é editável. O que nenhuma anilha completa aparece como "Faltam X kg por lado".
- Fora: isometria, peso do corpo (no catálogo ou ligado no treino) e máquina em níveis. 2 lados: kg por lado, sem anilhas.
