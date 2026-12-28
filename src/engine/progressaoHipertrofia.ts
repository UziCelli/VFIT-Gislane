// Proposta explicável de hipertrofia na fase de progressão (#527, docs/epico-527/motor.md). Função pura e DESLIGADA:
// nada no app importa. A saída é uma proposta para o coach, nunca uma execução. Sem ML.
// Ordem decidida: (1) mais carga e menos reps; (2) mais reps com a carga recalculada; (3) próximo degrau com as mesmas
// séries e reps; (4) manter e explicar. Desempate (PROPOSTO): a menor mudança que passar.
import { arredondarNoAparelho, proximoValor, type Aparelho } from './aparelho'
import { cargaDaReferencia, parametrosIndefinidos, referencias, type EntradaReferencia, type Evidencia } from './referencia'

export const VERSAO_MOTOR = 'hipertrofia-1'

export interface EntradaHipertrofia extends EntradaReferencia {
  // undefined = não informado (abstém); true/'ruim' = a guarda vence.
  dor?: boolean
  restricao?: boolean
  recuperacao?: 'ok' | 'ruim'
  fase?: 'progressao' | 'manutencao' | 'polimento' | 'retorno'
  objetivo?: 'hipertrofia' | 'forca' | 'resistencia'
  estrategia?: 'acumulo' | 'intensificacao'
  base?: { series: number; reps: number; kg: number } // o que está prescrito hoje, na mesma máquina
  faixa?: { min: number; max: number } // reps por série
  repsMaxNoTempo?: number // maior nº de reps por série que cabe no tempo
  repsReservaMin?: number // esforço: reps que precisam sobrar
  aparelho?: Aparelho
}

export interface Alternativa { passo: 1 | 2 | 3; series: number; reps: number; kg: number; volume: number }
export type Motivo = 'VOLUME_MENOR' | 'SEM_DEGRAU' | 'SEM_EVIDENCIA' | 'FORA_DA_FAIXA' | 'FORA_DO_TEMPO'
export type Rejeitada = Omit<Alternativa, 'kg' | 'volume'> & { kg: number | null; volume: number | null; motivo: Motivo }

interface Rastro {
  volumeBase: number
  rejeitadas: Rejeitada[]
  referencia: 'consolidada' | 'provisoria'
  evidencias: Evidencia[]
  politica: string
  motor: string
}
export type Proposta =
  | { tipo: 'guarda'; codigo: 'DOR' | 'RESTRICAO' | 'RECUPERACAO_RUIM' }
  | { tipo: 'abstencao'; faltas: string[] }
  | (Rastro & { tipo: 'proposta'; alternativa: Alternativa })
  | (Rastro & { tipo: 'manter'; motivo: 'QUEDA_NA_ULTIMA_SESSAO' | 'SEM_ALTERNATIVA' })

const arred = (x: number) => Math.round(x * 1000) / 1000
const positivo = (x?: number) => x != null && Number.isFinite(x) && x > 0

function faltas(e: EntradaHipertrofia): string[] {
  const f = parametrosIndefinidos(e.politica)
  const falta = (ok: unknown, nome: string) => ok || f.push(`FALTA:${nome}`)
  falta(e.dor === false, 'dor')
  falta(e.restricao === false, 'restricao')
  falta(e.recuperacao, 'recuperacao')
  falta(e.fase, 'fase')
  falta(e.objetivo, 'objetivo')
  falta(e.estrategia, 'estrategia')
  falta(e.base && positivo(e.base.series) && positivo(e.base.reps) && positivo(e.base.kg), 'base')
  falta(e.faixa && positivo(e.faixa.min) && e.faixa.max >= e.faixa.min, 'faixa')
  falta(positivo(e.repsMaxNoTempo), 'tempo')
  falta(e.repsReservaMin != null && e.repsReservaMin >= 0, 'esforco')
  falta(e.aparelho, 'escala')
  if (!e.chaveAparelho) f.push('SEM_IDENTIDADE')
  if ((e.fase && e.fase !== 'progressao') || (e.objetivo && e.objetivo !== 'hipertrofia')) f.push('FORA_DO_ESCOPO')
  if (e.aparelho?.unidade === 'nivel') f.push('ESCALA_EM_NIVEL') // kg de nível é estimativa: não vira proposta em kg
  return f
}

// Primeiro degrau real acima / último degrau real que não passa de `kg`.
const degrauAcima = (ap: Aparelho, kg: number) => {
  const v = arredondarNoAparelho(ap, kg)
  return v > kg + 1e-9 ? v : proximoValor(ap, v, 1)
}
const degrauAte = (ap: Aparelho, kg: number) => {
  let v: number | null = arredondarNoAparelho(ap, kg)
  if (v > kg + 1e-9) v = proximoValor(ap, v, -1)
  return v != null && v <= kg + 1e-9 ? v : null
}

// Guardas de uma alternativa (null = passa). Exige a entrada completa (ver `proporHipertrofia`).
export function motivoDaAlternativa(e: EntradaHipertrofia, rm: number, reps: number, kg: number | null): Motivo | null {
  const { base, faixa } = e
  if (kg == null || degrauAte(e.aparelho!, kg) !== kg) return 'SEM_DEGRAU'
  if (kg * reps < base!.kg * base!.reps - 1e-9) return 'VOLUME_MENOR' // as séries são as mesmas
  if (reps < faixa!.min || reps > faixa!.max) return 'FORA_DA_FAIXA'
  if (reps > e.repsMaxNoTempo!) return 'FORA_DO_TEMPO'
  const teto = cargaDaReferencia(rm, reps, e.repsReservaMin)
  return teto == null || kg > teto + 1e-9 ? 'SEM_EVIDENCIA' : null
}

export function proporHipertrofia(e: EntradaHipertrofia): Proposta {
  if (e.dor) return { tipo: 'guarda', codigo: 'DOR' }
  if (e.restricao) return { tipo: 'guarda', codigo: 'RESTRICAO' }
  if (e.recuperacao === 'ruim') return { tipo: 'guarda', codigo: 'RECUPERACAO_RUIM' }
  const f = faltas(e)
  if (f.length) return { tipo: 'abstencao', faltas: f }
  const refs = referencias(e)
  // A evidência nova e superior vale para a próxima sessão, identificada como provisória; o recorde não governa.
  const usada = refs.provisoria ?? refs.consolidada
  if (!usada) return { tipo: 'abstencao', faltas: ['SEM_EVIDENCIA'] }

  const { series, reps: repsBase, kg: kgBase } = e.base!
  const ap = e.aparelho!
  const rejeitadas: Rejeitada[] = []
  const rastro: Rastro = {
    volumeBase: arred(series * repsBase * kgBase),
    rejeitadas,
    referencia: refs.provisoria ? 'provisoria' : 'consolidada',
    evidencias: usada.evidencias,
    politica: e.politica!.versao,
    motor: VERSAO_MOTOR,
  }
  // Queda isolada: manter, sem aumento. Reduzir por queda persistente depende de parâmetros ainda não definidos.
  if (refs.queda) return { ...rastro, tipo: 'manter', motivo: 'QUEDA_NA_ULTIMA_SESSAO' }
  const testar = (passo: 1 | 2 | 3, reps: number, kg: number | null, motivo = motivoDaAlternativa(e, usada.rm, reps, kg)): Proposta | null => {
    const volume = kg == null ? null : arred(series * reps * kg)
    if (!motivo) return { ...rastro, tipo: 'proposta', alternativa: { passo, series, reps, kg: kg!, volume: volume! } }
    rejeitadas.push({ passo, series, reps, kg, volume, motivo })
    return null
  }

  // 1) Mais carga, menos reps: do menor degrau para cima, com o máximo de reps que ainda é "menos".
  const tetoCurto = cargaDaReferencia(usada.rm, e.faixa!.min, e.repsReservaMin) ?? 0
  let kg = degrauAcima(ap, kgBase)
  while (kg != null) {
    for (let reps = Math.ceil(repsBase) - 1; reps >= e.faixa!.min; reps--) {
      const p = testar(1, reps, kg)
      if (p) return p
    }
    if (kg > tetoCurto) break // degraus ainda mais pesados não têm evidência
    kg = proximoValor(ap, kg, 1)
  }
  // 2) Mais reps, carga recalculada pela referência (sem passar da carga atual).
  for (let reps = Math.floor(repsBase) + 1; reps <= e.faixa!.max; reps++) {
    const teto = cargaDaReferencia(usada.rm, reps, e.repsReservaMin)
    // Fora da tabela de RM não há evidência (não é falta de degrau).
    const p = teto == null ? testar(2, reps, null, 'SEM_EVIDENCIA') : testar(2, reps, degrauAte(ap, Math.min(teto, kgBase)))
    if (p) return p
  }
  // 3) Próximo degrau, mesmas séries e reps. 4) Manter.
  return testar(3, repsBase, degrauAcima(ap, kgBase)) ?? { ...rastro, tipo: 'manter', motivo: 'SEM_ALTERNATIVA' }
}
