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
import { fracaoDoRM, REPS_MAX_ORIGEM } from './rm'

export const SUBIR_MIN = 0.025
export const SUBIR_MAX = 0.05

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

export type MotivoManter = 'poucosCheckins' | 'outraMaquina' | 'semSeries' | 'niveis' | 'repsAbaixo' | 'recuperacaoBaixa' | 'semFolga' | 'passoGrande'

export type SugestaoCarga =
  | { tipo: 'manter'; motivo: MotivoManter; texto: string }
  | { tipo: 'subir'; de: number; ate: number; dePct: number; atePct: number; texto: string }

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
  const series = e.series.filter((s) => s.kg > 0 && Number.isFinite(s.kg) && s.reps >= 1 && s.reps <= REPS_MAX_ORIGEM && s.alvo >= 1 && s.alvo <= REPS_MAX_ORIGEM)
  if (!series.length) return manter('semSeries', 'Sem série registrada no último treino.')
  const abaixo = series.filter((s) => s.reps < s.alvo).length
  if (abaixo) return manter('repsAbaixo', `Ficou abaixo das reps em ${abaixo} de ${series.length} séries.`)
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
  const base = series[0].kg
  const degraus: number[] = []
  let v = e.subir(base)
  for (let i = 0; v != null && v > base && i < 100; i++) {
    if (v > base * (1 + limite) + 1e-9) break
    degraus.push(arred(v))
    v = e.subir(v)
  }
  if (!degraus.length) {
    const prox = e.subir(base)
    return manter('passoGrande', prox != null && prox > base
      ? `O menor degrau (${kg(prox)}, +${pct(prox / base - 1)}) passa do limite de ${pct(limite)}.`
      : 'Não há degrau acima desta carga.')
  }
  const de = degraus[0]
  const ate = degraus[degraus.length - 1]
  const dePct = arred(de / base - 1)
  const atePct = arred(ate / base - 1)
  const faixa = de === ate ? `subir ${pct(dePct)} (${kg(de)})` : `subir ${pct(dePct)} a ${pct(atePct)} (${kg(de)} a ${kg(ate)})`
  const quem = teto === SUBIR_MIN ? `; ${rec}, então no máximo ${pct(SUBIR_MIN)}` : `; ${rec}`
  return { tipo: 'subir', de, ate, dePct, atePct, texto: `${faixa[0].toUpperCase()}${faixa.slice(1)}: fez as reps com folga${quem}.` }
}
