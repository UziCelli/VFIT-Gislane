// Ajuda de preparação dos emuladores para o teste e2e (fetch puro, sem SDK do Firebase).
import { VERSAO_PRIVACIDADE } from '../src/lib/privacidade'
const PROJETO = 'demo-forca'
const AUTH = 'http://127.0.0.1:9099'
const FIRESTORE = 'http://127.0.0.1:8080'

export async function limparEmuladores() {
  await fetch(`${FIRESTORE}/emulator/v1/projects/${PROJETO}/databases/(default)/documents`, { method: 'DELETE' })
  await fetch(`${AUTH}/emulator/v1/projects/${PROJETO}/accounts`, { method: 'DELETE' })
}

// Cria um usuário no Auth emulator e devolve o uid.
export async function criarConta(email: string, senha: string): Promise<string> {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: senha, returnSecureToken: true }),
  })
  if (!r.ok) throw new Error(`signUp falhou: ${r.status} ${await r.text()}`)
  const { localId } = await r.json()
  return localId as string
}

// Converte um valor JS para o formato de campo do Firestore REST (recursivo).
// Date -> timestampValue; null -> nullValue; number inteiro -> integerValue, senão doubleValue;
// array -> arrayValue; objeto -> mapValue.
function valorFirestore(v: unknown): unknown {
  if (v === null || v === undefined) return { nullValue: null }
  if (v instanceof Date) return { timestampValue: v.toISOString() }
  if (typeof v === 'string') return { stringValue: v }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(valorFirestore) } }
  return { mapValue: { fields: paraCampos(v as Record<string, unknown>) } }
}

const paraCampos = (dados: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(dados).map(([k, v]) => [k, valorFirestore(v)]))

// Grava um documento direto via REST do Firestore emulator (Bearer owner ignora as regras).
export async function gravarDoc(caminho: string, dados: Record<string, unknown>) {
  const r = await fetch(`${FIRESTORE}/v1/projects/${PROJETO}/databases/(default)/documents/${caminho}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ fields: paraCampos(dados) }),
  })
  if (!r.ok) throw new Error(`gravar ${caminho} falhou: ${r.status} ${await r.text()}`)
}

export async function apagarDoc(caminho: string) {
  const r = await fetch(`${FIRESTORE}/v1/projects/${PROJETO}/databases/(default)/documents/${caminho}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } })
  if (!r.ok) throw new Error(`apagar ${caminho} falhou: ${r.status} ${await r.text()}`)
}

// Atualiza só os campos dados (updateMask), sem apagar o resto do documento.
export async function atualizarCampos(caminho: string, dados: Record<string, unknown>) {
  const mascara = Object.keys(dados).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&')
  const r = await fetch(`${FIRESTORE}/v1/projects/${PROJETO}/databases/(default)/documents/${caminho}?${mascara}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ fields: paraCampos(dados) }),
  })
  if (!r.ok) throw new Error(`atualizar ${caminho} falhou: ${r.status} ${await r.text()}`)
}

// Lê um documento direto via REST do Firestore emulator (Bearer owner ignora as regras).
export async function lerDoc(caminho: string): Promise<Record<string, unknown> | null> {
  const r = await fetch(`${FIRESTORE}/v1/projects/${PROJETO}/databases/(default)/documents/${caminho}`, {
    headers: { Authorization: 'Bearer owner' },
  })
  if (r.status === 404) return null
  if (!r.ok) throw new Error(`ler ${caminho} falhou: ${r.status} ${await r.text()}`)
  return r.json()
}

// Custom claim mfaDispensado: as regras aceitam no lugar do 2º fator. Só existe aqui, no emulador
// (em produção só a Admin SDK poderia defini-lo, e nenhum código nosso o faz).
async function dispensarMfa(uid: string) {
  const r = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJETO}/accounts:update`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ localId: uid, customAttributes: JSON.stringify({ mfaDispensado: true }) }),
  })
  if (!r.ok) throw new Error(`claim mfaDispensado falhou: ${r.status} ${await r.text()}`)
}

// Cria a conta do coach (Auth + Firestore), pronta e ativa, com o 2º fator dispensado (só emulador).
export async function criarCoach(nome: string, email: string, senha: string): Promise<string> {
  const uid = await criarConta(email, senha)
  await dispensarMfa(uid)
  await gravarDoc(`usuarios/${uid}`, { papel: 'coach', status: 'ativo', nome, email })
  return uid
}

// Respostas mínimas de uma anamnese (PAR-Q todo "não" e a declaração).
export const ANAMNESE_MINIMA = { coracao: false, dorPeito: false, tontura: false, doencaCronica: false, remedio: false, ossoArticulacao: false, supervisaoMedica: false, declaracao: true }

// Anamnese já respondida pelo aluno (sem ela, o aluno novo vê a trava no "Iniciar treino").
export const criarAnamnese = (alunoId: string, r: Record<string, unknown> = ANAMNESE_MINIMA, em = new Date()) =>
  gravarDoc(`anamneses/${Math.random().toString(36).slice(2, 12)}`, { alunoId, versao: 1, origem: 'aluno', r, em, atualizadoEm: em })

// Documentos de uma coleção (campos no formato REST do Firestore).
export async function listarDocs(colecao: string): Promise<{ fields: Record<string, any> }[]> {
  const r = await fetch(`${FIRESTORE}/v1/projects/${PROJETO}/databases/(default)/documents/${colecao}`, { headers: { Authorization: 'Bearer owner' } })
  if (!r.ok) throw new Error(`listar ${colecao} falhou: ${r.status} ${await r.text()}`)
  return (await r.json()).documents ?? []
}

// Cria a conta do aluno (Auth + Firestore), já ativa e paga por 30 dias, com a anamnese respondida.
// extra.anamnese=false: aluno que ainda não respondeu. extra.criadoEm: data de criação da conta (conta nova = a partir de 11/11/2026).
export async function criarAluno(nome: string, email: string, senha: string, pesoKg?: number, aceitou = true, extra: { anamnese?: boolean; criadoEm?: Date } = {}): Promise<string> {
  const uid = await criarConta(email, senha)
  const pagoAte = new Date(Date.now() + 30 * 86_400_000)
  await gravarDoc(`usuarios/${uid}`, { papel: 'aluno', status: 'ativo', nome, email, pagoAte, ...(aceitou ? { privacidadeVersao: VERSAO_PRIVACIDADE, privacidadeEm: new Date() } : {}), ...(pesoKg ? { pesoKg } : {}), ...(extra.criadoEm ? { criadoEm: extra.criadoEm } : {}) })
  if (extra.anamnese !== false) await criarAnamnese(uid)
  return uid
}

// Hoje (YYYY-MM-DD) no calendário de São Paulo (UTC-03:00 fixo).
export function hojeSaoPaulo(): string {
  const d = new Date(Date.now() - 3 * 3600_000)
  return d.toISOString().slice(0, 10)
}

export interface MesoSeed {
  alunoId: string
  nome: string
  frequencia: number
  semanas: number
  inicio: string // YYYY-MM-DD
  pausaS: number
  divisao: Record<string, { slotId: string; nome: string }[]>
  progressao: { principais: Record<string, (number | null)[]>; auxiliares: Record<string, (number | null)[]> }
  progressaoExercicio?: Record<string, Record<string, (number | null)[]>>
  trocas?: Record<string, unknown>
  adicoes?: Record<string, unknown>
  ordens?: Record<string, string[]>
  polimentos?: Record<string, unknown>
  metodos?: unknown[]
  dicasCarga?: Record<string, unknown> // dicas de carga do coach (#425)
}

// Cria mesos/{id} direto no formato gravado por salvarMeso (ver src/lib/conversores.ts).
export async function criarMeso(m: MesoSeed): Promise<string> {
  const id = Math.random().toString(36).slice(2, 10)
  await gravarDoc(`mesos/${id}`, {
    alunoId: m.alunoId,
    nome: m.nome,
    frequencia: m.frequencia,
    semanas: m.semanas,
    inicio: m.inicio,
    pausaS: m.pausaS,
    divisao: m.divisao,
    progressao: m.progressao,
    ...(m.progressaoExercicio && { progressaoExercicio: m.progressaoExercicio }),
    trocas: m.trocas ?? {},
    ...(m.adicoes && { adicoes: m.adicoes }),
    ...(m.ordens && { ordens: m.ordens }),
    ...(m.polimentos && { polimentos: m.polimentos }),
    metodos: m.metodos ?? [],
    ...(m.dicasCarga && { dicasCarga: m.dicasCarga }),
    criadoEm: new Date(),
    atualizadoEm: new Date(),
  })
  return id
}

// Cria registros/{id} direto, com os campos que o teste quiser (ex.: formato antigo, sem rebasear/preencherCorpo).
export async function criarRegistro(mesoId: string, alunoId: string, semana: number, treino: number, campos: Record<string, unknown>) {
  const id = `${mesoId}_s${String(semana).padStart(2, '0')}_t${treino}`
  await gravarDoc(`registros/${id}`, { alunoId, mesoId, semana, treino, ...campos, atualizadoEm: new Date() })
  return id
}

// Cria um aluno arquivado (para a lista "Arquivados").
export async function criarAlunoArquivado(nome: string, email: string, senha: string): Promise<string> {
  const uid = await criarConta(email, senha)
  await gravarDoc(`usuarios/${uid}`, { papel: 'aluno', status: 'arquivado', nome, email })
  return uid
}

// Cadastro novo aguardando aprovação do coach (para a lista "Aguardando aprovação").
export async function criarAlunoAguardando(nome: string, email: string, senha: string): Promise<string> {
  const uid = await criarConta(email, senha)
  await gravarDoc(`usuarios/${uid}`, { papel: 'aluno', status: 'aguardando', nome, email })
  return uid
}

// Muda só o pagoAte de um usuário (updateMask: o resto do perfil fica como está).
export async function definirPagoAte(uid: string, pagoAte: Date) {
  const r = await fetch(`${FIRESTORE}/v1/projects/${PROJETO}/databases/(default)/documents/usuarios/${uid}?updateMask.fieldPaths=pagoAte`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ fields: { pagoAte: { timestampValue: pagoAte.toISOString() } } }),
  })
  if (!r.ok) throw new Error(`pagoAte falhou: ${r.status} ${await r.text()}`)
}
