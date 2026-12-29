// Proposta explicável de hipertrofia na fase de progressão (#527, docs/epico-527/motor.md). Função pura e DESLIGADA:
// nada no app importa. A saída é uma proposta para o coach, nunca uma execução. Sem ML.
// Ordem decidida: (1) mais carga e menos reps; (2) mais reps com a carga recalculada; (3) próximo degrau com as mesmas
// séries e reps; (4) manter e explicar. Desempate (PROPOSTO): a menor mudança que passar.
import { arredondarNoAparelho, problemasAparelho, proximoValor, type Aparelho } from './aparelho'
import { calculavel, cargaDaReferencia, entradaInvalida, parametrosIndefinidos, referencias, type EntradaReferencia, type Evidencia } from './referencia'
import { REPS_MAX_ALVO } from './rm'

export const VERSAO_MOTOR = 'hipertrofia-3'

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
const inteiro = (x: unknown, min = 1): x is number => Number.isSafeInteger(x) && (x as number) >= min
// Limite de PROCESSAMENTO (não é critério de treino): degraus que o passo 1 aceita percorrer. Máquina real fica na casa das centenas.
const TETO_DEGRAUS = 10_000

// Também de processamento: acima disto a conta de degraus perde precisão em ponto flutuante e os laços do aparelho não andam.
const contavel = (kg: number, incremento: number) => kg / incremento <= 1e12

// O catálogo confere a escala; aqui não importam nome e local. Incremento menor que 0,001 kg não existe nas contas do app.
const escalaValida = (ap: Aparelho) =>
  !problemasAparelho({ ...ap, id: 'x', nome: 'x', local: 'x' }).length &&
  (ap.unidade !== 'kg' || (ap.incremento >= 0.001 && [ap.incremento, ap.minimo ?? ap.incremento, ...(ap.complementos ?? [])].every((kg) => calculavel(kg) && contavel(kg, ap.incremento))))

function faltas(e: EntradaHipertrofia): string[] {
  const f = [...entradaInvalida(e), ...parametrosIndefinidos(e.politica)]
  const falta = (ok: unknown, nome: string) => ok || f.push(`FALTA:${nome}`)
  falta(e.dor === false, 'dor')
  falta(e.restricao === false, 'restricao')
  falta(e.recuperacao === 'ok', 'recuperacao')
  falta(['progressao', 'manutencao', 'polimento', 'retorno'].includes(e.fase!), 'fase')
  falta(['hipertrofia', 'forca', 'resistencia'].includes(e.objetivo!), 'objetivo')
  falta(['acumulo', 'intensificacao'].includes(e.estrategia!), 'estrategia')
  const b = e.base
  const passo = e.aparelho?.unidade === 'kg' && e.aparelho.incremento > 0 ? e.aparelho.incremento : null
  falta(b && inteiro(b.series) && inteiro(b.reps) && typeof b.kg === 'number' && b.kg > 0 && calculavel(b.series * b.reps * b.kg) && arred(b.series * b.reps * b.kg) > 0 && (!passo || contavel(b.kg, passo)), 'base')
  falta(e.faixa && inteiro(e.faixa.min) && inteiro(e.faixa.max, e.faixa.min), 'faixa')
  falta(inteiro(e.repsMaxNoTempo), 'tempo')
  falta(inteiro(e.repsReservaMin, 0), 'esforco')
  falta(e.aparelho && escalaValida(e.aparelho), 'escala')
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
  const teto = cargaDaReferencia(rm, reps, e.repsReservaMin!)
  return teto == null || kg > teto + 1e-9 ? 'SEM_EVIDENCIA' : null
}

// PROVISÓRIO (motor.md): o RIR é o indicador de esforço comparável. Contam as séries de evidência da referência usada,
// da consolidada e da sessão mais recente. Sem RIR em alguma, ou sessões com valores de RIR diferentes, não há sugestão
// nova (a prescrição atual continua). Nada converte RIR em reps.
function esforcoNaoSustenta(evidencias: Evidencia[]): 'FALTA:rir' | 'ESFORCO_NAO_COMPARAVEL' | null {
  if (evidencias.some((x) => x.rir == null)) return 'FALTA:rir'
  const porSessao = new Map<string, Set<number>>()
  for (const x of evidencias) porSessao.set(x.sessao, (porSessao.get(x.sessao) ?? new Set()).add(x.rir!))
  return new Set([...porSessao.values()].map((v) => [...v].sort().join())).size > 1 ? 'ESFORCO_NAO_COMPARAVEL' : null
}

export function proporHipertrofia(e: EntradaHipertrofia): Proposta {
  if (!e || typeof e !== 'object') return { tipo: 'abstencao', faltas: ['ENTRADA_INVALIDA'] }
  if (e.dor) return { tipo: 'guarda', codigo: 'DOR' }
  if (e.restricao) return { tipo: 'guarda', codigo: 'RESTRICAO' }
  if (e.recuperacao === 'ruim') return { tipo: 'guarda', codigo: 'RECUPERACAO_RUIM' }
  const f = faltas(e)
  if (f.length) return { tipo: 'abstencao', faltas: f }
  const refs = referencias(e)
  // A evidência nova e superior vale para a próxima sessão, identificada como provisória; o recorde não governa.
  // Com `soConsolidadaVigente` ela não governa: só a consolidada, e confirmada dentro da janela.
  const so = e.politica!.soConsolidadaVigente === true
  const provisoria = so ? null : refs.provisoria
  const usada = provisoria ?? refs.consolidada
  if (!usada) return { tipo: 'abstencao', faltas: [so ? 'SESSOES_INSUFICIENTES' : 'SEM_EVIDENCIA'] }
  const semConfirmacao: Proposta = { tipo: 'abstencao', faltas: ['REFERENCIA_SEM_CONFIRMACAO_NA_JANELA'] }
  if (so && refs.estado !== 'vigente') return semConfirmacao

  const { series, reps: repsBase, kg: kgBase } = e.base!
  const ap = e.aparelho!
  const rejeitadas: Rejeitada[] = []
  const rastro: Rastro = {
    volumeBase: arred(series * repsBase * kgBase),
    rejeitadas,
    referencia: provisoria ? 'provisoria' : 'consolidada',
    evidencias: usada.evidencias,
    politica: e.politica!.versao,
    motor: VERSAO_MOTOR,
  }
  const semEsforco = esforcoNaoSustenta([usada, refs.consolidada, refs.ultima].flatMap((r) => r?.evidencias ?? []))
  if (semEsforco) return { tipo: 'abstencao', faltas: [semEsforco] }
  // Queda isolada: manter, sem aumento. Reduzir por queda persistente depende de parâmetros ainda não definidos.
  if (refs.queda) return { ...rastro, tipo: 'manter', motivo: 'QUEDA_NA_ULTIMA_SESSAO' }
  // A consolidada continua visível, mas sem confirmação recente não sustenta proposta.
  if (!provisoria && refs.estado !== 'vigente') return semConfirmacao
  const testar = (passo: 1 | 2 | 3, reps: number, kg: number | null, motivo = motivoDaAlternativa(e, usada.rm, reps, kg)): Proposta | null => {
    const volume = kg == null ? null : arred(series * reps * kg)
    if (!motivo) return { ...rastro, tipo: 'proposta', alternativa: { passo, series, reps, kg: kg!, volume: volume! } }
    rejeitadas.push({ passo, series, reps, kg, volume, motivo })
    return null
  }

  // 1) Mais carga, menos reps: do menor degrau para cima, com o máximo de reps que ainda é "menos".
  const tetoCurto = cargaDaReferencia(usada.rm, e.faixa!.min, e.repsReservaMin!) ?? 0
  // Degraus a percorrer: da carga atual até a mais pesada com evidência (as plaquinhas multiplicam os degraus).
  const degraus = ap.unidade === 'kg' ? (Math.floor(Math.max(0, tetoCurto - kgBase) / ap.incremento) + 2) * 2 ** (ap.complementos?.length ?? 0) : 0
  if (degraus > TETO_DEGRAUS) return { tipo: 'abstencao', faltas: ['ESCALA_FINA_DEMAIS'] }
  let kg = degrauAcima(ap, kgBase)
  for (let i = 0; kg != null && i < degraus; i++) {
    // Acima da tabela de RM não há evidência: os laços de reps param nela.
    for (let reps = Math.min(repsBase - 1, REPS_MAX_ALVO); reps >= e.faixa!.min; reps--) {
      const p = testar(1, reps, kg)
      if (p) return p
    }
    if (kg > tetoCurto) break // degraus ainda mais pesados não têm evidência
    kg = proximoValor(ap, kg, 1)
  }
  // 2) Mais reps, carga recalculada pela referência (sem passar da carga atual).
  for (let reps = repsBase + 1; reps <= Math.min(e.faixa!.max, REPS_MAX_ALVO); reps++) {
    const teto = cargaDaReferencia(usada.rm, reps, e.repsReservaMin!)
    // Fora da tabela de RM não há evidência (não é falta de degrau).
    const p = teto == null ? testar(2, reps, null, 'SEM_EVIDENCIA') : testar(2, reps, degrauAte(ap, Math.min(teto, kgBase)))
    if (p) return p
  }
  // 3) Próximo degrau, mesmas séries e reps. 4) Manter.
  return testar(3, repsBase, degrauAcima(ap, kgBase)) ?? { ...rastro, tipo: 'manter', motivo: 'SEM_ALTERNATIVA' }
}
