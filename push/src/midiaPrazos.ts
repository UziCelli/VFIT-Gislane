// Vídeos com prazos por ciclo (#275): tipos e Firestore. DESLIGADO: só `comPrazos.ts` usa, e a produção não o importa.
// O que não muda vem de `midia.ts`; o que está declarado aqui vale no lugar do homônimo de lá.
import { b64u } from './b64'
import { appCheckOk } from './acesso'
import type { Projeto } from './jwt'
import { idOk, type Mime, type TipoMidia } from './midia'
import { fimCiclo } from './prazos'
import { uidOk } from './validar'

export { assinar, conferir, faixa, faltando, idOk, LINK_MS, limitarFaixa, nomeMidia, PARTE, partesDe, podeApagar, retomar, tamanhoParte, TETO_TOTAL, validarInicio } from './midia'

const te = new TextEncoder()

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
