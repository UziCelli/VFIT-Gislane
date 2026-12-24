# Cenários de integração · #527

[Índice](README.md) · Dados fictícios. Roteiro proposto para entregas futuras.

## Caso de ponta a ponta

Uma aluna treina em duas unidades. A tem dois crossovers, Janela em níveis de 1 a 12 e Entrada em kg. B tem outro crossover com o mesmo nome Entrada. O coach agenda a aula em A. A aluna confirma B só hoje. A sessão seguinte volta para A. O coach revisa a evolução e resolve uma pendência.

| Caso | Ação | Resultado observável |
| --- | --- | --- |
| A1 · #530 | Criar B dentro da ficha e voltar | Rascunho preservado. B aparece na agenda e no acervo sem duplicata |
| A2 · #531 | Marcar pino de condomínio sem ficha comercial. Simular posição imprecisa e permissão negada | Escolha manual disponível. A unidade pode ser corrigida e o ponto removido |
| A3 · #532 | Confirmar B apenas hoje, repetir com reposição | Local efetivo B. Próxima aula em A. Sem consumo adicional de créditos |
| A4 · #533 | Fazer uma série na Janela, trocar para Entrada e voltar | Cada série conserva máquina e escala. Entrada de B não fornece recordes à de A |
| A5 · #528 | Registrar 10 × nível 8 e 10 × 10 kg, com lb ativada | 100 kg·rep registrados, uma série de pino à parte. Seta 8 → 9, nunca 12 → 15 |
| A6 · #529 | Histórico 60/55/50 kg, repetir 3×10 com esforço igual | Uma referência automática para as três séries. Última execução visível à parte. Redução manual identificada |
| A7 · #534 | Filtrar por datas, máquina e unidade. Incluir registro antigo ambíguo | Mesmo total no painel e na semana para o mesmo recorte. Incerteza explícita, sem falsa equivalência |
| A8 · #535 | Sincronizar duas vezes uma pendência e corrigir a origem | Uma ocorrência, encerrada no Início e em Tarefas. Sem push duplicado |
| A9 · motor | Repetir a análise com as mesmas entradas e versões; sincronizar depois um registro atrasado | Mesma saída; a decisão passada não muda |

## Motor, aquecimento e agenda

Cada linha é um teste futuro. **Nenhum foi executado.**

| Caso | Ação | Resultado |
| --- | --- | --- |
| M1 | Habitual 50×10, nova sessão elegível 55×10 | Propõe 55 como provisória; consolidada não muda |
| M2 | 4×10 com cargas anteriores diferentes | Mesma carga nas quatro |
| M3 | 3×10×50 → 3×8×55 na progressão/hipertrofia | Rejeita a queda e testa as alternativas na ordem |
| M3b | Intensificação preserva volume, mas a carga não existe na máquina ou não tem evidência elegível | Passa para mais reps com carga recalculada; não encerra |
| M3c | Mais reps preserva volume, mas falha na faixa, tempo, esforço ou outra guarda própria | Passa para o degrau com mesmas séries e reps |
| M3d | Nenhuma das três alternativas passa, com contexto válido | Mantém e explica; não é abstenção |
| M3e | Dor/restrição, ou falta dado essencial | Encerra: guarda vence ou abstenção; nenhuma alternativa é proposta |
| M4 | Queda isolada; depois queda repetida sem parâmetro aprovado | Mantém; não dispara redução |
| M5 | Dor ou restrição com bom desempenho | Guarda vence, sem aumento |
| M6 | Escala não comparável ou sem kg | Abstém; não inventa carga |
| M7 | Sem previsão confiável | Movimentos planejados, sem conclusão em kg·rep |
| M8 | Offline ou versão vencida | Mostra prescrição confirmada; não confirma nova |
| M9 | Coach ajusta acima do limite físico | Recusa e explica |
| W1 | Pular aquecimento e alongamento | Fluxo e duração iguais aos de hoje |
| W2 | Duas séries em exercícios distintos, depois a terceira | 2/3; aviso na terceira; quarta não é oferecida |
| W3 | Conferir métricas | Volume total discrimina; média, RM, recorde, metas e tempo de trabalho ignoram |
| W4 | Recarregar ou dois aparelhos offline | Sem duplicar; conflito não apaga realizado |
| G1 | Reposição repetida, dois aparelhos, versões diferentes | Uma por origem; 8 continua 8 |
| G2 | Trocar o treino A por B e confirmar a aula | Uma presença na ocorrência certa |

## Base de contexto e confirmação

Cenários sintéticos para as futuras PRs de código. **Não são testes desta PR.**

| Caso | Recorte | Ação | Resultado |
| --- | --- | --- | --- |
| BASE-1 | A1 | Alerta, associação de máquina ou conector altera um plano com sessão passada ou iniciada | A sessão fica como estava |
| BASE-2 | A1 | O treino começa enquanto outra gravação está em curso | A gravação relê o estado oficial e recalcula ou recusa |
| BASE-3 | A1, A2 | Exibir contexto inferido ao lado de registrado | Origem distinta; inferido não passa por registrado |
| BASE-4 | A2 | Ler série antiga, sem o contexto, após trocar a máquina do exercício | Série continua legível; comparação se abstém; não assume a máquina atual |
| BASE-5 | A3 | Duas máquinas no mesmo exercício, com séries e lados | Cada série conta uma vez; volume e unidade preservados |
| BASE-6 | A4 | Sem prova de compatibilidade nas duas marcas | Contexto novo não é gravado; nada é migrado |
| BASE-7 | E | Evidência ou versão muda entre proposta e confirmação | Não confirma a proposta antiga; apresenta de novo ou abstém |

## Antes de considerar a entrega pronta

Repetir os casos afetados no aluno e no coach, nas duas marcas quando aplicável. Cobrir perda de conexão, retorno e histórico após edição. Para mapa, validar navegador, app instalado e permissões reais em Android e iOS. Registrar o ambiente e o que ficou sem validação.

A PR deve indicar o caso, o resultado observado e como desfazer a mudança sem reinterpretar o histórico. O estudo termina com uma decisão documentada, inclusive se for manter o modelo simples.
