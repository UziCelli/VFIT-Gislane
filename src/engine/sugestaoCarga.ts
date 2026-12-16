// Sugestão de carga do coach (#424, parte de #421). Função pura: diz "manter" ou uma faixa "subir X a Y%" para a próxima
// semana de um exercício. A carga continua sendo do aluno: isto é só um palpite para o coach aceitar ou ajustar (#425).
// Base: tabela de Nuzzo et al. 2023 (engine/rm.ts). Perto de 10 reps, 1 rep a mais que o alvo vale ~2,5% de carga e 2 reps
// valem ~5%, então a folga de reps do último treino vira a folga de carga. A tabela é de série até a falha; série parada
// antes dá folga menor que a real (lado seguro).
// Check-ins (Hooper & McLean): recuperação = sono + estresse + cansaço (3–15), mesmas faixas do resto do app
// (lib/historicoAluno.ts faixaMedia): média/3 abaixo de 2,5 baixa, abaixo de 3,5 média, senão boa.
// Regras (exemplos em docs/sugestao-carga.md, para o Celli aprovar):
// 1) Check-ins das últimas 2 semanas de treino: precisa de frequência × 2, nunca menos de 3. Abaixo disso: manter.
// 2) Último treino em outra máquina (#262): manter (não mistura máquinas).
// 3) Alguma série abaixo das reps do alvo: manter.
// 4) Recuperação baixa: manter. Média: sobe no máximo 2,5%. Boa: no máximo 5%.
// 5) Folga = menor folga entre as séries (a série mais justa manda). Sem folga de 2,5%: manter.
// 6) A faixa usa os degraus do equipamento (setas da Fase 1): de = primeiro degrau acima da carga, até = último degrau
//    dentro do limite. Se nem o primeiro degrau cabe no limite (ex.: halter de 12 para 14 kg = 16,7%): manter, com o motivo.
// 7) Degrau grande (decisão do Celli, 16/12): se todas as séries tiveram 3 reps ou mais acima do alvo, sugere o próximo
//    peso mesmo passando do limite (DEGRAU_GRANDE_REPS).
import { fracaoDoRM, REPS_MAX_ORIGEM } from './rm'

export const SUBIR_MIN = 0.025
export const SUBIR_MAX = 0.05
// Reps acima do alvo (em todas as séries) que liberam o próximo peso quando o degrau passa do limite.
export const DEGRAU_GRANDE_REPS = 3

export interface SerieUltima {
  kg: number // carga feita (total, como o aluno anotou)
  reps: number // reps feitas
  alvo: number // reps do alvo daquela série
}

export interface EntradaSugestaoCarga {
  series: SerieUltima[] // séries do último treino deste exercício
  outraMaquina?: boolean // true: o último treino foi em outra máquina (#262)
  recuperacoes: number[] // recuperação (3–15) de cada check-in das últimas 2 semanas de treino
  frequencia: number // treinos por semana
  subir: (kg: number) => number | null // próximo degrau acima (setas do equipamento); null = não há
  emNiveis?: boolean // máquina por níveis: % não se aplica
}

export type MotivoManter = 'poucosCheckins' | 'outraMaquina' | 'semSeries' | 'niveis' | 'repsAbaixo' | 'foraDaTabela' | 'recuperacaoBaixa' | 'semFolga' | 'passoGrande'

// Faixa de uma série, em kg, a partir da carga que ela teve.
export interface CargaDaSerie { base: number; de: number; ate: number }

// de/ate = faixa da S1; series = faixa de cada série (cargas diferentes, como numa pirâmide, sobem cada uma da sua).
export type SugestaoCarga =
  | { tipo: 'manter'; motivo: MotivoManter; texto: string }
  | { tipo: 'subir'; de: number; ate: number; dePct: number; atePct: number; series: CargaDaSerie[]; texto: string; degrauGrande?: boolean }

const pct = (x: number) => `${(Math.round(x * 1000) / 10).toLocaleString('pt-BR')}%`
const kg = (x: number) => `${x.toLocaleString('pt-BR', { maximumFractionDigits: 3 })} kg`
const arred = (x: number) => Math.round(x * 1000) / 1000
const manter = (motivo: MotivoManter, texto: string): SugestaoCarga => ({ tipo: 'manter', motivo, texto })

// Quantos check-ins a sugestão pede: 2 semanas × frequência, nunca menos de 3.
export const checkinsNecessarios = (frequencia: number) => Math.max(3, Math.max(0, Math.round(frequencia)) * 2)

export function sugerirCarga(e: EntradaSugestaoCarga): SugestaoCarga {
  const precisa = checkinsNecessarios(e.frequencia)
  const n = e.recuperacoes.filter((r) => Number.isFinite(r) && r >= 3 && r <= 15).length
  if (n < precisa) return manter('poucosCheckins', `Só ${n} de ${precisa} check-ins nas últimas 2 semanas de treino.`)
  if (e.outraMaquina) return manter('outraMaquina', 'O último treino foi em outra máquina.')
  if (e.emNiveis) return manter('niveis', 'Máquina por níveis: a sugestão em % ainda não vale para ela.')
  const comCarga = e.series.filter((s) => s.kg > 0 && Number.isFinite(s.kg) && Number.isFinite(s.reps) && Number.isFinite(s.alvo) && s.alvo >= 1)
  if (!comCarga.length) return manter('semSeries', 'Sem série registrada no último treino.')
  // Antes do limite da tabela: série abaixo do alvo é evidência mesmo com mais de 15 reps.
  const abaixo = comCarga.filter((s) => s.reps < s.alvo).length
  if (abaixo) return manter('repsAbaixo', `Ficou abaixo das reps em ${abaixo} de ${comCarga.length} séries.`)
  if (comCarga.some((s) => s.reps > REPS_MAX_ORIGEM || s.alvo > REPS_MAX_ORIGEM))
    return manter('foraDaTabela', `Série com mais de ${REPS_MAX_ORIGEM} reps: a tabela de RM não serve de base.`)
  const series = comCarga
  const validas = e.recuperacoes.filter((r) => Number.isFinite(r) && r >= 3 && r <= 15)
  const media = validas.reduce((a, b) => a + b, 0) / validas.length
  const nota = media / 3
  const rec = `recuperação ${(Math.round(media * 10) / 10).toLocaleString('pt-BR')}/15`
  if (nota < 2.5) return manter('recuperacaoBaixa', `Recuperação baixa nos check-ins (${rec}).`)
  const teto = nota < 3.5 ? SUBIR_MIN : SUBIR_MAX
  // Folga de cada série: quanto a carga caberia a mais para fazer só o alvo. A série mais justa manda.
  const folga = Math.min(...series.map((s) => fracaoDoRM(s.alvo, REPS_MAX_ORIGEM)! / fracaoDoRM(s.reps, REPS_MAX_ORIGEM)! - 1))
  if (folga < SUBIR_MIN - 1e-9) return manter('semFolga', 'Fez as reps do alvo sem sobra.')
  const limite = Math.min(teto, folga)
  // Cada série sobe a partir da própria carga (pirâmide: 100 e 80 kg não viram a mesma faixa).
  const porSerie: CargaDaSerie[] = []
  const sobra = Math.min(...series.map((s) => s.reps - s.alvo))
  let degrauGrande = false
  for (const [i, s] of series.entries()) {
    const base = s.kg
    const degraus: number[] = []
    let v = e.subir(base)
    for (let k = 0; v != null && v > base && k < 100; k++) {
      if (v > base * (1 + limite) + 1e-9) break
      degraus.push(arred(v))
      v = e.subir(v)
    }
    if (!degraus.length) {
      const prox = e.subir(base)
      if (prox != null && prox > base && sobra >= DEGRAU_GRANDE_REPS) {
        degrauGrande = true
        porSerie.push({ base, de: arred(prox), ate: arred(prox) })
        continue
      }
      const qual = series.length > 1 && new Set(series.map((x) => x.kg)).size > 1 ? ` da S${i + 1}` : ''
      return manter('passoGrande', prox != null && prox > base
        ? `O menor degrau${qual} (${kg(prox)}, +${pct(prox / base - 1)}) passa do limite de ${pct(limite)}; sobe quando fizer ${DEGRAU_GRANDE_REPS} reps ou mais acima do alvo.`
        : `Não há degrau acima desta carga${qual}.`)
    }
    porSerie.push({ base, de: degraus[0], ate: degraus[degraus.length - 1] })
  }
  // de/ate e os % são da S1; com cargas diferentes, a faixa de cada série está em `series`.
  const { de, ate, base: b1 } = porSerie[0]
  const dePct = arred(de / b1 - 1)
  const atePct = arred(ate / b1 - 1)
  const unica = new Set(porSerie.map((c) => c.base)).size === 1
  const kgs = de === ate ? kg(de) : `${kg(de)} a ${kg(ate)}`
  const quanto = dePct >= atePct ? pct(dePct) : `${pct(dePct)} a ${pct(atePct)}`
  const faixa = unica ? `subir ${quanto} (${kgs})` : `subir cada série a partir da própria carga (S1: ${kgs})`
  if (degrauGrande) {
    const porque = `fez ${DEGRAU_GRANDE_REPS} reps ou mais acima do alvo, então vale o próximo peso mesmo passando de ${pct(limite)}; ${rec}`
    return { tipo: 'subir', de, ate, dePct, atePct, series: porSerie, degrauGrande, texto: `${faixa[0].toUpperCase()}${faixa.slice(1)}: ${porque}.` }
  }
  const quem = teto === SUBIR_MIN ? `; ${rec}, então no máximo ${pct(SUBIR_MIN)}` : `; ${rec}`
  return { tipo: 'subir', de, ate, dePct, atePct, series: porSerie, texto: `${faixa[0].toUpperCase()}${faixa.slice(1)}: fez as reps com folga${quem}.` }
}
