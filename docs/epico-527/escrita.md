# Plano da escrita: aparelho por série (A2/A4) e ranking público

[Índice](README.md) · [Ordem](plano.md) · **Só plano. Nada muda nem é ligado.**

## O que já existe

- Formato já lido: `maquinas.<slotId>.sN` = texto `{"carga": n, "maquina": {…} | null}` (`src/lib/conversores.ts:239`, `:255`).
- Vale só se a `carga` do valor for igual a `cargas.<slotId>.sN`. Diferente, ilegível ou buraco no exercício = `desconhecida` (`src/lib/maquinas.ts:252-261`).
- Exercício sem nenhum valor: vale a cópia do treino, como hoje (`src/lib/maquinaSerie.ts:32-45`).
- `desconhecida` nunca vira kg, volume, 1RM nem recorde (`src/lib/maquinaSerie.ts:48`).

## Quem grava

| Quem | Onde | Regra hoje | Com a chave ligada (proposto) |
| --- | --- | --- | --- |
| Aluno | `registrarCarga`, `registrarCargaLados`, `registrarPc` (`src/lib/acoes.ts:669`, `:681`, `:763`) | recusa `maquinas` | grava `cargas` e `maquinas` na mesma gravação |
| Presencial (coach) | a mesma tela `Treino` com `coach` (`Presencial.tsx:273`) | **já aceita** (`firestore.rules:466`) | o mesmo código; a chave tem de valer também aqui |
| Fila offline | cache do Firestore (`src/lib/firebase.ts:44`), `merge` (`acoes.ts:655-660`) | a recusa derruba a gravação inteira, **com a carga** | nada novo: só depois das regras |
| Importar planilha | `importarMeso` (`acoes.ts:446`) | coach | não grava o campo |
| Cancelar treino | `cancelarTreino` (`acoes.ts:826`, `conversores.ts:341`) | já apaga `maquinas` | igual |

Não há outra fila: não criar uma.

## Contexto da série

- O aparelho gravado é o que vale naquela hora para o treino (cópia ou ajuste presencial), nunca o do plano atual.
- **Imutável depois da série feita:** corrigir a carga mantém o mesmo `maquina` e atualiza só `carga`.
- Refazer o peso do corpo regrava as cargas (`Treino.tsx`, `gravaPc`): regravar junto a `carga` de cada valor, sem trocar o aparelho.
- Apagar a carga apaga o valor (`deleteField`). Senão, um app antigo digitando o mesmo kg reaproveita contexto velho.
- **Não começar no meio:** só gravar se o exercício, naquele treino, ainda não tem carga ou já tem valores. Senão as séries anteriores viram `desconhecida`.
- Nunca preencher o passado com o aparelho atual.

## App antigo aberto

- Grava com `merge` sem o campo: **não apaga** os valores que já existem.
- Série nova em exercício que tem valores: `desconhecida`. Em exercício sem valores: continua como hoje.
- Mudou a carga: diverge, vira `desconhecida`. Certo.
- **Limite:** mesma carga refeita em outro aparelho pelo app antigo mantém o contexto velho. Não há como o leitor perceber.
- Cancelar em versão anterior ao campo deixa valores órfãos; sem carga eles são ignorados.
- O app atualiza sozinho (`vite.config.ts:77`), mas aba ou celular aberto e sem internet pode ficar antigo por dias.

## Ordem segura de publicação

O arquivo de regras é o mesmo para VFIT e Gislane, publicado em dois jobs (`deploy.yml:73`, `:119`), junto com o site. Por isso são publicações separadas:

1. **Regras** (as duas marcas): `maquinas` nas duas listas (`firestore.rules:470`, `:498`) e `d.get('maquinas', {}) is map` em `registroValido` (`:67`). Conferir as duas publicações.
2. **Leitores:** já prontos na candidata; publicar e esperar os apps atualizarem. Fechar antes o ranking (abaixo).
3. **Escritor com a chave desligada:** comportamento idêntico ao atual.
4. **Ligar:** decisão do dono, marca por marca.

**Volta atrás:** só desligar a chave. **Não voltar as regras**: a fila offline ainda pode ter `maquinas`, e a recusa perde a carga junto. Os dados gravados ficam e continuam legíveis.

## Testes exigidos

- Regras (`tests/rules.test.ts:754` hoje afirma a recusa): criar e atualizar com o campo; tipo errado recusado; gravação sem o campo em registro que já o tem.
- Chave desligada: documento gravado igual ao de hoje.
- Carga, dois lados, peso do corpo, apagar, cancelar: valor e carga sempre batem.
- Trocar aparelho no meio: séries feitas não mudam. Ligar no meio do treino: nada vira `desconhecida`.
- Offline e depois online; app antigo por cima (mesma carga e carga diferente); presencial e aluno no mesmo registro.
- As duas marcas, com dados sintéticos.

## GATE: ranking público com kg parcial (antes de ligar A2)

- O coach publica `volume4 = Math.round(volumeKg)` (`src/lib/rankingPublico.ts:30`, gravação em `RankingAlunos.tsx:196-210`).
- A tela do coach sabe que é parcial (`RankingAlunos.tsx:38`); o documento público não leva a marca. O aluno vê o número como completo, ou `0 kg` quando é desconhecido (`RankingAluno.tsx:20-22`).

| | 1. Campo novo `volumeParcial` | 2. Não publicar o kg quando parcial |
| --- | --- | --- |
| Regras | somar ao `hasOnly` (`firestore.rules:197`), opcional, `bool` | tirar `volume4` do `hasAll` (`:198`) |
| App antigo do aluno | mostra o número sem a marca | **quebra** (`volume4.toLocaleString` sem valor) |
| App antigo do coach | regrava sem a marca | regrava o número parcial |
| Custo | pequeno; nenhuma leitura ou gravação a mais | maior; o aluno some do quadro Volume |

**Feito: 1.** O documento parcial leva `volumeParcial: true` e `volume4: 0`. Nas regras, marca que existe não some: quem sai do parcial grava `false`.

**Não está protegido:**

- app antigo do coach que publica antes da primeira marca (ou depois de o documento ser apagado);
- app antigo do aluno: mostra `0 kg` com posição.

Nota: sobre documento marcado, o app antigo do coach é recusado, e o lote inteiro daquela gravação falha junto.

**Gate:** regras publicadas; depois app do coach e dos alunos atualizados; só então a escrita. A escrita de `maquinas` segue **bloqueada** até proposta própria.

## Decisões do dono (a decidir)

- **A decidir:** quando ligar a gravação, e em qual marca primeiro.
- **A decidir:** quem ligou o ranking com volume parcial continua ordenado pelo número parcial?
- **A decidir:** o aluno ou o coach pode corrigir o aparelho de uma série já feita?
- **A decidir:** aceitar o limite do app antigo (mesma carga, outro aparelho) ou esperar um prazo antes de ligar.
- **Provisório:** sem RIR comparável o motor não sugere progressão nova ([motor.md](motor.md#esforço-e-rir--provisório-2912)). A política definitiva fica a decidir.
- **A decidir:** peso livre (`maquina: null`) e exercício de texto livre comparam?
- **A decidir:** ordem dos exercícios e aquecimento entram na comparação? Hoje não há dado: nem a ordem em que cada série foi feita, nem marca de aquecimento.
