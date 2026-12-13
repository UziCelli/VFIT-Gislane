import { isometrico } from './isometria'
import type { Meso } from './tipos'
import { limiteDe, subirSemanas } from './volume'

type Linhas = (number | null)[][]
const PCT_PADRAO = 5

// Mesociclo novo que recomeça do pico do anterior: a semana 1 do novo é a semana de pico do anterior
// (a progressão nunca guarda o polimento, que é sobreposição) e as demais voltam a subir.
// Isométricos ficam como estão. Exercícios que não existem no novo são ignorados.
// O teto de séries é o do anterior (#383): sem teto lá = sem teto aqui, para não trocar o regime da ficha sem pedido.
export function continuarDoPico(anterior: Meso, novo: Meso): Meso {
  const pct = novo.progressaoPct ?? PCT_PADRAO
  // Pico = semana de maior volume (soma das reps); empate fica com a mais tarde. Regressão no fim do ciclo não vira base.
  const soma = (l: (number | null)[]) => l.reduce<number>((a, r) => a + (r ?? 0), 0)
  const ultima = (l: Linhas) => {
    const ate = l.slice(0, anterior.semanas)
    return ate.reduce((melhor, x) => (soma(x) >= soma(melhor) ? x : melhor), ate[0] ?? l[l.length - 1])
  }
  const { receita: _receita, tetoSeries: _teto, ...semReceita } = novo
  const resultado: Meso = { ...semReceita, ...(anterior.tetoSeries != null && { tetoSeries: anterior.tetoSeries }) }
  // Semana 1 = `inicial`; as seguintes crescem `pct`% por semana (a mesma conta de progressaoAutomatica).
  const subir = (inicial: (number | null)[], semanas: number, limite: number): Linhas => subirSemanas(resultado, inicial, semanas, pct, limite)
  const { padrao, principais, auxiliares } = anterior.progressao
  const continuar = (l: Linhas | undefined) => {
    const base = l && ultima(l)
    return base ? subir(base, novo.semanas, limiteDe(novo)) : undefined
  }
  if (padrao) {
    const p = continuar(padrao)
    if (p) resultado.progressao = { ...novo.progressao, padrao: p }
  } else {
    // Meso antigo sem padrão: principais (posições 1–2) e auxiliares continuam separadas.
    const pr = continuar(principais), au = continuar(auxiliares)
    if (au && !pr) resultado.progressao = { ...novo.progressao, padrao: au }
    else if (pr && au) {
      const { padrao: _semPadrao, ...resto } = novo.progressao
      resultado.progressao = { ...resto, principais: pr, auxiliares: au }
    }
  }

  // Exercícios da divisão e das adições mantidas no novo meso.
  const slots = new Map([...novo.divisao.flat(), ...Object.values(novo.adicoes ?? {}).flat()].map((s) => [s.slotId, s]))
  const proprias: NonNullable<Meso['progressaoExercicio']> = {}
  for (const [slotId, linhas] of Object.entries(anterior.progressaoExercicio ?? {})) {
    const slot = slots.get(slotId)
    if (!slot || isometrico(slot) || !linhas.length) continue
    proprias[slotId] = subir(ultima(linhas), novo.semanas, limiteDe(novo, slot, linhas))
  }
  if (Object.keys(proprias).length) resultado.progressaoExercicio = { ...novo.progressaoExercicio, ...proprias }
  return resultado
}
