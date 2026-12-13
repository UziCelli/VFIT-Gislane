# Lógica da planilha "Força 2027.1" — especificação do motor

Fonte: aba **Meso 3x** (as abas 2x–7x são a mesma lógica com N treinos por semana; a 3x usa blocos de 40 linhas por semana).
Tudo aqui vira funções puras em `src/engine/`. Onde a planilha tem bug, a regra correta está marcada **[CORRIGIDO]**.

## 1. Configuração do mesociclo
| Campo | Planilha | Regra |
|---|---|---|
| `frequencia` | `AZ5` | 2–7 treinos por semana |
| `semanas` | `AZ3` | 1–12 |
| `inicio` | `AZ4` | data; início da semana `w` = `inicio + 7·(w−1)` |
| `pausaS` | `Z33` | pausa entre séries (s). No app: pausa dos auxiliares (posição 3+); `pausaPrincipaisS` (opcional) = posições 1–2; o slot pode ter a própria `pausaS` |

Semanas `> semanas` não existem (a planilha esconde com `cfgSemanas < w`).

## 2. Divisão (quais exercícios em cada treino)
- `T4:Y13`: coluna = treino (T=1, U=2, …), linha = posição 1–10. Nome vem do catálogo (`src/data/exercicios.json`).
- A posição define a linha de progressão: **1–2 = Principais**, **3–10 = Auxiliares**.
- Troca pontual: o coach pode trocar o exercício de uma posição numa semana específica (na planilha, a partir da semana 4 a célula `C` vira lista). No app: `trocas[semana-treino-posição] = slot`.

## 3. Progressão (reps por série)
- Principais: `T18:Y29` (linha = semana 1–12, coluna = série 1–6). Auxiliares: `T33:Y44`.
- `base(pos)` = reps da série `pos` na linha da semana; `n` = quantidade de séries preenchidas (`COUNT`) nessa linha.

## 4. Métodos avançados (`tblLocalMetodosNx`)
Cada linha = uma aplicação. Campos:
`ativo` (SIM/NÃO), `semana`, `treino`, `exercicio` (posição 1–10), `metodo`, `escopo`, `serie` (1–6, só p/ escopo "Série específica"), `grupo` (1–3, agrupa exercícios do mesmo biset/triset), `reducaoCarga` (informativo), `pausaInternaS`, `blocos`, `repsPorBloco`, `adicional` (carga/reps adicionais), `etapas` (etapas extras do dropset, 1–3), `cargaEtapa1..3`, `repsPadrao`, `repsEtapa1..3`.

Métodos: `Dropset, Biset, Triset, Superset, Circuito, Rest-pause, Clusterset`.
Escopos: `Todas as séries, Série específica, Primeiras 2|3|4 séries, Últimas 2|3|4 séries`.

**Escopo cobre a série `pos`?** (`n` = séries da progressão)
- Todas → sempre · Série específica → `pos == serie` · Primeiras k → `pos ≤ k` · Últimas k → `pos > max(0, n−k)`.

**Várias linhas no mesmo exercício:** cada campo numérico é combinado com **MAX** entre as linhas que casam (é o que o `FILTER`+`MAX` da planilha faz). Só linhas `ativo` da mesma `semana`+`treino`+`exercicio`.

Padrões sugeridos ao criar um método (aba "Avaliador e Referências"):
[MUDADO NO APP] Cada método usa só alguns campos (`limparMetodo`, `src/engine/metodo.ts`, aplicada ao gravar pelo editor, conector e importador de planilha; dado já salvo não é reescrito e o schema ainda aceita os campos antigos, que o motor ignora). `adicional` e `cargaEtapa` não valem em nenhum método.
| Método | Exercícios | Campos que valem | Padrões do app | Séries padrão |
|---|---|---|---|---|
| Dropset | 1 | `etapas`, `reducaoCarga` (%), `repsEtapa` | 1 etapa, 20% | Última série |
| Biset | 2 | `repsPadrao` | — | Todas |
| Triset | 3 | `repsPadrao` | — | Todas |
| Superset | 4 (mínimo) **[DECIDIDO pelo Victor]** | `repsPadrao` | — | Todas |
| Circuito | 4 | `pausaInternaS` (entre exercícios), `repsPadrao` | 20 s | Todas |
| Rest-pause | 1 | `blocos` (série + mini-séries; blocos−1 = mini-séries), `pausaInternaS`, `repsPorBloco` (reps por mini-série, vazio = máximo) | blocos 3, 20 s | Última série |
| Clusterset | 1 | `blocos`, `repsPorBloco`, `pausaInternaS` | 3 blocos, 30 s | Todas |

## 5. Reps de cada série — `AvRep(base, n, semana, treino, ex, pos)`
- **Série normal (`pos ≤ n`)**: linhas que casam **e cobrem `pos`** → `pad = MAX(repsPadrao)`; `cluster = MAX(blocos × repsPorBloco)` só nas linhas Clusterset com os dois campos.
  Resultado: `cluster > 0 ? cluster : pad > 0 ? pad : base(pos)`. [MUDADO NO APP] O alvo do Clusterset é o total da série (isométrico: limitado a `LIMITE_ISOMETRIA_S`), não as reps de um bloco.
- **Etapa extra de dropset (`pos > n`)** — [MUDADO NO APP, 04/11/2026: drop de cada série]: cada linha Dropset
  pendura as etapas numa série `s`: "Série específica" → `min(serie, n)`; outros escopos → a última série que o
  escopo cobre (Todas/Últimas = `n`, Primeiras k = `k`). Linhas com o mesmo `s` se juntam; para cada `s`, em ordem:
  `et = MAX(etapas)`, e para `passo = 1..et`: `repEt = MAX(repsEtapa[passo])`, `padDrop = MAX(repsPadrao)` →
  `repEt > 0 ? repEt : padDrop > 0 ? padDrop : base(s)`. `ExercicioPrescrito.drops[j]` = `{ serie: s, etapa: passo }`
  da coluna `n + j`. (Planilha original: um bloco só, `alvo = MAX(serie)`; com drop numa série só, é igual.)
- As etapas do dropset continuam gravadas como colunas depois da última série (cargas antigas não mudam de lugar);
  a tela do aluno mostra cada bloco logo abaixo da sua série, numa chavinha "Drop da Sx".

## 6. Carga das etapas do dropset — `AvCarga`
[MUDADO NO APP] `cargaEtapa` não é mais usado (`cargaSugerida` vem sempre `null`). A carga da etapa `j` do drop da série `s` é calculada na tela do aluno por `cargaDoDrop`: carga anotada na série `s` × `(1 − r)^j`, com `r` = `reducaoCarga` da linha Dropset daquela série (padrão 20%; vai em `drops[].reducao`). Aparelho em nível: converte com `kgAnotado`; arredonda com `sugestaoNoAparelho` (exercício com `maquina`) ou `arredondarKg`; por lado, cada lado. Sem carga anotada na série: o número cinza é o da vez anterior. Para `pos ≤ n` a carga é a registrada pelo aluno.

## 7. Rótulo — `AvRotulo(semana, treino, ex)`
Linhas ativas que casam, na ordem da tabela, unidas por `"; "`: `metodo + sufixo`.
Sufixos: Todas → ` [todas]` · Série específica → ` [S{serie}]` · Primeiras k → ` [primeiras k]` · Últimas k → ` [últimas k]`.
Ex.: `Dropset [últimas 2]; Biset [todas]`.

## 8. Tempo da sessão (min) — coluna `Q`
```
tempo = 10 + ( Σ reps de todas as colunas da sessão
             + nSeries · pausaS · max(0, nExercicios − economizados)
             + extraMetodos(semana, treino) ) / 60
```
- `nSeries` = maior nº de séries da sessão (cabeçalho `MAX(D4:I4)`, que na planilha olha só o 1º exercício — no app use o maior `n` entre os exercícios).
- `nExercicios` = posições preenchidas. A planilha usa `paresBiset = INT(nº de linhas Biset ativas da semana+treino / 2)` (bloco "EXTRAS"); o app troca por `economizados` (abaixo).
- As reps entram como segundos (≈1 s por rep) — manter.
- **[APP]** `pausaS` na fórmula = pausa média dos exercícios da sessão; a de cada exercício é a do slot, senão `pausaPrincipaisS` nas posições 1–2, senão a `pausaS` do meso (devolvida em `ExercicioPrescrito.pausaS`).
- `extraMetodos` (`AvTempo`) = soma por linha ativa da semana+treino, com `p = pausaInternaS`, `b = blocos`, `et = etapas`. [MUDADO NO APP] não usa mais `adicional` nem `cargaEtapa`:
  - Clusterset: `p·(b−1)` (as reps já entram no total da série, §5). **[CORRIGIDO]** a planilha testa `"Cluster"`, nome que não existe na lista, e cai na regra genérica.
  - Dropset: `10 s · et` (constante: troca de carga sem descanso).
  - Rest-pause: `k = max(1, b−1)` mini-séries; `p·k + k·(repsPorBloco || 3 s)`.
  - Circuito: `p·(exercícios do grupo − 1)`, uma vez por grupo.
  - Biset, Triset, Superset: 0.
- `economizados` **[DECIDIDO pelo Victor]** — exercícios do mesmo grupo dividem uma pausa só (Biset, Superset, Triset e Circuito):
  - Considera só linhas ativas da semana+treino com método ∈ {Biset, Superset, Triset, Circuito}, contando **posições distintas** (a mesma posição listada duas vezes conta uma).
  - Linhas com `grupo`: agrupa por (método, grupo); cada grupo economiza `posições − 1`.
  - Linhas sem `grupo`: agrupa por método; `tamanho` = 2 (Biset), 3 (Triset); economiza `INT(posições / tamanho) · (tamanho − 1)`. **[DECIDIDO pelo Victor]** Superset (4 ou mais exercícios seguidos) e Circuito: `tamanho` = todas as posições, economiza `posições − 1`.
  - `economizados` = soma dos grupos. Mantém o comportamento da planilha para Biset (2 linhas → 1).

## 9. Registro do aluno
- Por treino: `realizado` (checkbox) + carga (kg) de cada série/etapa (`J:O`).
- Cargas são digitadas pelo aluno; nada é calculado a partir delas além do monitoramento.
- Reps feitas (opcional) por série/etapa: o aluno anota só quando fizer diferente do prescrito. As métricas (§10, §12) usam as **reps efetivas** = feitas quando anotadas, senão as prescritas (`repsEfetivas`). **[DECIDIDO pelo Victor]**

## 10. Monitoramento
Por exercício (linha):
- `movimentos` = Σ reps prescritas (`AD`).
- `cargaMedia` = média das cargas preenchidas (`AF = AVERAGE(J:O)`). **[CORRIGIDO]** na 1ª linha do bloco a planilha usa `K:O` e ignora a série 1.
- `volume` = Σ (reps × carga) por coluna (`AH = SUMPRODUCT`); vazio se 0.
- `cargaMax` = maior carga (usado na evolução).

Por sessão: `movimentos` = Σ movimentos (`AE`); `cargaMedia` = média das `cargaMedia` > 0 dos exercícios (`AG`); `volume` = Σ volumes (`AI`). Valor 0 é exibido vazio.

Por semana (`tblMonitoramento`, linhas 54–65): `movimentos` = Σ das sessões; `cargaMedia` = média das `cargaMedia` das sessões que têm valor; `volume` = Σ; `sessoesAtivas` = nº de sessões com movimentos; `status` = "Ativa" se houver algum número; `dataInicial` = início da semana.

Resumo do ciclo: Σ e média das semanas.

## 11. Meta robusta (por métrica: movimentos, carga média, volume) — `AS66:AU66`
Com `y` = valores semanais numéricos (na ordem), `n = |y|`:
```
med = mediana(y); mad = mediana(|y − med|)
lo = max(0, med − 2.5·mad); hi = med + 2.5·mad
w  = mad == 0 ? y : clamp(y, lo, hi)       // winsorização
avg = média(w)
sl  = n ≥ 3 ? inclinação da regressão linear de w contra 1..n : 0
raw = w[n] + sl
metaSemanal = max(0, min(avg·1.15, max(avg·0.85, raw)))
```
Sem dados → vazio. Meta do ciclo = `metaSemanal × semanas`. **[CORRIGIDO]** a planilha multiplica por 12 fixo (`AV66`).

## 12. Evolução de um exercício — `CG2`
Para um exercício escolhido, cada ocorrência dele no meso (em ordem de semana/treino/posição) gera:
`[ocorrência nº, semana, cargaMax, cargaMedia, volume]`.

## 13. Não portado (de propósito)
- Chave "Cálculos pesados LIGADO/DESLIGADO" (`AN73`): existia só para o Excel não travar.
- Formatação condicional (cores de método): vira estilo na tela.
- Projeções `TREND` do Resumo 2x: só existiam na aba 2x; revisitar se o Victor pedir.

## Isometria — extensão do aplicativo (13/11/2026)

Isométricos do catálogo usam segundos no vetor de progressão e em `reps` realizadas. Padrão próprio: 3×30 s. Sem teto de 60 s na prescrição (#362, 13/12/2026): o coach prescreve 75, 90, 120, 180 s… (atalhos de 15 em 15 s no editor); `LIMITE_ISOMETRIA_S` = 600 s é só teto técnico. Na progressão automática, linha até 60 s redistribui o total em até seis séries (60 s/série, 360 s no conjunto); linha que já tem mais de 60 s cresce em segundos, sem ser picada. Exercícios dinâmicos mantêm as fórmulas anteriores.

Para isometria: movimentos = 0, volume de carga = vazio, tempo sob tensão = soma dos segundos feitos (quando presentes, inclusive zero) ou prescritos. Sessão/semana/ciclo somam tempo sob tensão separadamente; a carga opcional continua disponível para acompanhamento, sem multiplicar kg por segundos no volume de repetições. O gráfico de movimentos ignora isometria. Tempo previsto do treino inclui os segundos de execução, como já fazia para a duração de repetições.
