// Notificação "Descanso acabou" mesmo com o app fechado: avisa o Worker da Cloudflare (push/)
// quando o descanso termina. Tudo opcional e silencioso: qualquer falha é ignorada para nunca quebrar o cronômetro.
const BASE = import.meta.env.VITE_PUSH_URL as string | undefined
const CHAVE_VAPID = 'forca-push-vapid'

export const b64uParaBytes = (s: string): Uint8Array<ArrayBuffer> => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

export const juntarUrl = (base: string, caminho: string) => base.replace(/\/+$/, '') + caminho

// A inscrição existente só serve se foi criada com a chave VAPID atual do Worker.
export function mesmaChave(atual: ArrayBuffer | null, vapid: string): boolean {
  if (!atual) return false
  const a = new Uint8Array(atual)
  const b = b64uParaBytes(vapid)
  return a.length === b.length && a.every((v, i) => v === b[i])
}

// Chave por aparelho: '0' = a pessoa desligou o aviso do fim do descanso (aba Conta).
export const CHAVE_AVISOS = 'forca-avisos-descanso'
export const avisosLigados = () => {
  try {
    return localStorage.getItem(CHAVE_AVISOS) !== '0'
  } catch {
    return true
  }
}

const disponivel = () =>
  !!BASE && typeof Notification !== 'undefined' && Notification.permission === 'granted' && 'serviceWorker' in navigator && 'PushManager' in window

async function chaveVapid(base: string): Promise<string> {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE_VAPID) ?? 'null') as [string, string] | null
    if (salvo?.[0] === base) return salvo[1]
  } catch {
    /* sem armazenamento */
  }
  const { publicKey } = (await (await fetch(juntarUrl(base, '/vapid'))).json()) as { publicKey: string }
  try {
    localStorage.setItem(CHAVE_VAPID, JSON.stringify([base, publicKey]))
  } catch {
    /* sem armazenamento */
  }
  return publicKey
}

async function inscricao(base: string): Promise<PushSubscription> {
  const reg = await navigator.serviceWorker.ready
  const chave = await chaveVapid(base)
  const atual = await reg.pushManager.getSubscription()
  if (atual && mesmaChave(atual.options.applicationServerKey, chave)) return atual
  await atual?.unsubscribe()
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uParaBytes(chave) })
}

// Authorization sempre; X-Firebase-AppCheck só se houver token (o Worker repassa ao Firestore).
export const cabecalhosPush = (token: string, appCheck?: string): Record<string, string> => ({
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
  ...(appCheck ? { 'X-Firebase-AppCheck': appCheck } : {}),
})

async function chamar(base: string, caminho: string, corpo: object) {
  const { auth, appCheck } = await import('./firebase') // só carrega o Firebase se for mesmo usar
  const token = await auth.currentUser?.getIdToken()
  if (!token) return
  let ac: string | undefined
  if (appCheck) {
    try {
      const { getToken } = await import('firebase/app-check')
      ac = (await getToken(appCheck, false)).token
    } catch {
      /* sem App Check: segue sem o cabeçalho */
    }
  }
  return fetch(juntarUrl(base, caminho), {
    method: 'POST',
    headers: cabecalhosPush(token, ac),
    body: JSON.stringify(corpo),
    keepalive: true,
  })
}

// As chamadas saem uma de cada vez e na ordem: um "cancelar" nunca é ultrapassado por um "agendar" mais lento.
let fila: Promise<unknown> = Promise.resolve()
let ultimo = 0
// 'feito' = o Worker respondeu de vez (aceitou ou recusou o pedido); 'falhou' = vale tentar de novo depois.
export type Envio = 'feito' | 'falhou' | 'outra-conta'
const enfileirar = (tarefa: () => Promise<Envio>) => {
  const r = fila.then(tarefa).catch((): Envio => 'falhou') // sem push: o cronômetro segue normal
  fila = r
  return r
}

// `conta`: uid de quem pediu; com outro logado, nada é enviado em nome dele.
async function enviar(base: string, caminho: string, corpo: object, conta?: string): Promise<Envio> {
  if (conta) {
    const { auth } = await import('./firebase')
    await auth.authStateReady()
    const uid = auth.currentUser?.uid
    if (uid !== conta) return uid ? 'outra-conta' : 'falhou'
  }
  const r = await chamar(base, caminho, corpo)
  if (!r) return 'falhou'
  return r.ok || (r.status >= 400 && r.status < 500 && ![401, 408, 429].includes(r.status)) ? 'feito' : 'falhou'
}

// fimEm: instante (ms desde 1970) em que o descanso acaba.
export function agendarPush(fimEm: number, conta?: string): Promise<Envio> {
  if (!disponivel() || !avisosLigados()) return Promise.resolve('feito')
  const base = BASE!
  const meu = ++ultimo
  return enfileirar(async () => {
    if (meu !== ultimo) return 'falhou' // já foi cancelado ou substituído
    const sub = await inscricao(base)
    if (meu !== ultimo) return 'falhou'
    return enviar(base, '/agendar', { subscription: sub.toJSON(), fimEm }, conta)
  })
}

export function cancelarPush(conta?: string): Promise<Envio> {
  if (!disponivel()) return Promise.resolve('feito')
  const base = BASE!
  ultimo++
  return enfileirar(() => enviar(base, '/cancelar', {}, conta))
}

// Avisos fixos (tudo menos o descanso): inscrição guardada no Worker. Cada tipo liga/desliga em Conta.
// Contrato em docs/plano-notificacoes.md. Os ids são os mesmos de push/src/validar.ts (TIPOS).
export const AVISOS_ALUNO = [
  ['treino', 'Treino novo pronto'],
  ['lembrete', 'Lembrete do treino do dia'],
  ['recado', 'Avisos do coach'],
  ['mensalidade', 'Vencimento da mensalidade'],
  ['pagamento-confirmado', 'Pagamento confirmado'],
  ['tarefas', 'Lembretes de tarefas (anamnese, opinião, cardio e check-in)'],
] as const
export const AVISOS_COACH = [
  ['iniciou', 'Aluno começou o treino'],
  ['concluiu', 'Aluno concluiu o treino'],
  ['comentou', 'Aluno escreveu uma anotação'],
  ['cardio', 'Aluno registrou cardio'],
  ['checkin', 'Aluno respondeu o check-in'],
  ['pagou', 'Aluno tocou em "Já paguei"'],
  ['remarcou', 'Aluno remarcou uma aula'],
  ['avaliacao', 'Aluno agendou uma avaliação'],
  ['desmarcou', 'Aluno desmarcou uma aula'],
  ['reposicao', 'Aluno marcou uma reposição'],
] as const
// Vídeos privados (#253): só aparecem em Conta quando a função estiver ligada (VIDEOS_PRIVADOS em lib/midias.ts).
export const AVISOS_VIDEO_ALUNO = [['orientacao', 'Orientação em vídeo do coach']] as const
export const AVISOS_VIDEO_COACH = [['video', 'Aluno enviou vídeo da execução']] as const
export type TipoAviso = (typeof AVISOS_ALUNO)[number][0] | (typeof AVISOS_COACH)[number][0] | (typeof AVISOS_VIDEO_ALUNO)[number][0] | (typeof AVISOS_VIDEO_COACH)[number][0]

// Por aparelho: lista dos tipos desligados. A chave antiga ('forca-avisos-coach' = '0') desligava treino e mensalidade juntos.
const CHAVE_DESLIGADOS = 'forca-avisos-desligados'
const CHAVE_ANTIGA = 'forca-avisos-coach'
export const lerDesligados = (novo: string | null, antigo: string | null): string[] => {
  try {
    const v: unknown = JSON.parse(novo ?? 'null')
    if (Array.isArray(v)) return v.filter((t) => typeof t === 'string')
  } catch {
    /* valor estragado: vale o padrão */
  }
  return antigo === '0' ? ['treino', 'mensalidade'] : []
}
export const avisosDesligados = (): string[] => {
  try {
    return lerDesligados(localStorage.getItem(CHAVE_DESLIGADOS), localStorage.getItem(CHAVE_ANTIGA))
  } catch {
    return []
  }
}

// Liga/desliga um tipo neste aparelho e manda a lista nova ao Worker.
export function trocarAviso(tipo: TipoAviso, ligado: boolean, coach = false) {
  const lista = avisosDesligados().filter((t) => t !== tipo)
  if (!ligado) lista.push(tipo)
  try {
    localStorage.setItem(CHAVE_DESLIGADOS, JSON.stringify(lista))
  } catch {
    /* sem armazenamento: vale só até fechar o app */
  }
  void inscreverAvisos(coach)
}

const CHAVE_INSCRITO = 'forca-avisos-inscrito'
const SETE_DIAS = 7 * 24 * 3600 * 1000
// Reenvia se mudou o uid, o endpoint ou as preferências, ou se passou 7 dias do último envio.
export const precisaInscrever = (salvo: unknown, uid: string, endpoint: string, agora: number, prefs = '') => {
  if (!Array.isArray(salvo)) return true
  const [u, e, t, p = ''] = salvo
  return u !== uid || e !== endpoint || p !== prefs || typeof t !== 'number' || agora - t >= SETE_DIAS
}

// coach = true: o Worker confere o papel e passa a mandar a este aparelho os avisos dos alunos.
export async function inscreverAvisos(coach = false) {
  if (!disponivel()) return
  const base = BASE!
  try {
    const { auth } = await import('./firebase')
    const uid = auth.currentUser?.uid
    if (!uid) return
    const sub = await inscricao(base)
    let salvo: unknown = null
    try {
      salvo = JSON.parse(localStorage.getItem(CHAVE_INSCRITO) ?? 'null')
    } catch {
      /* sem armazenamento: reenvia */
    }
    const agora = Date.now()
    const desligados = avisosDesligados()
    const prefs = `${coach ? 'c' : 'a'}:${[...desligados].sort().join(',')}`
    if (!precisaInscrever(salvo, uid, sub.endpoint, agora, prefs)) return
    const r = await chamar(base, '/inscrever', { subscription: sub.toJSON(), desligados, ...(coach && { coach: true }) })
    if (!r?.ok) return
    try {
      localStorage.setItem(CHAVE_INSCRITO, JSON.stringify([uid, sub.endpoint, agora, prefs]))
    } catch {
      /* sem armazenamento */
    }
  } catch {
    /* sem push: o app segue normal */
  }
}

// Ao sair da conta: este aparelho para de receber os avisos de quem saiu.
export async function desinscreverAvisos() {
  try {
    localStorage.removeItem(CHAVE_INSCRITO)
  } catch {
    /* sem armazenamento */
  }
  // Sem permissão de notificação este aparelho nunca se inscreveu: não há o que apagar.
  if (!disponivel()) return
  try {
    // Só este aparelho: quem usa celular e computador continua recebendo no outro.
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
    if (!sub) return
    await chamar(BASE!, '/desinscrever', { endpoint: sub.endpoint })
  } catch {
    /* sem rede: a inscrição deste aparelho fica no Worker até o endereço morrer (ou sair da lista de 3 aparelhos) */
  }
}

// Coach: avisa o aluno que o treino novo está pronto. Não grava nada no Firestore.
export async function avisarTreinoPronto(alunoId: string): Promise<'enviado' | 'sem-notificacoes' | 'erro'> {
  if (!BASE) return 'erro'
  try {
    const r = await chamar(BASE, '/treino-pronto', { alunoId })
    if (!r?.ok) return 'erro'
    return ((await r.json()) as { enviado?: boolean }).enviado ? 'enviado' : 'sem-notificacoes'
  } catch {
    return 'erro'
  }
}

// Aluno: avisa o coach (começou/concluiu o treino, anotação, cardio, check-in, tocou "Já paguei"). Silencioso: sem rede, o aviso
// se perde (o dado em si já foi gravado no Firestore). O Worker limita a 1 por tipo a cada 10 min.
// `sessao` (treino e semana, só números): o aviso do coach diz qual treino ("Ana concluiu o Treino 2 · S3").
export function avisarCoach(tipo: (typeof AVISOS_COACH)[number][0], sessao?: { treino: number; semana: number; mesoId?: string }) {
  if (!BASE) return
  chamar(BASE, '/avisar-coach', sessao ? { tipo, treino: sessao.treino, semana: sessao.semana, ...(sessao.mesoId && { mesoId: sessao.mesoId }) } : { tipo }).catch(() => {})
}

// Coach: depois de gravar o pagamento, avisa o aluno. Silencioso (o dado já está gravado). Só o coach do aluno passa no Worker.
export function avisarPagamentoConfirmado(alunoId: string) {
  if (!BASE) return
  chamar(BASE, '/pagamento-confirmado', { alunoId }).catch(() => {})
}

export const lotes = <T,>(lista: T[], n: number): T[][] => Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, i * n + n))

// Coach: aviso escrito para um ou vários alunos (15 por chamada). Devolve quantos receberam, ou null se nada pôde ser enviado.
export async function enviarRecado(alunoIds: string[], texto: string): Promise<number | null> {
  if (!BASE) return null
  let enviados = 0
  let algumOk = false
  for (const lote of lotes(alunoIds, 15)) {
    try {
      const r = await chamar(BASE, '/recado', { alunoIds: lote, texto })
      if (!r?.ok) continue
      algumOk = true
      enviados += ((await r.json()) as { enviados?: number }).enviados ?? 0
    } catch {
      /* segue para o próximo lote */
    }
  }
  return algumOk ? enviados : null
}

// Coach: quantos desses alunos têm notificações ativas (15 por chamada). null = não deu para contar (sem rede ou sem Worker).
export async function contarPushAtivos(alunoIds: string[]): Promise<number | null> {
  if (!BASE || !alunoIds.length) return null
  let ativos = 0
  for (const lote of lotes(alunoIds, 15)) {
    try {
      const r = await chamar(BASE, '/push-ativos', { alunoIds: lote })
      if (!r?.ok) return null // contagem parcial enganaria: melhor não mostrar
      ativos += ((await r.json()) as { ativos?: number }).ativos ?? 0
    } catch {
      return null
    }
  }
  return ativos
}

// Coach: interruptor da campanha de feedback desta marca (o Worker usa o projeto do token). Nasce desligada.
// null = não deu para ler/mudar (sem rede, sem Worker, sem permissão): quem chama trata como "desligada".
// publico: 'piloto' (só os alunos escolhidos) ou 'todos'. contagem: números agregados (convites, dispensas, recusas).
export type Publico = 'piloto' | 'todos'
export type ContagemCampanha = Partial<Record<'push' | 'app' | 'agoraNao' | 'naoConvidar' | 'reativou' | 'pausou', number>>
export type CampanhaApp = { ativa: boolean; em: number | null; historico: { ativa: boolean; em: number }[]; publico: Publico; piloto: string[]; contagem: ContagemCampanha }
export const campanhaDisponivel = (): boolean => !!BASE

const numeroOk = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
export function lerRespostaCampanha(j: { ativa?: unknown; em?: unknown; historico?: unknown; publico?: unknown; piloto?: unknown; contagem?: unknown }): CampanhaApp {
  const historico = Array.isArray(j.historico)
    ? j.historico.filter((h): h is { ativa: boolean; em: number } => typeof h?.ativa === 'boolean' && typeof h?.em === 'number')
    : []
  const contagem: ContagemCampanha = {}
  if (j.contagem && typeof j.contagem === 'object') {
    for (const k of ['push', 'app', 'agoraNao', 'naoConvidar', 'reativou', 'pausou'] as const) {
      const v = (j.contagem as Record<string, unknown>)[k]
      if (numeroOk(v)) contagem[k] = v
    }
  }
  return {
    ativa: j.ativa === true,
    em: typeof j.em === 'number' ? j.em : null,
    historico,
    publico: j.publico === 'todos' ? 'todos' : 'piloto',
    piloto: Array.isArray(j.piloto) ? j.piloto.filter((u): u is string => typeof u === 'string') : [],
    contagem,
  }
}

async function chamarCampanha(corpo: object): Promise<CampanhaApp | null> {
  if (!BASE) return null
  try {
    const r = await chamar(BASE, '/campanha', corpo)
    if (!r?.ok) return null
    return lerRespostaCampanha((await r.json()) as Record<string, unknown>)
  } catch {
    return null
  }
}
export const lerCampanha = (): Promise<CampanhaApp | null> => chamarCampanha({})
export const definirCampanha = (ativa: boolean): Promise<CampanhaApp | null> => chamarCampanha({ ativa })
export const definirPublico = (publico: Publico, piloto: string[]): Promise<CampanhaApp | null> => chamarCampanha({ publico, piloto })

// Aluno: convite da campanha (#352). 'abordar' = o app quer mostrar um convite agora (o Worker decide e registra);
// as outras ações guardam só a escolha do aluno (nunca o conteúdo da resposta). null = não deu para confirmar:
// quem chama NÃO mostra convite automático.
export type AcaoConvite = 'ver' | 'abordar' | 'respondeu' | 'pausar' | 'agora-nao' | 'nao-convidar' | 'reativar'
// `campanha`: só no 'ver' (campanha ligada e aluno no público); Worker antigo não manda = desligada.
export type RespostaConvite = { pode: boolean; nova: boolean; recusou: boolean; pausado: boolean; campanha?: boolean }
export async function pedirConvite(acao: AcaoConvite): Promise<RespostaConvite | null> {
  if (!BASE) return null
  try {
    const r = await chamar(BASE, '/convite', { acao })
    if (!r?.ok) return null
    const j = (await r.json()) as Record<string, unknown>
    return { pode: j.pode === true, nova: j.nova === true, recusou: j.recusou === true, pausado: j.pausado === true, campanha: j.campanha === true }
  } catch {
    return null
  }
}
