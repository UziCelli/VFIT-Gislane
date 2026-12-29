// Sinais do topo da Evolução do coach (#395): até três evidências para decidir o próximo ajuste do treino.
// Só descreve o que mudou, com período e evidência. Nunca sugere subir ou baixar carga. Funções puras.
import { diaSP } from './acesso'
import { somaRecuperacao, type Checkin } from './checkin'
import { historicoExercicios, mesmaSessao, nivelPorSerie, partes, segunda, treinosFeitos, type MesoEvolucao, type RegistroEvolucao, type TreinoFeito } from './evolucao'
import { faixaMedia } from './historicoAluno'

// bom = progresso; neutro = estável; atencao = pede olhar; semDados = falta dado para comparar (nunca vira alerta).
export type EstadoSinal = 'bom' | 'neutro' | 'atencao' | 'semDados'
export type Periodo = { de: number; ate: number } // diaSP, inclusive

export type SinalAdesao = { estado: EstadoSinal; feitos: number; previstos: number; periodo: Periodo }

export type Comparacao = { nome: string; aparelho?: string; aparelhoNome?: string; antes: number; agora: number; dia: number }
export type SinalDesempenho = {
  estado: EstadoSinal
  periodo: Periodo
  subiram: Comparacao[]
  mantiveram: Comparacao[]
  cairam: Comparacao[]
  // Exercícios feitos no período cuja carga anterior foi em outro aparelho (ou sem aparelho definido): não comparados.
  outroAparelho: string[]
}

export type SinalCheckin = { estado: EstadoSinal; checkin: Checkin | null; diasAtras: number | null; recuperacao: number | null }

export type Sinais = { adesao: SinalAdesao; desempenho: SinalDesempenho; checkin: SinalCheckin }

const SEMANAS = 4
export const CHECKIN_ANTIGO_DIAS = 14 // mais velho que isso não serve para decidir o próximo treino
const ADESAO_BOA = 0.8
const diaInicio = (iso: string) => diaSP(Date.parse(`${iso.slice(0, 10)}T00:00-03:00`))

// As 4 últimas semanas completas (segunda a domingo). A semana em curso fica fora: ainda não dá para cobrar o previsto dela.
export function janelaAdesao(hoje: number): Periodo {
  const ate = segunda(hoje) - 1
  return { de: ate - 7 * SEMANAS + 1, ate }
}

// Realizado × previsto: frequência do meso que cobre cada semana da janela. Treinos feitos = concluídos (não correção).
export function sinalAdesao(mesos: MesoEvolucao[], registros: RegistroEvolucao[], hoje: number): SinalAdesao {
  const periodo = janelaAdesao(hoje)
  let previstos = 0
  for (let s = periodo.de; s <= periodo.ate; s += 7) {
    // O meso mais recente que cobre a semana (se dois se sobrepõem, vale o último a começar).
    const cobre = mesos
      .filter(({ meso }) => { const ini = diaInicio(meso.inicio); return ini <= s + 6 && ini + 7 * meso.semanas - 1 >= s })
      .sort((a, b) => b.meso.inicio.localeCompare(a.meso.inicio))[0]
    previstos += cobre?.meso.frequencia ?? 0
  }
  const feitos = treinosFeitos(mesos, registros).filter((f) => f.dia != null && f.dia >= periodo.de && f.dia <= periodo.ate).length
  const estado: EstadoSinal = previstos === 0 ? 'semDados' : feitos / previstos >= ADESAO_BOA ? 'bom' : 'atencao'
  return { estado, feitos, previstos, periodo }
}

// Carga máxima do último treino de cada exercício nas últimas 4 semanas contra o treino anterior NO MESMO APARELHO
// (o do último treino). Primeira vez no exercício, ou só nesse aparelho, não compara. Correções de carga contam, como nos recordes.
export function sinalDesempenho(mesos: MesoEvolucao[], registros: RegistroEvolucao[], hoje: number): SinalDesempenho {
  const periodo = { de: hoje - 7 * SEMANAS + 1, ate: hoje }
  const out: SinalDesempenho = { estado: 'semDados', periodo, subiram: [], mantiveram: [], cairam: [], outroAparelho: [] }
  for (const [nome, todas] of Object.entries(historicoExercicios(mesos, registros))) {
    // #533: separa por aparelho antes de tirar o nível; a parte em kg de um treino misto continua valendo.
    const comCarga = partes(todas).filter((o) => o.cargaMax != null && o.cargaMax > 0 && !nivelPorSerie(o))
    // A sessão mais recente manda, mesmo sem nada em kg (nível ou máquina não confirmada): nunca volta a uma antiga.
    const ultima = todas.filter((o) => o.porSerie || (o.cargaMax != null && o.cargaMax > 0)).at(-1)
    if (!ultima || ultima.dia == null || ultima.dia < periodo.de || ultima.dia > periodo.ate) continue
    const u = comCarga.at(-1)
    const daUltima = !!u && mesmaSessao(u, ultima)
    const a = daUltima ? comCarga.slice(0, -1).reverse().find((o) => (o.aparelho ?? '') === (u.aparelho ?? '')) : undefined
    // Série de máquina não confirmada pode ser a mais pesada: não se compara a sessão que a tem.
    const incerta = (s: TreinoFeito) => todas.some((o) => o.semMaquina && mesmaSessao(o, s))
    if (!u || !a || incerta(ultima) || incerta(a)) {
      // Havia carga antes, mas não dá para comparar (outro aparelho, só nível ou máquina não confirmada).
      if (comCarga.length > (daUltima ? 1 : 0)) out.outroAparelho.push(nome)
      continue
    }
    const c: Comparacao = { nome, antes: a.cargaMax!, agora: u.cargaMax!, dia: ultima.dia, ...(u.aparelho && { aparelho: u.aparelho }), ...(u.aparelhoNome && { aparelhoNome: u.aparelhoNome }) }
    ;(c.agora > c.antes ? out.subiram : c.agora < c.antes ? out.cairam : out.mantiveram).push(c)
  }
  const recente = (a: Comparacao, b: Comparacao) => b.dia - a.dia || a.nome.localeCompare(b.nome)
  out.subiram.sort(recente)
  out.mantiveram.sort(recente)
  out.cairam.sort(recente)
  out.estado = out.cairam.length ? 'atencao' : out.subiram.length ? 'bom' : out.mantiveram.length ? 'neutro' : 'semDados'
  return out
}

// Último check-in de recuperação. Velho demais (ou nenhum) = sem dados, nunca alerta.
export function sinalCheckin(checkins: Checkin[], hoje: number): SinalCheckin {
  const ultimo = [...checkins].filter((c) => c.em).sort((a, b) => b.em!.toMillis() - a.em!.toMillis())[0] ?? null
  if (!ultimo) return { estado: 'semDados', checkin: null, diasAtras: null, recuperacao: null }
  const diasAtras = Math.max(0, hoje - diaSP(ultimo.em!.toMillis()))
  const recuperacao = somaRecuperacao(ultimo)
  const f = faixaMedia(recuperacao, 15)
  const estado: EstadoSinal = diasAtras > CHECKIN_ANTIGO_DIAS ? 'semDados' : f === 'baixa' ? 'atencao' : f === 'boa' ? 'bom' : 'neutro'
  return { estado, checkin: ultimo, diasAtras, recuperacao }
}

export function sinaisEvolucao(mesos: MesoEvolucao[], registros: RegistroEvolucao[], checkins: Checkin[], agora: Date): Sinais {
  const hoje = diaSP(agora.getTime())
  return { adesao: sinalAdesao(mesos, registros, hoje), desempenho: sinalDesempenho(mesos, registros, hoje), checkin: sinalCheckin(checkins, hoje) }
}
