// Referências de força por exercício e máquina (#529/#527, docs/epico-527/rm.md). Função pura e DESLIGADA: nenhuma
// tela, gravação ou leitor do app importa este arquivo; o adaptador que lê os registros é o recorte A3.
// Três referências independentes (kg de 1RM estimado), nunca misturadas:
// - consolidada: o maior nível de sessão que `sessoesParaConsolidar` sessões confirmaram dentro de UMA janela, em qualquer
//   época. O tempo não a apaga nem rebaixa: só muda o `estado` (redução é decisão do coach, com critério ainda PENDENTE);
// - provisória: a sessão mais recente da janela, quando supera a consolidada (ou quando ainda não há consolidada);
// - recorde: a melhor série válida. Só exibição, não governa a progressão.
// Salto acima de `saltoMaximo` sobre o que o histórico já mostrou só vale depois que outra sessão da janela o repete.
// Nível da sessão = o modelo pessoal existente (`ajustarRm`) com as séries dela; a ordem das séries não muda a base.
import { fracaoDoRM, LIMITE_DIGITACAO, logDesvio, REPS_MAX_ORIGEM, rmEstimado } from './rm'
import { ajustarRm, type PontoRm } from './rmPessoal'

// Contexto da máquina NA ÉPOCA da série. Só `{ chave, unidade: 'kg' }` vale como kg: 'legado' (série de antes do registro de
// máquina), 'desconhecida' (registro ilegível ou que não confere) e nível ficam de fora. `chave` = identidade + escala.
export type MaquinaDaSerie = { chave: string; unidade: 'kg' | 'nivel' } | 'legado' | 'desconhecida'

export interface SerieInterpretada {
  sessao: string
  ordem: number // instante em semanas, como PontoRm.t: semana + (treino − 1) / frequência
  kg: number
  reps: number // reps feitas
  maquina: MaquinaDaSerie
  modalidade: string // lado e forma de execução; só compara igual com igual
  esforco: string // tipo de esforço (método, até a falha...); '' = desconhecido
  comprovada: boolean
  rir?: number // reps que ainda faria (0, 1, 2 ou 3 = 3 ou mais); ausente = não informado, nunca 0
  motivoExclusao?: string // aquecimento, drop, polimento, isometria... (decidido pelo adaptador)
}

// Sem valor padrão de propósito: os quatro números estão PENDENTES no desenho.
export interface Politica {
  versao: string
  sessoesParaConsolidar?: number
  janelaSemanas?: number
  tolerancia?: number // fração do 1RM estimado
  saltoMaximo?: number // fração: acima disso sobre o já visto, a sessão precisa ser repetida para valer
  soConsolidadaVigente?: boolean // a proposta usa só a consolidada, e vigente (a provisória não governa)
}

export interface EntradaReferencia {
  series: SerieInterpretada[] // de UM aluno e UM exercício
  corte: number // só entra série com ordem < corte
  chaveAparelho: string
  modalidade: string
  esforco: string
  politica?: Politica
}

export interface Evidencia { sessao: string; kg: number; reps: number; rir?: number }
export interface Referencia { rm: number; evidencias: Evidencia[] }
export interface Referencias {
  consolidada: Referencia | null
  estado: 'vigente' | 'sem_confirmacao_na_janela' | null // da consolidada; null = não há
  semConsolidada: string[] // códigos; vazio quando há consolidada
  provisoria: Referencia | null
  recorde: (Referencia & { kg: number; reps: number }) | null
  ultima: Referencia | null // a sessão mais recente da janela (a comparada em `queda` e `provisoria`)
  queda: boolean // a sessão mais recente ficou abaixo da consolidada além da tolerância
  excluidas: { sessao: string; kg: number; reps: number; motivo: string }[]
}

const naoNegativo = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0
// Resultado de conta que pode seguir adiante. NaN passa em toda comparação do tipo `kg > teto`, por isso é barrado aqui.
const positivo = (x: number) => Number.isFinite(x) && x > 0
// Limite de PROCESSAMENTO (não é critério de treino): acima disto o arredondamento de 0,001 kg perde precisão e estoura.
export const calculavel = (kg: number) => positivo(kg) && kg * 1000 <= Number.MAX_SAFE_INTEGER
const texto = (x: unknown): x is string => typeof x === 'string' && x !== ''
const rirValido = (x: unknown): x is number => x === 0 || x === 1 || x === 2 || x === 3

export function parametrosIndefinidos(p?: Politica): string[] {
  const ok = {
    versao: texto(p?.versao),
    sessoesParaConsolidar: Number.isSafeInteger(p?.sessoesParaConsolidar) && p!.sessoesParaConsolidar! >= 1,
    janelaSemanas: naoNegativo(p?.janelaSemanas) && p!.janelaSemanas! > 0,
    tolerancia: naoNegativo(p?.tolerancia) && p!.tolerancia! < 1,
    saltoMaximo: naoNegativo(p?.saltoMaximo),
  }
  return Object.entries(ok).filter(([, v]) => !v).map(([k]) => `PARAMETRO_INDEFINIDO:${k}`)
}

// Estrutura mínima da entrada; sem ela nada é calculado.
export function entradaInvalida(e: EntradaReferencia): string[] {
  const ok = {
    series: Array.isArray(e?.series),
    corte: Number.isFinite(e?.corte),
    chaveAparelho: typeof e?.chaveAparelho === 'string',
    modalidade: texto(e?.modalidade),
    esforco: texto(e?.esforco),
  }
  return Object.entries(ok).filter(([, v]) => !v).map(([k]) => `ENTRADA_INVALIDA:${k}`)
}

const serieValida = (s: SerieInterpretada) =>
  !!s && typeof s === 'object' && texto(s.sessao) && Number.isFinite(s.ordem) && typeof s.kg === 'number' && typeof s.reps === 'number'

function motivo(s: SerieInterpretada, e: EntradaReferencia): string | null {
  if (!(s.ordem < e.corte)) return 'APOS_CORTE'
  if (s.motivoExclusao) return s.motivoExclusao
  if (s.comprovada !== true) return 'NAO_COMPROVADA'
  const m = s.maquina
  if (m === 'legado') return 'LEGADO'
  if (!m || typeof m !== 'object' || (m.unidade !== 'kg' && m.unidade !== 'nivel')) return 'MAQUINA_DESCONHECIDA'
  if (m.unidade === 'nivel') return 'ESCALA_EM_NIVEL'
  if (!texto(m.chave)) return 'SEM_IDENTIDADE'
  if (m.chave !== e.chaveAparelho) return 'OUTRO_APARELHO'
  if (s.modalidade !== e.modalidade) return 'OUTRA_MODALIDADE'
  if (s.esforco !== e.esforco) return 'OUTRO_ESFORCO'
  if (!(s.reps >= 1 && s.reps <= REPS_MAX_ORIGEM && Number.isInteger(s.reps))) return 'REPS_FORA_DA_TABELA'
  if (!(s.kg > 0 && calculavel(rmEstimado(s.kg, s.reps)!))) return 'SEM_CARGA'
  return null
}

interface Sessao extends Referencia { sessao: string; t: number; pico: number }

// Separa o salto ainda sem repetição. `sessoes` em ordem de tempo.
function semSalto(sessoes: Sessao[], p: Politica) {
  let base: number | null = null
  const aceitas: Sessao[] = []
  const pendentes: Sessao[] = []
  const aceitar = (s: Sessao) => {
    aceitas.push(s)
    base = Math.max(base ?? 0, s.pico)
  }
  for (const s of sessoes) {
    for (let i = pendentes.length - 1; i >= 0 && s.t - pendentes[i].t <= p.janelaSemanas!; i--)
      if (s.pico >= pendentes[i].pico * (1 - p.tolerancia!) - 1e-9) aceitar(...pendentes.splice(i, 1) as [Sessao])
    if (base == null || s.pico <= base * (1 + p.saltoMaximo!) + 1e-9) aceitar(s)
    else pendentes.push(s)
  }
  return { aceitas: aceitas.sort((a, b) => a.t - b.t), pendentes }
}

// Maior nível que N sessões alcançaram dentro de uma mesma janela (busca binária: quanto menor o nível, mais sessões apoiam).
function consolidar(sessoes: Sessao[], p: Politica): Referencia | null {
  const n = p.sessoesParaConsolidar!
  const apoio = (rm: number) => {
    const a = sessoes.filter((s) => s.rm >= rm * (1 - p.tolerancia!) - 1e-9)
    for (let k = a.length - n; k >= 0; k--)
      if (a[k + n - 1].t - a[k].t <= p.janelaSemanas!) return a.filter((s) => s.t >= a[k].t && s.t - a[k].t <= p.janelaSemanas!)
    return null
  }
  const niveis = sessoes.map((s) => s.rm).sort((a, b) => b - a)
  let de = 0
  let ate = niveis.length
  while (de < ate) {
    const meio = (de + ate) >> 1
    if (apoio(niveis[meio])) ate = meio
    else de = meio + 1
  }
  return de < niveis.length ? { rm: niveis[de], evidencias: apoio(niveis[de])!.flatMap((s) => s.evidencias) } : null
}

export function referencias(e: EntradaReferencia): Referencias {
  const excluidas: Referencias['excluidas'] = []
  const vazio: Referencias = { consolidada: null, estado: null, semConsolidada: [], provisoria: null, recorde: null, ultima: null, queda: false, excluidas }
  const invalida = entradaInvalida(e)
  if (invalida.length) return { ...vazio, semConsolidada: invalida }
  const validas: SerieInterpretada[] = []
  for (const s of e.series) {
    if (serieValida(s)) validas.push(s)
    else excluidas.push({ sessao: String(s?.sessao ?? ''), kg: Number(s?.kg), reps: Number(s?.reps), motivo: 'SERIE_INVALIDA' })
  }
  // Ordem canônica: a mesma entrada embaralhada dá a mesma saída (inclusive nas somas em ponto flutuante).
  validas.sort((a, b) => a.ordem - b.ordem || a.sessao.localeCompare(b.sessao) || a.kg - b.kg || a.reps - b.reps || (a.rir ?? -1) - (b.rir ?? -1))
  const porSessao = new Map<string, (PontoRm & { rir?: number })[]>()
  for (const s of validas) {
    const m = motivo(s, e)
    if (m) {
      excluidas.push({ sessao: s.sessao, kg: s.kg, reps: s.reps, motivo: m })
      continue
    }
    if (!porSessao.has(s.sessao)) porSessao.set(s.sessao, [])
    porSessao.get(s.sessao)!.push({ t: s.ordem, sessao: s.sessao, kg: s.kg, reps: s.reps, serie: 0, ...(rirValido(s.rir) && { rir: s.rir }) })
  }
  const sessoes: Sessao[] = []
  for (const [sessao, todos] of porSessao) {
    // Uma sessão é um instante só (ver `ordem`): tempos diferentes nela são registro inconsistente.
    if (todos.some((x) => x.t !== todos[0].t)) {
      for (const { kg, reps } of todos) excluidas.push({ sessao, kg, reps, motivo: 'TEMPO_DIVERGENTE' })
      continue
    }
    // O mesmo corte de digitação do `ajustarRm` (3 séries ou mais): o que ele descarta também não é recorde nem evidência.
    const desvios = todos.map((x) => logDesvio(x.kg, x.reps)!)
    const ord = [...desvios].sort((a, b) => a - b)
    const mediana = (ord[(ord.length - 1) >> 1] + ord[ord.length >> 1]) / 2
    const digitacao = (i: number) => todos.length >= 3 && Math.abs(desvios[i] - mediana) > LIMITE_DIGITACAO
    const pontos = todos.filter((_, i) => !digitacao(i))
    if (pontos.length) for (const [i, { kg, reps }] of todos.entries()) if (digitacao(i)) excluidas.push({ sessao, kg, reps, motivo: 'DIGITACAO_PROVAVEL' })
    const evidencias: Evidencia[] = (pontos.length ? pontos : todos).map(({ kg, reps, rir }) => ({ sessao, kg, reps, ...(rir != null && { rir }) }))
    // Séries incompatíveis entre si (o modelo descarta todas como digitação): a sessão não vira referência.
    // Tempo zerado: dentro de uma sessão ele não muda o nível, e somar tempos gigantes estouraria a conta.
    const m = ajustarRm(todos.map((x) => ({ ...x, t: 0 })))
    if (!m) {
      for (const { rir: _, ...x } of evidencias) excluidas.push({ ...x, motivo: 'SERIES_DIVERGENTES' })
      continue
    }
    const rm = Math.exp(m.nivelTabela)
    if (!calculavel(rm)) {
      for (const { rir: _, ...x } of evidencias) excluidas.push({ ...x, motivo: 'NIVEL_INVALIDO' })
      continue
    }
    const t = todos[0].t
    const pico = evidencias.reduce((a, x) => Math.max(a, rmEstimado(x.kg, x.reps)!), 0)
    sessoes.push({ sessao, t, pico, rm, evidencias })
  }

  // Sem os parâmetros não há como dizer o que é novo, confirmado ou salto: nenhuma das três sai.
  const semConsolidada = parametrosIndefinidos(e.politica)
  if (semConsolidada.length) return { ...vazio, semConsolidada }
  const p = e.politica!
  sessoes.sort((a, b) => a.t - b.t || a.sessao.localeCompare(b.sessao))
  const { aceitas, pendentes } = semSalto(sessoes, p)
  for (const s of pendentes) for (const { rir: _, ...x } of s.evidencias) excluidas.push({ ...x, motivo: 'SALTO_A_CONFIRMAR' })

  let recorde: Referencias['recorde'] = null
  for (const s of aceitas)
    for (const x of s.evidencias) {
      const rm = rmEstimado(x.kg, x.reps)!
      if (!recorde || rm > recorde.rm) recorde = { rm, kg: x.kg, reps: x.reps, evidencias: [x] }
    }
  const recentes = aceitas.filter((s) => e.corte - s.t <= p.janelaSemanas!)
  const consolidada = consolidar(aceitas, p)
  if (!consolidada) semConsolidada.push('SESSOES_INSUFICIENTES')
  const piso = consolidada ? consolidada.rm * (1 - p.tolerancia!) - 1e-9 : 0
  const estado = !consolidada ? null : recentes.filter((s) => s.rm >= piso).length >= p.sessoesParaConsolidar! ? 'vigente' : 'sem_confirmacao_na_janela'
  const ultima = recentes[recentes.length - 1]
  const supera = ultima && (!consolidada || ultima.rm > consolidada.rm * (1 + p.tolerancia!) + 1e-9)
  const queda = !!consolidada && !!ultima && ultima.rm < piso
  return { consolidada, estado, ultima: ultima ? { rm: ultima.rm, evidencias: ultima.evidencias } : null, queda, semConsolidada, provisoria: supera ? { rm: ultima.rm, evidencias: ultima.evidencias } : null, recorde, excluidas }
}

// kg (sem arredondar para a máquina) que a referência sustenta para `reps`, deixando `reserva` reps sobrando.
export function cargaDaReferencia(rm: number, reps: number, reserva: number): number | null {
  const f = fracaoDoRM(reps + reserva)
  return f == null || !positivo(rm * f) ? null : rm * f
}
