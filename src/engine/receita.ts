import type { AlvoVolume, Meso, OpReceita } from './tipos'
import { progressaoAutomatica, reduzirVolume } from './volume'

// Receita da progressão: tudo parte da semana base (a semana 1 do mesociclo, que no ciclo 2 em diante
// já nasce do pico do anterior). `antes` guarda a progressão como estava antes da primeira operação;
// cada aplicação refaz as operações em ordem a partir dela, então reaplicar nunca acumula.
// As operações nunca escrevem na semana 1 (de >= 2).

// JSON com as chaves em ordem: o Firestore devolve mapas em outra ordem da gravada.
const estavel = (v: unknown): string => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x))
const mesmoAlvo = (a: AlvoVolume, b: AlvoVolume) => estavel(a) === estavel(b)
const faixa = (o: OpReceita) => [Math.max(2, o.de), Math.min(o.ate, 99)] as const
const cruza = (a: OpReceita, b: OpReceita) => faixa(a)[0] <= faixa(b)[1] && faixa(b)[0] <= faixa(a)[1]
// A nova operação substitui a anterior do mesmo tipo e alvo que mexe nas mesmas semanas.
const substitui = (velha: OpReceita, nova: OpReceita) => velha.tipo === nova.tipo && mesmoAlvo(velha.alvo, nova.alvo) && cruza(velha, nova)

const sobre = (meso: Meso, antes: NonNullable<Meso['receita']>['antes']): Meso => {
  const { progressaoExercicio: _, ...resto } = meso
  return { ...resto, progressao: structuredClone(antes.progressao), ...(antes.progressaoExercicio && { progressaoExercicio: structuredClone(antes.progressaoExercicio) }) }
}

function executar(meso: Meso, op: OpReceita): Meso {
  const de = Math.max(2, op.de)
  // Roda com os parâmetros guardados na operação; o meso devolvido mantém os valores atuais de limite e %.
  // `teto` ausente na operação = receita antiga: roda com a distribuição original, sem teto, até um novo cálculo.
  const { tetoSeries: _t0, ...semTeto } = meso
  const base: Meso = { ...semTeto, ...(op.limite != null && { limiteReps: op.limite }), ...(op.teto != null && { tetoSeries: op.teto }), ...(op.tipo === 'red' && op.prog != null && { progressaoPct: op.prog }) }
  const r = op.tipo === 'prog'
    ? progressaoAutomatica(base, { pct: op.pct, de, ate: op.ate, alvo: op.alvo, pausas: op.pausas })
    : reduzirVolume(base, { pct: op.pct, de, ate: op.ate, retorno: op.retorno, alvo: op.alvo })
  const { limiteReps: _l, progressaoPct: _p, tetoSeries: _t, ...resto } = r
  return { ...resto, ...(meso.tetoSeries != null && { tetoSeries: meso.tetoSeries }), ...(meso.limiteReps != null && { limiteReps: meso.limiteReps }), ...(meso.progressaoPct != null && { progressaoPct: meso.progressaoPct }) }
}

function refazer(meso: Meso, antes: NonNullable<Meso['receita']>['antes'], ops: OpReceita[]): Meso {
  let m = sobre(meso, antes)
  for (const op of ops) m = executar(m, op)
  return { ...m, receita: { antes, ops } }
}

// Aplica uma operação a partir da base. Sem receita, a progressão atual vira o ponto de partida.
export function aplicarNaBase(meso: Meso, op: OpReceita): Meso {
  const r = meso.receita
  const antes = r?.antes ?? { progressao: meso.progressao, ...(meso.progressaoExercicio && { progressaoExercicio: meso.progressaoExercicio }) }
  // Linhas próprias criadas depois do ponto de partida (exercício novo) não nascem de nenhuma operação: ficam como estão.
  const antigas = r ? refazer(meso, antes, r.ops).progressaoExercicio ?? {} : meso.progressaoExercicio ?? {}
  const extras = Object.entries(meso.progressaoExercicio ?? {}).filter(([k]) => !(k in antigas) && !(k in (antes.progressaoExercicio ?? {})))
  // A nova operação toma o lugar da primeira que ela substitui (mesma posição); as outras que ela cobre saem.
  const antigas0 = r?.ops ?? []
  const pos = antigas0.findIndex((o) => substitui(o, op))
  const ops = pos < 0 ? [...antigas0, op] : antigas0.flatMap((o, i) => (i === pos ? [op] : substitui(o, op) ? [] : [o]))
  const novo = refazer(meso, antes, ops)
  return extras.length ? { ...novo, progressaoExercicio: { ...novo.progressaoExercicio, ...Object.fromEntries(extras) } } : novo
}

// Tira uma operação e refaz as outras a partir da base. Sem operações, volta ao ponto de partida.
export function removerDaReceita(meso: Meso, indice: number): Meso {
  const r = meso.receita
  if (!r || !r.ops[indice]) return meso
  const ops = r.ops.filter((_, i) => i !== indice)
  const novo = refazer(meso, r.antes, ops)
  if (ops.length) return novo
  const { receita: _, ...sem } = novo
  return sem
}

// Edição manual de linhas (ou de estrutura) invalida o recálculo: o que está na tela passa a ser o novo normal.
export function fixarReceita(meso: Meso): Meso {
  if (!meso.receita) return meso
  const { receita: _, ...sem } = meso
  return sem
}

// Receita só vale se refazê-la dá exatamente a progressão que está salva. Se outra ferramenta (conector,
// edição antiga) mexeu nas linhas depois, a receita ficou velha: some, e o que está salvo vira o novo normal.
export function validarReceita(meso: Meso): Meso {
  const r = meso.receita
  if (!r) return meso
  if (!r.antes?.progressao || !Array.isArray(r.ops)) return fixarReceita(meso)
  const refeito = refazer(meso, r.antes, r.ops)
  const igual = estavel([refeito.progressao, refeito.progressaoExercicio ?? {}]) === estavel([meso.progressao, meso.progressaoExercicio ?? {}])
  return igual ? meso : fixarReceita(meso)
}

// Mesmo conteúdo, ignorando a ordem das chaves e `progressaoExercicio` ausente = vazio (o editor grava {}).
export const mesosIguais = (a: Meso, b: Meso) =>
  estavel({ ...a, progressaoExercicio: a.progressaoExercicio ?? {} }) === estavel({ ...b, progressaoExercicio: b.progressaoExercicio ?? {} })
