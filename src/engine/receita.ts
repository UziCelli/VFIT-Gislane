import type { AlvoVolume, Meso, OpReceita } from './tipos'
import { progressaoAutomatica, reduzirVolume } from './volume'

// Receita da progressão: tudo parte da semana base (a semana 1 do mesociclo, que no ciclo 2 em diante
// já nasce do pico do anterior). `antes` guarda a progressão como estava antes da primeira operação;
// cada aplicação refaz as operações em ordem a partir dela, então reaplicar nunca acumula.
// As operações nunca escrevem na semana 1 (de >= 2).

const mesmoAlvo = (a: AlvoVolume, b: AlvoVolume) => JSON.stringify(a) === JSON.stringify(b)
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
  return op.tipo === 'prog'
    ? progressaoAutomatica(meso, { pct: op.pct, de, ate: op.ate, alvo: op.alvo, pausas: op.pausas })
    : reduzirVolume(meso, { pct: op.pct, de, ate: op.ate, retorno: op.retorno, alvo: op.alvo })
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
  const ops = [...(r?.ops ?? []).filter((o) => !substitui(o, op)), op]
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
  const refeito = refazer(meso, r.antes, r.ops)
  const igual = JSON.stringify([refeito.progressao, refeito.progressaoExercicio ?? {}]) === JSON.stringify([meso.progressao, meso.progressaoExercicio ?? {}])
  return igual ? meso : fixarReceita(meso)
}
