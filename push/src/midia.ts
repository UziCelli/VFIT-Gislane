// Vídeos privados do treino (#253): execução do aluno e orientação falada do coach. Funções puras + leituras do
// Firestore com o token de quem chama (as regras de `midias/{id}` decidem quem vê; nenhum segredo novo).
// O arquivo fica em partes de 1 MiB numa instância `Midia` por vídeo (Durable Object SQLite, plano grátis).
// Contrato e custos: docs/plano-videos.md.
import { b64u, deb64u } from './b64'
import { appCheckOk } from './acesso'
import { PROJETOS, type Projeto } from './jwt'
import { fimCiclo, ORFAO_MS, RETENCAO_DIAS } from './prazos'
import { uidOk } from './validar'

export const PARTE = 1024 * 1024
// Teto por arquivo: 90 s de orientação gravada no app (~1,2 Mbit/s) dá ~14 MB; vídeo da galeria do aluno até 50 MB.
export { ORFAO_MS, RETENCAO_DIAS }
export const MAX_BYTES = 50 * 1024 * 1024
export const MIMES = ['video/mp4', 'video/webm', 'video/quicktime'] as const
export type Mime = (typeof MIMES)[number]
// Link assinado para o <video>: curto, só para tocar agora.
export const LINK_MS = 10 * 60_000
// Teto global de bytes guardados (a conta grátis tem 5 GB; sobra folga para o resto do Worker).
export const TETO_TOTAL = 4 * 1024 * 1024 * 1024

export type TipoMidia = 'execucao' | 'orientacao'
// Publicação em andamento (identidade técnica). Só sai da lista com prova; tempo decorrido não é prova.
export type Tentativa = { marca: number; transacao: string; resposta?: boolean } // resposta: a 1ª resposta desta execução
// Vencido que não dá para decidir: conteúdo guardado e INACESSÍVEL até uma conferência certa. Sem prazo máximo no
// código: quanto tempo pode ficar assim é decisão do dono (não é promessa de retenção permanente).
export type Quarentena = { desde: number; motivo: 'leitura' | 'tentativa'; consultas: number; escaladoEm?: number }
export type Meta = {
  projeto: Projeto
  id: string
  autor: string
  alunoId: string
  tipo: TipoMidia
  bytes: number
  mime: Mime
  partes: number
  recebidas: number[] // índices já gravados (retomar envio)
  criadoEm: number
  completo: boolean
  avisado: boolean
  // Prazos (#275). Ausentes nos registros antigos.
  prontoEm?: number // publicação confirmada (hora do servidor)
  primeiraRespostaEm?: number // execução: 1ª orientação publicada
  fimCiclo?: number // orientação: fim do mesociclo
  cicloEditadoEm?: number // updateTime da leitura do ciclo já aplicada
  mesoId?: string
  publicando?: Tentativa[] // tentativas de :commit que mexem neste arquivo e ainda sem desfecho
  quarentena?: Quarentena
  esquecido?: boolean // apagando por pedido LGPD
  geracao?: string // identifica este envio: cota e limpeza atrasada não alcançam o próximo (identidade técnica)
  selado?: boolean // partes fechadas, aguardando a publicação
  apagando?: boolean
  conferirEm?: number // reler o Firestore (publicação que pode ter ficado sem confirmar aqui)
  tentativas?: number
}

// Id do documento midias/{id}: o app gera com doc(collection(...)).id (20 letras/números).
export const idOk = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9]{20}$/.test(v)
export const nomeMidia = (projeto: Projeto, id: string) => `midia:${projeto}:${id}`
export const partesDe = (bytes: number) => Math.ceil(bytes / PARTE)
// Tamanho esperado da parte n (a última pode ser menor).
export const tamanhoParte = (bytes: number, n: number) => Math.min(PARTE, bytes - n * PARTE)

export function validarInicio(c: unknown): { id: string; bytes: number; mime: Mime } | null {
  const o = c as { id?: unknown; bytes?: unknown; mime?: unknown } | null
  const mime = MIMES.find((m) => m === o?.mime)
  if (!o || !idOk(o.id) || !mime || !Number.isInteger(o.bytes) || (o.bytes as number) < 1 || (o.bytes as number) > MAX_BYTES) return null
  return { id: o.id, bytes: o.bytes as number, mime }
}

// Range "bytes=a-b" | "bytes=a-" | "bytes=-n". null = sem Range (arquivo inteiro); 'invalida' = 416.
export function faixa(range: string | null, total: number): { inicio: number; fim: number } | null | 'invalida' {
  if (!range) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
  if (!m || (!m[1] && !m[2])) return 'invalida'
  let inicio: number
  let fim: number
  if (!m[1]) {
    const n = Number(m[2])
    if (n === 0) return 'invalida'
    inicio = Math.max(0, total - n)
    fim = total - 1
  } else {
    inicio = Number(m[1])
    fim = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1
  }
  if (inicio > fim || inicio >= total) return 'invalida'
  return { inicio, fim }
}

// Até 8 MiB por resposta: o <video> pede o resto em seguida (cabe na memória do Worker).
export const MAX_RESPOSTA = 8 * PARTE
export const limitarFaixa = (f: { inicio: number; fim: number }) => ({ inicio: f.inicio, fim: Math.min(f.fim, f.inicio + MAX_RESPOSTA - 1) })

// ---- Link assinado (HMAC-SHA256 com chave guardada no Worker; nunca sai dele) ----
const te = new TextEncoder()
const texto = (projeto: string, id: string, exp: number) => `${projeto}|${id}|${exp}`

export async function assinar(chave: CryptoKey, projeto: Projeto, id: string, exp: number): Promise<string> {
  return b64u(new Uint8Array(await crypto.subtle.sign('HMAC', chave, te.encode(texto(projeto, id, exp)))))
}

export async function conferir(chave: CryptoKey, p: unknown, id: unknown, exp: unknown, sig: unknown, agora: number): Promise<Projeto | null> {
  const projeto = PROJETOS.find((x) => x === p)
  const e = Number(exp)
  if (!projeto || !idOk(id) || typeof sig !== 'string' || !Number.isInteger(e) || e < agora || e > agora + LINK_MS) return null
  try {
    return (await crypto.subtle.verify('HMAC', chave, deb64u(sig), te.encode(texto(projeto, id, e)))) ? projeto : null
  } catch {
    return null
  }
}

// ---- Firestore (REST) com o token de quem chama ----
type Valor = { stringValue?: string; integerValue?: string; timestampValue?: string; booleanValue?: boolean; mapValue?: { fields?: Record<string, Valor> } }
export type CamposMidia = {
  alunoId?: Valor; autor?: Valor; tipo?: Valor; status?: Valor; bytes?: Valor; exercicioId?: Valor; sessao?: Valor
  respondeA?: Valor; prontoEm?: Valor; primeiraRespostaEm?: Valor; primeiraRespostaId?: Valor
}
export type DocMidia = {
  alunoId: string; autor: string; tipo: TipoMidia; status: string; bytes: number
  exercicioId?: string; mesoId?: string; respondeA?: string; prontoEm?: number; primeiraRespostaEm?: number; primeiraRespostaId?: string
  versao?: string // updateTime da leitura oficial
}

const base = (projeto: Projeto) => `https://firestore.googleapis.com/v1/projects/${projeto}/databases/(default)/documents`
const cabecalhos = (token: string, appCheck?: string): Record<string, string> => ({
  Authorization: `Bearer ${token}`,
  ...(appCheckOk(appCheck) ? { 'X-Firebase-AppCheck': appCheck! } : {}),
})

export function lerCampos(c: CamposMidia | undefined): DocMidia | false {
  const tipo = c?.tipo?.stringValue
  const alunoId = c?.alunoId?.stringValue
  const autor = c?.autor?.stringValue
  const bytes = Number(c?.bytes?.integerValue)
  if ((tipo !== 'execucao' && tipo !== 'orientacao') || !uidOk(alunoId) || !uidOk(autor) || !Number.isInteger(bytes)) return false
  const ms = (v?: Valor) => (v?.timestampValue ? Date.parse(v.timestampValue) : undefined)
  const respondeA = c?.respondeA?.stringValue
  return {
    tipo, alunoId, autor, status: c?.status?.stringValue ?? '', bytes,
    exercicioId: c?.exercicioId?.stringValue,
    mesoId: c?.sessao?.mapValue?.fields?.mesoId?.stringValue,
    respondeA: idOk(respondeA) ? respondeA : undefined, // vira caminho de documento
    prontoEm: ms(c?.prontoEm),
    primeiraRespostaEm: ms(c?.primeiraRespostaEm),
    primeiraRespostaId: c?.primeiraRespostaId?.stringValue,
  }
}

// Documento = quem chama pode ler (aluno dono ou coach da marca); false = negado/inexistente/malformado; null = sem resposta.
export async function lerMidia(projeto: Projeto, id: string, token: string, buscar: typeof fetch = fetch, appCheck?: string): Promise<DocMidia | false | null> {
  try {
    const r = await buscar(`${base(projeto)}/midias/${id}`, { headers: cabecalhos(token, appCheck) })
    if (r.status === 401 || r.status === 403 || r.status === 404) return false
    if (!r.ok) return null
    return lerCampos(((await r.json()) as { fields?: CamposMidia }).fields)
  } catch {
    return null
  }
}

// ---- Leitura oficial (identidade técnica): só ela decide apagar, vencer, publicar e adotar ----
// batchGet responde `found`/`missing` explícitos. Só `missing` com o nome exato é 'inexistente'; recusa, erro HTTP,
// rede ou resposta estranha é null (incerto): não apaga nem publica nada.
export const PRAZO_FIRESTORE_MS = 30_000 // menor que a janela de reconciliação do commit

async function lerOficial(projeto: Projeto, caminho: string, token: string, buscar: typeof fetch, appCheck?: string): Promise<{ fields: Record<string, Valor>; updateTime?: string } | 'inexistente' | null> {
  const nome = `projects/${projeto}/databases/(default)/documents/${caminho}`
  try {
    const r = await buscar(`${base(projeto)}:batchGet`, {
      method: 'POST',
      headers: { ...cabecalhos(token, appCheck), 'Content-Type': 'application/json' },
      body: JSON.stringify({ documents: [nome] }),
      signal: AbortSignal.timeout(PRAZO_FIRESTORE_MS),
    })
    if (!r.ok) return null
    type Item = { found?: { name?: string; fields?: Record<string, Valor>; updateTime?: string }; missing?: string }
    const itens = ((await r.json()) as Item[]).filter((x) => x?.found || x?.missing)
    if (itens.length !== 1) return null
    const { found, missing } = itens[0]
    if (!found) return missing === nome ? 'inexistente' : null
    return found.name === nome && found.fields ? { fields: found.fields, updateTime: found.updateTime } : null
  } catch {
    return null
  }
}

export async function midiaOficial(projeto: Projeto, id: string, token: string, buscar: typeof fetch = fetch, appCheck?: string): Promise<DocMidia | 'inexistente' | null> {
  const r = await lerOficial(projeto, `midias/${id}`, token, buscar, appCheck)
  if (r === null || r === 'inexistente') return r
  const c = r.fields as CamposMidia
  const d = lerCampos(c)
  if (!r.updateTime) return null // sem versão não dá para cercar o commit
  if (!d || d.bytes < 1 || (d.status !== 'enviando' && d.status !== 'pronto') || (c.respondeA && !d.respondeA)) return null
  if (d.status === 'pronto' && !Number.isFinite(d.prontoEm)) return null
  if ((c.primeiraRespostaId || c.primeiraRespostaEm) && !(d.primeiraRespostaId && Number.isFinite(d.primeiraRespostaEm))) return null
  return { ...d, versao: r.updateTime }
}

export type Meso = { alunoId: string; fim: number; editadoEm: number }

export async function mesoOficial(projeto: Projeto, mesoId: string, token: string, buscar: typeof fetch = fetch, appCheck?: string): Promise<Meso | 'inexistente' | 'malformado' | null> {
  if (mesoId.includes('/')) return 'malformado' // vira nome de documento
  const r = await lerOficial(projeto, `mesos/${mesoId}`, token, buscar, appCheck)
  if (r === null || r === 'inexistente') return r
  const alunoId = r.fields.alunoId?.stringValue
  const fim = fimCiclo(r.fields.inicio?.stringValue, Number(r.fields.semanas?.integerValue))
  const editadoEm = Date.parse(r.updateTime ?? '')
  return uidOk(alunoId) && fim !== null && Number.isFinite(editadoEm) ? { alunoId, fim, editadoEm } : 'malformado'
}

const escrita = (projeto: Projeto, id: string, fields: Record<string, Valor>, hora: string) => ({
  update: { name: `projects/${projeto}/databases/(default)/documents/midias/${id}`, fields },
  updateMask: { fieldPaths: Object.keys(fields) },
  updateTransforms: [{ fieldPath: hora, setToServerValue: 'REQUEST_TIME' }],
  currentDocument: { exists: true },
})

// Um :commit é atômico. Devolve o commitTime (ms); 'recusado' = regras ou precondição; null = sem resposta.
async function gravar(projeto: Projeto, writes: object[], token: string, buscar: typeof fetch, appCheck?: string, signal?: AbortSignal, transacao?: string): Promise<number | 'recusado' | null> {
  try {
    const r = await buscar(`${base(projeto)}:commit`, {
      method: 'POST',
      headers: { ...cabecalhos(token, appCheck), 'Content-Type': 'application/json' },
      body: JSON.stringify({ writes, transaction: transacao }),
      signal,
    })
    if ([400, 403, 404, 409].includes(r.status)) return 'recusado'
    if (!r.ok) return null
    const em = Date.parse(((await r.json()) as { commitTime?: string }).commitTime ?? '')
    return Number.isFinite(em) ? em : null
  } catch {
    return null
  }
}

// Marca "pronto" com o token do autor (as regras só deixam o autor passar de 'enviando' para 'pronto', com a hora do
// servidor). Feito pelo Worker depois de conferir todas as partes: o aviso só sai com o vídeo de fato completo.
// null = não confirmou (quem chama relê o documento).
export async function marcarPronto(projeto: Projeto, id: string, token: string, buscar: typeof fetch = fetch, appCheck?: string): Promise<number | null> {
  const r = await gravar(projeto, [escrita(projeto, id, { status: { stringValue: 'pronto' } }, 'prontoEm')], token, buscar, appCheck)
  return r === 'recusado' ? null : r
}

// 'pronto' e, na orientação que é a primeira resposta, a marca na execução: no mesmo commit (identidade técnica).
// `cerca`: o commit só vale dentro da transação (que um rollback invalida) e sobre a versão lida do documento.
export async function publicarOrientacao(projeto: Projeto, oriId: string, execId: string | null, token: string, buscar: typeof fetch = fetch, appCheck?: string, cerca?: { transacao: string; versao: string }): Promise<number | 'recusado' | null> {
  const writes: object[] = [{ ...escrita(projeto, oriId, { status: { stringValue: 'pronto' } }, 'prontoEm'), ...(cerca ? { currentDocument: { updateTime: cerca.versao } } : {}) }]
  if (execId) writes.push(escrita(projeto, execId, { primeiraRespostaId: { stringValue: oriId }, respondida: { booleanValue: true } }, 'primeiraRespostaEm'))
  return gravar(projeto, writes, token, buscar, appCheck, AbortSignal.timeout(PRAZO_FIRESTORE_MS), cerca?.transacao)
}

async function chamarTransacao(projeto: Projeto, metodo: 'beginTransaction' | 'rollback', corpo: object, token: string, buscar: typeof fetch, appCheck?: string): Promise<Response | null> {
  try {
    const r = await buscar(`${base(projeto)}:${metodo}`, {
      method: 'POST',
      headers: { ...cabecalhos(token, appCheck), 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(PRAZO_FIRESTORE_MS),
    })
    return r.ok ? r : null
  } catch {
    return null
  }
}

export async function iniciarTransacao(projeto: Projeto, token: string, buscar: typeof fetch = fetch, appCheck?: string): Promise<string | null> {
  const r = await chamarTransacao(projeto, 'beginTransaction', { options: { readWrite: {} } }, token, buscar, appCheck)
  const t = r ? ((await r.json().catch(() => null)) as { transaction?: unknown } | null)?.transaction : null
  return typeof t === 'string' && t ? t : null
}

// true = a transação não aplica mais nada (dali em diante). Não diz se já tinha aplicado: isso é a leitura DEPOIS.
export async function desfazerTransacao(projeto: Projeto, transacao: string, token: string, buscar: typeof fetch = fetch): Promise<boolean> {
  return !!(await chamarTransacao(projeto, 'rollback', { transaction: transacao }, token, buscar))
}

// Identidade técnica FICTÍCIA (#275): JWT sem assinatura, que só o emulador aceita. Só é criado com
// TECNICO_EMULADOR = "1" (nunca no wrangler.toml). O `aud` prende o token ao Firebase de uma marca.
export function tokenTecnicoEmulador(projeto: Projeto, agoraS: number): string {
  const parte = (x: object) => b64u(te.encode(JSON.stringify(x)))
  return `${parte({ alg: 'none', typ: 'JWT' })}.${parte({
    aud: projeto, iss: `https://securetoken.google.com/${projeto}`, sub: 'servico-midia', user_id: 'servico-midia',
    auth_time: agoraS, iat: agoraS, exp: agoraS + 3600, servicoMidia: true, firebase: { sign_in_provider: 'custom', identities: {} },
  })}.`
}

// Partes que faltam (retomar envio).
export const faltando = (m: Pick<Meta, 'partes' | 'recebidas'>) => {
  const tem = new Set(m.recebidas)
  return Array.from({ length: m.partes }, (_, n) => n).filter((n) => !tem.has(n))
}

// "iniciar" de novo no mesmo id: o mesmo arquivo do mesmo autor retoma (completo = faltam [], o app só repete a
// confirmação, sem reenviar); qualquer diferença é outro arquivo e é recusada.
export function retomar(atual: Meta, m: Pick<Meta, 'autor' | 'bytes' | 'mime'>): { faltam: number[] } | 'conflito' {
  return atual.autor !== m.autor || atual.bytes !== m.bytes || atual.mime !== m.mime ? 'conflito' : { faltam: faltando(atual) }
}

// Quem apaga o arquivo: o autor só enquanto o envio não foi confirmado (se 'pronto' já foi gravado e a resposta se
// perdeu, "Cancelar" não pode deixar o registro sem vídeo); um coach da marca apaga envio de outra pessoa.
export function podeApagar(d: Pick<DocMidia, 'autor' | 'status'>, uid: string, coach: boolean): 200 | 403 | 409 {
  if (d.autor === uid) return d.status === 'pronto' ? 409 : 200
  return coach ? 200 : 403
}
