// Referências de força por exercício e máquina (#529/#527, docs/epico-527/rm.md). Função pura e DESLIGADA: nenhuma
// tela, gravação ou leitor do app importa este arquivo; o adaptador que lê os registros é o recorte A3.
// Três referências independentes (kg de 1RM estimado), nunca misturadas:
// - consolidada: o maior nível de sessão que `sessoesParaConsolidar` sessões da janela alcançaram (com a tolerância);
// - provisória: a sessão elegível mais recente, quando supera a consolidada (ou quando ainda não há consolidada);
// - recorde: a melhor série válida. Só exibição, não governa a progressão.
// Nível da sessão = o modelo pessoal existente (`ajustarRm`) com as séries dela; a ordem das séries não muda a base.
import { fracaoDoRM, LIMITE_DIGITACAO, logDesvio, REPS_MAX_ORIGEM, rmEstimado } from './rm'
import { ajustarRm, type PontoRm } from './rmPessoal'

export interface SerieInterpretada {
  sessao: string
  ordem: number // instante em semanas, como PontoRm.t: semana + (treino − 1) / frequência
  kg: number
  reps: number // reps feitas
  chaveAparelho: string // identidade + escala; '' = desconhecida
  modalidade: string // lado e forma de execução; só compara igual com igual
  comprovada: boolean
  motivoExclusao?: string // aquecimento, drop, polimento, isometria... (decidido pelo adaptador)
}

// Sem valor padrão de propósito: os três números estão PENDENTES no desenho.
export interface Politica {
  versao: string
  sessoesParaConsolidar?: number
  janelaSemanas?: number
  tolerancia?: number // fração do 1RM estimado
}

export interface EntradaReferencia {
  series: SerieInterpretada[] // de UM aluno e UM exercício
  corte: number // só entra série com ordem < corte
  chaveAparelho: string
  modalidade: string
  politica?: Politica
}

export interface Evidencia { sessao: string; kg: number; reps: number }
export interface Referencia { rm: number; evidencias: Evidencia[] }
export interface Referencias {
  consolidada: Referencia | null
  semConsolidada: string[] // códigos; vazio quando há consolidada
  provisoria: Referencia | null
  recorde: (Referencia & { kg: number; reps: number }) | null
  queda: boolean // a sessão mais recente ficou abaixo da consolidada além da tolerância
  excluidas: { sessao: string; kg: number; reps: number; motivo: string }[]
}

export function parametrosIndefinidos(p?: Politica): string[] {
  const ok = {
    versao: !!p?.versao,
    sessoesParaConsolidar: Number.isInteger(p?.sessoesParaConsolidar) && p!.sessoesParaConsolidar! >= 1,
    janelaSemanas: Number.isFinite(p?.janelaSemanas) && p!.janelaSemanas! > 0,
    tolerancia: Number.isFinite(p?.tolerancia) && p!.tolerancia! >= 0 && p!.tolerancia! < 1,
  }
  return Object.entries(ok).filter(([, v]) => !v).map(([k]) => `PARAMETRO_INDEFINIDO:${k}`)
}

function motivo(s: SerieInterpretada, e: EntradaReferencia): string | null {
  if (!(s.ordem < e.corte)) return 'APOS_CORTE'
  if (s.motivoExclusao) return s.motivoExclusao
  if (!s.comprovada) return 'NAO_COMPROVADA'
  if (!s.chaveAparelho) return 'SEM_IDENTIDADE'
  if (s.chaveAparelho !== e.chaveAparelho) return 'OUTRO_APARELHO'
  if (s.modalidade !== e.modalidade) return 'OUTRA_MODALIDADE'
  if (!(s.kg > 0 && Number.isFinite(s.kg))) return 'SEM_CARGA'
  if (!(s.reps >= 1 && s.reps <= REPS_MAX_ORIGEM)) return 'REPS_FORA_DA_TABELA'
  return null
}

export function referencias(e: EntradaReferencia): Referencias {
  const excluidas: Referencias['excluidas'] = []
  // Ordem canônica: a mesma entrada embaralhada dá a mesma saída (inclusive nas somas em ponto flutuante).
  const series = [...e.series].sort((a, b) => a.ordem - b.ordem || a.sessao.localeCompare(b.sessao) || a.kg - b.kg || a.reps - b.reps)
  const porSessao = new Map<string, PontoRm[]>()
  for (const s of series) {
    const m = motivo(s, e)
    if (m) excluidas.push({ sessao: s.sessao, kg: s.kg, reps: s.reps, motivo: m })
    else porSessao.set(s.sessao, [...(porSessao.get(s.sessao) ?? []), { t: s.ordem, sessao: s.sessao, kg: s.kg, reps: s.reps, serie: 0 }])
  }
  let recorde: Referencias['recorde'] = null
  const sessoes: (Referencia & { t: number })[] = []
  for (const [sessao, todos] of porSessao) {
    // O mesmo corte de digitação do `ajustarRm` (3 séries ou mais): o que ele descarta também não é recorde nem evidência.
    const desvios = todos.map((x) => logDesvio(x.kg, x.reps)!)
    const ord = [...desvios].sort((a, b) => a - b)
    const mediana = (ord[(ord.length - 1) >> 1] + ord[ord.length >> 1]) / 2
    const digitacao = (i: number) => todos.length >= 3 && Math.abs(desvios[i] - mediana) > LIMITE_DIGITACAO
    const pontos = todos.filter((_, i) => !digitacao(i))
    if (pontos.length) excluidas.push(...todos.filter((_, i) => digitacao(i)).map(({ kg, reps }) => ({ sessao, kg, reps, motivo: 'DIGITACAO_PROVAVEL' })))
    const evidencias = (pontos.length ? pontos : todos).map(({ kg, reps }) => ({ sessao, kg, reps }))
    // Séries incompatíveis entre si (o modelo descarta todas como digitação): a sessão não vira referência.
    const m = ajustarRm(todos)
    if (!m) {
      excluidas.push(...evidencias.map((x) => ({ ...x, motivo: 'SERIES_DIVERGENTES' })))
      continue
    }
    sessoes.push({ t: Math.max(...pontos.map((p) => p.t)), rm: Math.exp(m.nivelTabela), evidencias })
    for (const x of evidencias) {
      const rm = rmEstimado(x.kg, x.reps)!
      if (!recorde || rm > recorde.rm) recorde = { rm, kg: x.kg, reps: x.reps, evidencias: [x] }
    }
  }

  sessoes.sort((a, b) => a.t - b.t)
  const semConsolidada = parametrosIndefinidos(e.politica)
  const p = e.politica
  const janela = p?.janelaSemanas
  const recentes = janela && janela > 0 ? sessoes.filter((s) => e.corte - s.t <= janela) : sessoes
  let consolidada: Referencia | null = null
  if (!semConsolidada.length) {
    const apoio = (rm: number) => recentes.filter((s) => s.rm >= rm * (1 - p!.tolerancia!) - 1e-9)
    const nivel = [...recentes].sort((a, b) => b.rm - a.rm).find((s) => apoio(s.rm).length >= p!.sessoesParaConsolidar!)
    if (nivel) consolidada = { rm: nivel.rm, evidencias: apoio(nivel.rm).flatMap((s) => s.evidencias) }
    else semConsolidada.push('SESSOES_INSUFICIENTES')
  }
  const ultima = recentes[recentes.length - 1]
  const supera = ultima && (!consolidada || ultima.rm > consolidada.rm * (1 + p!.tolerancia!) + 1e-9)
  const queda = !!consolidada && ultima.rm < consolidada.rm * (1 - p!.tolerancia!) - 1e-9
  return { consolidada, queda, semConsolidada, provisoria: supera ? { rm: ultima.rm, evidencias: ultima.evidencias } : null, recorde, excluidas }
}

// kg (sem arredondar para a máquina) que a referência sustenta para `reps`, deixando `reserva` reps sobrando.
export function cargaDaReferencia(rm: number, reps: number, reserva = 0): number | null {
  const f = fracaoDoRM(reps + reserva)
  return f == null ? null : rm * f
}
