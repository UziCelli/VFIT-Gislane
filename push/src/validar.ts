import { deb64u } from './b64'
import { PROJETOS, type Projeto } from './jwt'
import { MAX_PILOTO, noPublico, type Contagem, type Publico } from './convite'

export type Inscricao = { endpoint: string; keys: { p256dh: string; auth: string } }

// Só servidores de push dos navegadores (Chrome/Android, Safari/iPhone, Firefox, Edge).
// Sem isso, um aluno poderia fazer o Worker chamar qualquer endereço da internet.
const HOSTS = ['fcm.googleapis.com', 'push.apple.com', 'push.services.mozilla.com', 'notify.windows.com']
const hostOk = (h: string) => HOSTS.some((d) => h === d || h.endsWith(`.${d}`))

const bytesOk = (s: unknown, tam: number, primeiro?: number) => {
  if (typeof s !== 'string') return false
  try {
    const b = deb64u(s)
    return b.length === tam && (primeiro === undefined || b[0] === primeiro)
  } catch {
    return false
  }
}

// Devolve só os campos usados, ou null se a inscrição não for válida.
export function validarInscricao(s: unknown): Inscricao | null {
  const o = s as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null
  if (!o || typeof o !== 'object' || typeof o.endpoint !== 'string' || o.endpoint.length > 1000 || !o.keys) return null
  let u: URL
  try {
    u = new URL(o.endpoint)
  } catch {
    return null
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || !hostOk(u.hostname)) return null
  if (!bytesOk(o.keys.p256dh, 65, 4) || !bytesOk(o.keys.auth, 16)) return null
  return { endpoint: o.endpoint, keys: { p256dh: o.keys.p256dh as string, auth: o.keys.auth as string } }
}

// fimEm em ms: entre agora+1 s e agora+15 min.
export const validarFimEm = (v: unknown, agora: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= agora + 1000 && v <= agora + 15 * 60_000

// uid do Firebase: começa com letra/número (barra '__vapid') e não tem ':' (não colide com o nome da Gislane).
export const uidOk = (u: unknown): u is string => typeof u === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(u)

// Nome da instância (Durable Object): VFIT = uid puro (o que já está no ar); Gislane = projeto:uid.
export const nomeDO = (projeto: Projeto, uid: string): string => (projeto === 'forca--app' ? uid : `${projeto}:${uid}`)

const TIPOS_MENSALIDADE = ['vence-3d', 'vence-hoje', 'atraso-1', 'atraso-3', 'atraso-6'] as const
// 'campanha-feedback' = convite da campanha de beta (#352): passa pelo interruptor e pelas regras do aluno na hora do envio.
const TIPOS_AVISO = [...TIPOS_MENSALIDADE, 'treino-hoje', 'antes-treino', 'anamnese', 'pesquisa', 'cardio-hoje', 'campanha-feedback'] as const
// `valor` (R$) e `venc` (AAAA-MM-DD) são opcionais e só valem nos avisos de mensalidade: entram no texto do aviso.
export type Aviso = { uid: string; tipo: (typeof TIPOS_AVISO)[number]; valor?: number; venc?: string }
// Item interno do lote do check-in (nunca vem da rota pública): o Worker mesmo agenda ao receber o "concluiu".
export type ItemCheckin = { uid: string; tipo: 'checkin'; mesoId: string; semana: number; treino: number; desde: number }
export type ItemAgenda = Aviso | ItemCheckin
export const ehTarefa = (t: ItemAgenda['tipo']): boolean => ['anamnese', 'pesquisa', 'cardio-hoje', 'checkin'].includes(t)
const ehMensalidade = (t: Aviso['tipo']): boolean => TIPOS_MENSALIDADE.some((x) => x === t)

// Corpo de /aviso-pagamento: projeto da lista, no máximo 20 avisos (limite de 50 subpedidos do plano grátis), só os tipos do contrato.
// Com `quando` (ms, de agora+1 min até agora+36 h) o Worker guarda e dispara na hora marcada (o agendador do GitHub
// atrasa horas; o alarme do Durable Object é pontual). `inicio: true` = 1º lote: troca o que já estava guardado para essa hora.
export function validarAvisos(c: unknown, agora = Date.now()): { projeto: Projeto; avisos: Aviso[]; quando?: number; inicio: boolean; limparDia?: string } | null {
  const o = c as { projeto?: unknown; avisos?: unknown; quando?: unknown; inicio?: unknown; limparDia?: unknown } | null
  const projeto = PROJETOS.find((p) => p === o?.projeto)
  if (!projeto || !Array.isArray(o?.avisos) || o.avisos.length > 20) return null
  const avisos: Aviso[] = []
  for (const a of o.avisos as { uid?: unknown; tipo?: unknown; valor?: unknown; venc?: unknown }[]) {
    const tipo = TIPOS_AVISO.find((t) => t === a?.tipo)
    if (!a || !uidOk(a.uid) || !tipo) return null
    const aviso: Aviso = { uid: a.uid, tipo }
    if (a.valor !== undefined || a.venc !== undefined) {
      // Extras só na mensalidade; valor entre R$ 0,01 e R$ 100.000 (centavos), data real.
      if (!ehMensalidade(tipo)) return null
      if (a.valor !== undefined) {
        if (typeof a.valor !== 'number' || !Number.isFinite(a.valor) || a.valor <= 0 || a.valor > 100_000) return null
        aviso.valor = Math.round(a.valor * 100) / 100
      }
      if (a.venc !== undefined) {
        if (typeof a.venc !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(a.venc) || Number.isNaN(Date.parse(`${a.venc}T00:00:00-03:00`))) return null
        aviso.venc = a.venc
      }
    }
    avisos.push(aviso)
  }
  const q = o.quando
  if (q === undefined) return o.limparDia === undefined ? { projeto, avisos, inicio: false } : null // limparDia só com quando
  if (typeof q !== 'number' || !Number.isInteger(q) || q < agora + 60_000 || q > agora + 36 * 3600_000) return null
  // `limparDia` (AAAA-MM-DD, Brasília): o robô pede para apagar os lotes pendentes desse dia antes de guardar este.
  const d = o.limparDia
  if (d !== undefined && (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(`${d}T00:00:00-03:00`)))) return null
  return { projeto, avisos, quando: q, inicio: o.inicio === true, ...(d !== undefined ? { limparDia: d as string } : {}) }
}

// Chaves da agenda ('ag:<quando>:<id>') cujo `quando` cai no dia `dia` (AAAA-MM-DD) de Brasília: [00:00, 24:00).
export function chavesDoDia(chaves: string[], dia: string): string[] {
  const de = Date.parse(`${dia}T00:00:00-03:00`)
  return chaves.filter((k) => {
    const q = Number(k.split(':')[1])
    return Number.isFinite(q) && q >= de && q < de + 86400_000
  })
}

// Agenda de avisos (instância '__agenda:<projeto>'): chaves 'ag:<quando com 13 dígitos>:<id>' = lote de até 20 avisos.
export const nomeAgenda = (projeto: Projeto): string => `__agenda:${projeto}`
export const prefixoAgenda = (quando: number): string => `ag:${String(quando).padStart(13, '0')}:`
const ATRASO_MAX = 3 * 3600_000
// Dado as chaves guardadas e a hora: qual lote disparar agora, quais jogar fora (mais de 3 h de atraso: o aviso
// perdeu o sentido) e para quando armar o próximo alarme (1 s depois, se ainda há lote vencido; senão a próxima hora marcada).
export function passoAgenda(chaves: string[], agora: number): { disparar?: string; descartar: string[]; alarme?: number } {
  const itens = chaves.map((k) => ({ k, quando: Number(k.split(':')[1]) })).sort((a, b) => a.quando - b.quando || a.k.localeCompare(b.k))
  const descartar = itens.filter((i) => !Number.isFinite(i.quando) || agora - i.quando > ATRASO_MAX).map((i) => i.k)
  const vivos = itens.filter((i) => !descartar.includes(i.k))
  const disparar = vivos[0] && vivos[0].quando <= agora ? vivos[0].k : undefined
  const resto = vivos.filter((i) => i.k !== disparar)
  return { disparar, descartar, alarme: resto[0] ? Math.max(resto[0].quando, agora + 1000) : undefined }
}

// Avisos de tarefa que o aluno já cumpriu não saem: cardio hoje (desde o início do dia) e check-in (até 4 h antes de `desde`).
export const CHECKIN_JANELA = 4 * 3600_000
export const pularTarefa = (tipo: ItemAgenda['tipo'], m: { cardioEm?: number; checkinEm?: number }, agora: number, desde = agora): boolean =>
  tipo === 'cardio-hoje' ? (m.cardioEm ?? 0) >= inicioDoDiaBrasilia(agora) : tipo === 'checkin' ? (m.checkinEm ?? 0) >= desde - CHECKIN_JANELA : false

// Meia-noite de Brasília (UTC-3, sem horário de verão) do dia de `agora`, em ms.
export const inicioDoDiaBrasilia = (agora: number): number => Math.floor((agora - 3 * 3600_000) / 86400_000) * 86400_000 + 3 * 3600_000

// Tipos de aviso que a pessoa liga/desliga em Conta (o descanso tem chave própria no aparelho).
// Aluno recebe: treino, mensalidade, pagamento-confirmado, lembrete, recado, orientacao. Coach recebe: iniciou, concluiu, comentou, cardio, checkin, pagou, remarcou, avaliacao, desmarcou, reposicao, video.
// 'convite' = convite da campanha de feedback (o aluno também recusa em Conta, para a conta toda).
export const TIPOS = ['treino', 'mensalidade', 'pagamento-confirmado', 'lembrete', 'tarefas', 'recado', 'concluiu', 'comentou', 'pagou', 'video', 'orientacao', 'iniciou', 'cardio', 'checkin', 'remarcou', 'avaliacao', 'desmarcou', 'reposicao', 'convite'] as const
export type Tipo = (typeof TIPOS)[number]
export const TIPOS_COACH = ['iniciou', 'concluiu', 'comentou', 'cardio', 'checkin', 'pagou', 'remarcou', 'avaliacao', 'desmarcou', 'reposicao'] as const
export type TipoCoach = (typeof TIPOS_COACH)[number]

// `desligados` de /inscrever: ausente = nada desligado; inválido = null.
export function validarDesligados(v: unknown): Tipo[] | null {
  if (v === undefined) return []
  if (!Array.isArray(v) || v.length > TIPOS.length) return null
  const tipos = v.map((t) => TIPOS.find((x) => x === t))
  return tipos.some((t) => !t) ? null : [...new Set(tipos as Tipo[])]
}

// Inscrições fixas de uma pessoa: uma por aparelho (até 3; entra a nova, sai a mais antiga). `d` = tipos desligados
// naquele aparelho. Antes era uma só por pessoa: celular e computador ficavam se revezando.
export type Fixa = { i: Inscricao; d: Tipo[]; em: number }
export const MAX_APARELHOS = 3
export const comAparelho = (lista: Fixa[], nova: Fixa): Fixa[] => [...lista.filter((f) => f.i.endpoint !== nova.i.endpoint), nova].slice(-MAX_APARELHOS)
// Sair da conta num aparelho tira só ele; sem endpoint (app antigo), tira todos.
export const semAparelho = (lista: Fixa[], endpoint?: string): Fixa[] => (endpoint ? lista.filter((f) => f.i.endpoint !== endpoint) : [])
export const alvosDe = (lista: Fixa[], tipo: Tipo): Fixa[] => lista.filter((f) => !f.d.includes(tipo))
export const endpointOk = (e: unknown): e is string => typeof e === 'string' && e.length >= 1 && e.length <= 1000

// Corpo de /esquecer (Limpeza LGPD): projeto da lista e de 1 a 20 uids.
// `midias` (opcional): ids dos documentos midias/{id} da pessoa, até 500 por chamada (20 letras/números cada).
export function validarEsquecer(c: unknown): { projeto: Projeto; uids: string[]; midias: string[] } | null {
  const o = c as { projeto?: unknown; uids?: unknown; midias?: unknown } | null
  const projeto = PROJETOS.find((p) => p === o?.projeto)
  if (!projeto || !Array.isArray(o?.uids) || o.uids.length < 1 || o.uids.length > 20 || !o.uids.every(uidOk)) return null
  const midias = o.midias ?? []
  if (!Array.isArray(midias) || midias.length > 500 || !midias.every((m) => typeof m === 'string' && /^[A-Za-z0-9]{20}$/.test(m))) return null
  return { projeto, uids: o.uids as string[], midias: midias as string[] }
}

// Treino e semana opcionais do /avisar-coach (só números pequenos, nunca texto): entram no aviso do coach ("Treino 2 · S3").
// Os dois ou nenhum; qualquer coisa fora do formato é ignorada (o aviso sai sem o detalhe).
// `mesoId` opcional (mesmo formato de id que uidOk): o toque abre a semana do meso, onde o coach vê sessões e anotações.
export function validarDetalhe(c: unknown): { treino: number; semana: number; mesoId?: string } | undefined {
  const o = c as { treino?: unknown; semana?: unknown; mesoId?: unknown } | null
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 99
  if (!o || !ok(o.treino) || !ok(o.semana)) return undefined
  return uidOk(o.mesoId) ? { treino: o.treino, semana: o.semana, mesoId: o.mesoId } : { treino: o.treino, semana: o.semana }
}

export const tipoCoachOk = (t: unknown): t is TipoCoach => TIPOS_COACH.some((x) => x === t)

// Texto livre numa linha só: caracteres de controle e espaços repetidos viram um espaço.
const umaLinha = (s: string) => s.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim()

// Corpo de /recado: até 15 alunos por chamada (cada um custa 2 subpedidos) e texto de 1 a 200 caracteres.
export function validarRecado(c: unknown): { alunoIds: string[]; texto: string } | null {
  const o = c as { alunoIds?: unknown; texto?: unknown } | null
  if (!o || !Array.isArray(o.alunoIds) || typeof o.texto !== 'string') return null
  const alunoIds = [...new Set(o.alunoIds as unknown[])]
  if (alunoIds.length < 1 || alunoIds.length > 15 || !alunoIds.every(uidOk)) return null
  const texto = umaLinha(o.texto)
  return texto.length < 1 || texto.length > 200 ? null : { alunoIds: alunoIds as string[], texto }
}

// Corpo de /push-ativos: de 1 a 15 uids (mesmo lote do /recado), sem repetidos.
export function validarAlunoIds(c: unknown): string[] | null {
  const ids = (c as { alunoIds?: unknown } | null)?.alunoIds
  if (!Array.isArray(ids)) return null
  const unicos = [...new Set(ids as unknown[])]
  return unicos.length >= 1 && unicos.length <= 15 && unicos.every(uidOk) ? (unicos as string[]) : null
}

// Nome do aluno no aviso ao coach: vem do perfil no Firestore, nunca do corpo do pedido.
export const nomeLimpo = (n: unknown): string => (typeof n === 'string' && umaLinha(n).slice(0, 60)) || 'Um aluno'

// Agenda só do check-in pendente: separada da '__agenda' para o `limparDia` do robô nunca apagar estes lotes.
export const nomeTarefas = (projeto: Projeto): string => `__tarefas:${projeto}`

// Instância que guarda os uids dos coaches do projeto ('__' na frente: nunca colide com uid).
export const nomeCoaches = (projeto: Projeto): string => `__coaches:${projeto}`

// Campanha de feedback do beta (convite). Interruptor do coach, por marca: a instância '__campanha:<projeto>' guarda o estado.
// Nasce DESLIGADA e falha fechada: sem estado, estado ilegível ou erro de leitura = não envia. Pausar não zera nenhum prazo
// (o prazo de 60 dias é por aluno e fica fora daqui) e não toca nos avisos operacionais (treino, mensalidade, check-in...).
export const nomeCampanha = (projeto: Projeto): string => `__campanha:${projeto}`
export type MudancaCampanha = { ativa: boolean; em: number }
// publico/piloto: quem a campanha convida (padrão: piloto vazio = ninguém). contagem: só números agregados da marca.
export type EstadoCampanha = { ativa: boolean; em: number; historico: MudancaCampanha[]; publico?: Publico; piloto?: string[]; contagem?: Contagem }
export const HISTORICO_CAMPANHA = 20

// Só o tipo de campanha passa pelo interruptor; os demais seguem como antes.
export const ehCampanha = (tipo: string): boolean => tipo.startsWith('campanha')
export const campanhaLigada = (e: Pick<EstadoCampanha, 'ativa'> | null | undefined): boolean => e?.ativa === true

// Hora do disparo: com a campanha desligada, os itens de campanha do lote são DESCARTADOS (o lote já é apagado antes do envio),
// nunca guardados para depois. Ao religar, nada antigo sai de uma vez. Ligada: só quem está no público.
export const filtrarCampanha = <T extends { tipo: string; uid?: string }>(avisos: T[], ligada: boolean, estado?: Pick<EstadoCampanha, 'publico' | 'piloto'> | null): T[] =>
  avisos.filter((a) => !ehCampanha(a.tipo) || (ligada && (estado === undefined || (!!a.uid && noPublico(estado, a.uid)))))

// Corpo de /campanha: `{}` só consulta; `{ ativa: boolean }` liga/pausa; `{ publico, piloto }` muda o público. O resto é inválido.
export type PedidoCampanha = { ativa?: boolean; publico?: Publico; piloto?: string[] }
export function validarCampanha(c: unknown): PedidoCampanha | null {
  if (c === null || c === undefined) return {}
  if (typeof c !== 'object' || Array.isArray(c)) return null
  const o = c as Record<string, unknown>
  if (Object.keys(o).some((k) => k !== 'ativa' && k !== 'publico' && k !== 'piloto')) return null
  const r: PedidoCampanha = {}
  if (o.ativa !== undefined) {
    if (typeof o.ativa !== 'boolean') return null
    r.ativa = o.ativa
  }
  if (o.publico !== undefined) {
    if (o.publico !== 'piloto' && o.publico !== 'todos') return null
    r.publico = o.publico
  }
  if (o.piloto !== undefined) {
    if (!Array.isArray(o.piloto) || o.piloto.length > MAX_PILOTO || !o.piloto.every(uidOk)) return null
    r.piloto = [...new Set(o.piloto as string[])]
  }
  // Ligar/pausar e mudar o público são pedidos separados (o botão de ligar nunca muda o público por engano).
  if (r.ativa !== undefined && (r.publico !== undefined || r.piloto !== undefined)) return null
  return r
}

// Nova mudança no estado. Repetir o mesmo valor não conta como mudança (não polui o histórico nem mexe na data).
// Público e contagens seguem como estão.
export function mudarCampanha(atual: EstadoCampanha | null | undefined, ativa: boolean, em: number): EstadoCampanha {
  if (atual && atual.ativa === ativa) return atual
  return { ...atual, ativa, em, historico: [{ ativa, em }, ...(atual?.historico ?? [])].slice(0, HISTORICO_CAMPANHA) }
}

// Troca o público sem ligar nem desligar (campanha nova nasce desligada).
export function mudarPublico(atual: EstadoCampanha | null | undefined, publico: Publico | undefined, piloto: string[] | undefined): EstadoCampanha {
  const base: EstadoCampanha = atual ?? { ativa: false, em: 0, historico: [] }
  return { ...base, ...(publico ? { publico } : {}), ...(piloto ? { piloto } : {}) }
}

// O que o app do coach recebe: estado, público e contagens (sem nenhum dado por aluno além da lista que ele mesmo escolheu).
export const respostaCampanha = (e: EstadoCampanha | null | undefined) => ({
  ativa: campanhaLigada(e),
  em: e?.em || null,
  historico: e?.historico ?? [],
  publico: e?.publico ?? 'piloto',
  piloto: e?.piloto ?? [],
  contagem: e?.contagem ?? {},
})
