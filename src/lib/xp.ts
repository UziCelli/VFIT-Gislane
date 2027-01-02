// XP e nível do ranking do coach (docs/plano-evolucao.md, "XP e nível"). Funções puras, calculadas no aparelho
// a partir de mesos, registros e contagens de cardio e check-in já carregados; nada é gravado.
// Reaproveita as fórmulas do motor (volume = Σ reps × kg em metricasExercicio, recordes em recordesDe,
// sequência em contarSeguidas): aqui só se filtra pela janela e se soma.
import { historicoExercicios, recordesDe, segunda, treinosFeitos, contarSeguidas, type MesoEvolucao, type RegistroEvolucao } from './evolucao'
import { diaSP } from './acesso'

// Pesos do XP. Mudar aqui muda o ranking inteiro (e o texto em docs/plano-evolucao.md).
export const PESOS_XP = {
  treino: 10, // por treino concluído na janela
  kgPorPonto: 500, // 1 ponto a cada 500 kg de volume de carga (arredondado para baixo)
  recorde: 25, // por recorde de carga na janela
  semanaSeguida: 20, // por semana seguida (sequência atual, até hoje)
  checkin: 5, // por check-in respondido (só a contagem; o conteúdo é dado de saúde e nunca é lido)
  cardio: 3, // por cardio registrado
} as const
// Nível n começa em XP_BASE_NIVEL × (n − 1)² de XP: nível = floor(√(xp / 50)) + 1.
export const XP_BASE_NIVEL = 50

// Janela em número de dia (diaSP): [inicio, fim), fim exclusivo.
export type Janela = { inicio: number; fim: number }
export type ExtrasXp = { checkins: number; cardios: number; cardioMin: number }
export type MetricasXp = ExtrasXp & {
  treinos: number
  volumeKg: number
  volumeDesconhecido?: true // nenhum kg medido e há série de nível: não mostrar como 0 (#528)
  volumeParcial?: true // há kg somado, mas uma máquina por série deixou séries de fora (#533): o quadro de volume não mostra o número
  recordes: number
  semanasSeguidas: number
}
export type LinhaXp = MetricasXp & { id: string; nome: string; xp: number; nivel: Nivel }
export type Nivel = { nivel: number; xpNoNivel: number; xpParaProximo: number; progresso: number }

// Quadro de volume: kg incompleto ou desconhecido não aparece nem ordena como completo; vai para o fim, sem posição (#533). Zero sem série de nível segue valendo.
export const semPosicaoVolume = (l: MetricasXp) => !!(l.volumeParcial || l.volumeDesconhecido)
export const valorVolume = (l: MetricasXp) => (semPosicaoVolume(l) ? -1 : l.volumeKg)
export const textoVolumeRanking = (l: MetricasXp, kg: (v: number) => string) =>
  l.volumeParcial ? 'Volume indisponível' : l.volumeDesconhecido ? '— sem kg medido' : kg(l.volumeKg)

// Semana de calendário começa na segunda (Brasília). `semanas` = 1 para a atual, 4 para as 4 últimas (atual incluída).
export function janelaSemanas(agora: Date, semanas: number): Janela {
  const atual = segunda(diaSP(agora.getTime()))
  return { inicio: atual - 7 * (semanas - 1), fim: atual + 7 }
}

export function nivelDe(xp: number): Nivel {
  const x = Math.max(0, Math.floor(xp))
  const nivel = Math.floor(Math.sqrt(x / XP_BASE_NIVEL)) + 1
  const base = XP_BASE_NIVEL * (nivel - 1) ** 2
  const xpParaProximo = XP_BASE_NIVEL * nivel ** 2 - base
  const xpNoNivel = x - base
  return { nivel, xpNoNivel, xpParaProximo, progresso: xpNoNivel / xpParaProximo }
}

export const xpDe = (m: MetricasXp) =>
  PESOS_XP.treino * m.treinos +
  Math.floor(m.volumeKg / PESOS_XP.kgPorPonto) +
  PESOS_XP.recorde * m.recordes +
  PESOS_XP.semanaSeguida * m.semanasSeguidas +
  PESOS_XP.checkin * m.checkins +
  PESOS_XP.cardio * m.cardios

const na = (dia: number | null, j: Janela): dia is number => dia != null && dia >= j.inicio && dia < j.fim

const VAZIO: ExtrasXp = { checkins: 0, cardios: 0, cardioMin: 0 }

// Métricas de um aluno na janela. `mesos` e `registros` já devem ser só do aluno (registros de outros mesos são ignorados).
// Sequência: a atual, calculada até `hoje` (não depende da janela).
export function metricasJanela(mesos: MesoEvolucao[], registros: RegistroEvolucao[], extras: ExtrasXp, janela: Janela, hoje: number): MetricasXp {
  const feitos = treinosFeitos(mesos, registros)
  const hist = historicoExercicios(mesos, registros)
  const ocorrencias = Object.values(hist).flat()
  const semanas = new Set(feitos.flatMap((f) => (f.dia == null ? [] : [segunda(f.dia)])))
  const naJanela = ocorrencias.filter((o) => o.conta && na(o.dia, janela))
  const volumeKg = Math.round(naJanela.reduce((s, o) => s + (o.volume ?? 0), 0) * 100) / 100
  return {
    treinos: feitos.filter((f) => na(f.dia, janela)).length,
    volumeKg,
    ...(!volumeKg && naJanela.some((o) => o.volumeEstimado || o.semEquivalencia) && { volumeDesconhecido: true as const }),
    // Série de máquina não confirmada deixa o volume incompleto mesmo com zero kg conhecido; nível confirmado segue a regra de cima.
    ...(naJanela.some((o) => (volumeKg && o.porSerie && (o.volumeEstimado || o.semEquivalencia)) || (o.semMaquina && o.semEquivalencia)) && { volumeParcial: true as const }),
    recordes: recordesDe(hist).filter((o) => o.conta && na(o.dia, janela)).length,
    semanasSeguidas: contarSeguidas(semanas, segunda(hoje)),
    ...extras,
  }
}

export type AlunoXp = { id: string; nome: string }
export type MesoXp = MesoEvolucao & { alunoId: string }
export type ChaveOrdem = 'xp' | 'volumeKg' | 'treinos' | 'semanasSeguidas' | 'recordes'

// Ordena do maior para o menor; empate pelo nome (pt-BR), para a lista não pular entre cargas.
export function ordenarPor<T extends { nome: string }>(linhas: T[], valor: (l: T) => number): T[] {
  return [...linhas].sort((a, b) => valor(b) - valor(a) || a.nome.localeCompare(b.nome, 'pt-BR'))
}

// Uma linha por aluno, em ordem de XP. `extras` por id do aluno (ausente = zeros).
export function rankingXp(alunos: AlunoXp[], mesos: MesoXp[], registros: RegistroEvolucao[], extras: Map<string, ExtrasXp>, janela: Janela, agora: Date): LinhaXp[] {
  const hoje = diaSP(agora.getTime())
  const linhas = alunos.map(({ id, nome }) => {
    const m = metricasJanela(mesos.filter((x) => x.alunoId === id), registros, extras.get(id) ?? VAZIO, janela, hoje)
    const xp = xpDe(m)
    return { id, nome, ...m, xp, nivel: nivelDe(xp) }
  })
  return ordenarPor(linhas, (l) => l.xp)
}
