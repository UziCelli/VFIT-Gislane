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
| A9 · #427 | Inverter a ordem dos dados futuros ou retirar tentativa sem desfecho | A previsão passada permanece idêntica. Ausência de tentativa não conta como falha |

## Antes de considerar a entrega pronta

Repetir os casos afetados no aluno e no coach, nas duas marcas quando aplicável. Cobrir perda de conexão, retorno e histórico após edição. Para mapa, validar navegador, app instalado e permissões reais em Android e iOS. Registrar o ambiente e o que ficou sem validação.

A PR deve indicar o caso, o resultado observado e como desfazer a mudança sem reinterpretar o histórico. O estudo termina com uma decisão documentada, inclusive se for manter o modelo simples.
