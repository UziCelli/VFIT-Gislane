import { isometrico, linhaIsometrica } from './isometria'
import { linhaPrescrita, prescreverSessao } from './sessao'
import type { AlvoVolume, Meso, Slot } from './tipos'
import { progressaoAutomatica, treinosDoAlvo } from './volume'

// Limite de tempo como trava da progressão automática (#383, fase 3). Desligada (operação sem `tempo`), nada aqui roda:
// o limite continua só como aviso. Ligada, um avanço que faria o treino passar do limite fica de fora (o exercício
// repete a semana anterior e segue progredindo dali). Nunca corta exercício, série ou descanso que já existe:
// tempo é teto, não meta a preencher. Treino que continua acima do limite fica como está e a prévia mostra o excesso.

type Linha = (number | null)[]
const soma = (l: Linha) => l.reduce<number>((a, r) => a + (typeof r === 'number' ? r : 0), 0)
const series = (l: Linha) => l.filter((r) => typeof r === 'number').length

// O plano, sem o que é do dia a dia: cópias congeladas de treinos já iniciados, sessões ajustadas no presencial e
// polimento (sobreposição que só encurta). Assim a trava não muda quando o aluno inicia um treino ou o coach aplica o
// polimento, e refazer a receita continua dando a mesma progressão. Cópias congeladas nunca mudam (são do histórico).
export function planoDoMeso(meso: Meso): Meso {
  const { prescricoesRegistradas: _r, prescricoesAnteriores: _a, historicoIncerto: _h, sessoes: _s, polimentos: _p, ...plano } = meso
  return plano
}
export const tempoDoPlano = (meso: Meso, semana: number, treino: number) => prescreverSessao(planoDoMeso(meso), semana, treino)?.tempoMin ?? 0

// Exercício da divisão dentro do alvo da operação. Nos alvos "todos" e por treino, linha própria que já existia antes
// da operação não é alvo (como em `aplicar`, de volume.ts): `ignorar` traz esses slotIds.
function noAlvo(alvo: AlvoVolume, ignorar: ReadonlySet<string>, treino: number, pos: number, slotId: string): boolean {
  if (alvo.tipo === 'todos') return !ignorar.has(slotId)
  if (alvo.tipo === 'treino' || alvo.tipo === 'treinos') return treinosDoAlvo(alvo).includes(treino) && !ignorar.has(slotId)
  if (alvo.tipo === 'exercicios') return alvo.slotIds.includes(slotId)
  return 'slotId' in alvo ? alvo.slotId === slotId : alvo.treino === treino && alvo.pos === pos
}

// Exercício do treino na semana: da divisão (pela posição), troca naquela semana que não usa a linha do exercício da
// divisão (`troca`: isométrica, ou de outra modalidade; a sessão usa a linha própria dela) ou adicionado naquela
// semana (só pelo slotId). Troca da mesma modalidade, não isométrica, segue a linha do exercício da divisão.
type Exercicio = { slot: Slot; pos?: number; troca?: true }
const exerciciosDoTreino = (m: Meso, semana: number, treino: number): Exercicio[] => [
  ...(m.divisao[treino - 1] ?? []).map((slot, i): Exercicio => {
    const troca = m.trocas?.[`${semana}-${treino}-${i + 1}`]
    // Troca entre isométricos sem linha própria herda a do exercício da divisão: segue como ele (mesmo alvo e linha).
    const herda = troca && isometrico(troca) && isometrico(slot) && !m.progressaoExercicio?.[troca.slotId]
    return troca && !herda && (isometrico(troca) || isometrico(slot)) ? { slot: troca, pos: i + 1, troca: true } : { slot, pos: i + 1 }
  }),
  ...(m.adicoes?.[`${semana}-${treino}`] ?? []).map((slot) => ({ slot })),
]
// Linha de um exercício numa semana, como `prescreverSessao` a resolve. Troca isométrica: linha própria, senão a do
// exercício da divisão quando ele também é isométrico, senão a isométrica. Troca de isométrico por dinâmico: linha
// própria, senão a padrão (auxiliares). Adicionado: linha própria, senão a padrão (auxiliares), senão a isométrica.
// Na troca e no adicionado a linha é a do próprio slot em todas as semanas, para comparar uma semana com a anterior
// e segurar sempre a mesma linha.
function linhaDe(m: Meso, semana: number, treino: number, e: Exercicio): Linha {
  const propria = m.progressaoExercicio?.[e.slot.slotId]?.[semana - 1]
  if (e.troca) {
    const planejado = m.divisao[treino - 1]?.[e.pos! - 1]
    if (!isometrico(e.slot)) return propria ?? (m.progressao.padrao ?? m.progressao.auxiliares)[semana - 1] ?? []
    return propria ?? (planejado && isometrico(planejado) ? linhaPrescrita(m, semana, treino, e.pos!) : linhaIsometrica())
  }
  if (e.pos != null) return linhaPrescrita(m, semana, treino, e.pos)
  return propria ?? (isometrico(e.slot) ? linhaIsometrica() : (m.progressao.padrao ?? m.progressao.auxiliares)[semana - 1] ?? [])
}
// Troca e adicionado entram no alvo só em "todos" (as outras operações não mexem neles) ou, já com linha própria,
// quando a operação os nomeia em "exercícios".
const adicionadoNoAlvo = (alvo: AlvoVolume, ignorar: ReadonlySet<string>, slotId: string) =>
  alvo.tipo === 'todos' ? !ignorar.has(slotId) : alvo.tipo === 'exercicios' && alvo.slotIds.includes(slotId)

// Avanços do treino na semana (volume maior que na anterior), na ordem em que ficam de fora. Ordem fixa, para a mesma
// ação dar sempre a mesma prévia: primeiro os que abrem série nova, depois os demais; em cada grupo, do último
// exercício para o primeiro (os principais vêm primeiro na divisão e são os últimos a perder o avanço).
function candidatos(m: Meso, alvo: AlvoVolume, ignorar: ReadonlySet<string>, semana: number, treino: number) {
  const lista = exerciciosDoTreino(m, semana, treino).flatMap((e) => {
    if (e.pos != null && !e.troca ? !noAlvo(alvo, ignorar, treino, e.pos, e.slot.slotId) : !adicionadoNoAlvo(alvo, ignorar, e.slot.slotId)) return []
    const agora = linhaDe(m, semana, treino, e)
    const antes = linhaDe(m, semana - 1, treino, e)
    return soma(agora) > soma(antes) ? [{ e, abre: series(agora) > series(antes) }] : []
  })
  return [...lista.filter((c) => c.abre).reverse(), ...lista.filter((c) => !c.abre).reverse()]
}

type OpTempo = { pct: number; de: number; ate: number; pausas?: number[]; alvo: AlvoVolume; limiteMin: number; ignorar?: readonly string[] }

// Segura o avanço: a semana vira cópia da anterior e as seguintes (até `ate`) progridem a partir dela, com o mesmo
// % e as mesmas pausas (a meta recomeça da linha segurada). O exercício passa a ter linha própria.
function segurar(m: Meso, e: Exercicio, treino: number, semana: number, op: OpTempo): Meso {
  const slotId = e.slot.slotId
  const seq = Array.from({ length: m.semanas }, (_, k) => [...linhaDe(m, k + 1, treino, e)])
  seq[semana - 1] = [...seq[semana - 2]]
  const novo: Meso = { ...m, progressaoExercicio: { ...m.progressaoExercicio, [slotId]: seq } }
  if (semana >= Math.min(op.ate, m.semanas)) return novo
  return progressaoAutomatica(novo, { pct: op.pct, de: semana + 1, ate: op.ate, pausas: op.pausas, alvo: { tipo: 'exercicios', slotIds: [slotId] } })
}

// Roda depois da progressão automática da mesma operação (mesmos pct/de/ate/pausas/alvo). Semana a semana e treino a
// treino, em ordem: treino acima do limite tem seus avanços segurados um a um até caber. Avanço que não encurta o
// treino não é segurado. Sem avanço para segurar, ou mesmo segurando todos, o treino fica acima e nada é cortado.
// Semana pausada já repete a anterior: fica sem ajuste.
export function limitarPorTempo(meso: Meso, op: OpTempo): Meso {
  const ignorar = new Set(op.ignorar ?? [])
  const pausas = op.pausas ?? []
  let m = meso
  for (let w = Math.max(2, op.de); w <= Math.min(op.ate, meso.semanas); w++) {
    if (pausas.includes(w)) continue
    for (let t = 1; t <= meso.frequencia; t++) {
      let tempo = tempoDoPlano(m, w, t)
      if (tempo <= op.limiteMin) continue
      for (const c of candidatos(m, op.alvo, ignorar, w, t)) {
        const segurado = segurar(m, c.e, t, w, op)
        const novo = tempoDoPlano(segurado, w, t)
        if (novo >= tempo) continue
        m = segurado
        tempo = novo
        if (tempo <= op.limiteMin) break
      }
    }
  }
  return m
}

export type CortesDeTempo = {
  // Avanço que ficou de fora para caber no limite (o exercício repete a semana anterior).
  segurados: { semana: number; treino: number; slotId: string; nome: string }[]
  // Treino que continua acima do limite: `tempo` é a estimativa (min); `excesso`, em minutos inteiros, como a tela mostra.
  acima: { semana: number; treino: number; tempo: number; excesso: number }[]
}

// Para a prévia: compara a mesma ação sem e com a trava. Segurado = o exercício avançava na semana sem a trava e,
// com ela, não avança. Acima = treinos do plano com a trava que ainda passam do limite (nada foi cortado neles).
export function cortesDeTempo(semTrava: Meso, comTrava: Meso, limiteMin: number): CortesDeTempo {
  const segurados: CortesDeTempo['segurados'] = []
  const acima: CortesDeTempo['acima'] = []
  for (let w = 1; w <= comTrava.semanas; w++) {
    for (let t = 1; t <= comTrava.frequencia; t++) {
      for (const e of w >= 2 ? exerciciosDoTreino(comTrava, w, t) : []) {
        const sobe = soma(linhaDe(semTrava, w, t, e)) > soma(linhaDe(semTrava, w - 1, t, e))
        const parou = soma(linhaDe(comTrava, w, t, e)) <= soma(linhaDe(comTrava, w - 1, t, e))
        const nome = (e.pos != null && !e.troca ? comTrava.trocas?.[`${w}-${t}-${e.pos}`]?.nome : undefined) ?? e.slot.nome
        if (sobe && parou) segurados.push({ semana: w, treino: t, slotId: e.slot.slotId, nome })
      }
      const tempo = tempoDoPlano(comTrava, w, t)
      if (tempo > limiteMin) acima.push({ semana: w, treino: t, tempo, excesso: Math.ceil(tempo) - limiteMin })
    }
  }
  return { segurados, acima }
}
