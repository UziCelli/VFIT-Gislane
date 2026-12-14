// Uso das telas do coach: quantas vezes cada tela abre por dia, para achar as mais e as menos usadas.
// Só conta (sem quem, sem dados de aluno). Junta no aparelho e grava de uma vez: uma escrita por dia
// a cada envio, em `usoTelas/{AAAA-MM-DD}_coach` ({ telas: { id: n }, em }). Nunca pode quebrar o app.
import { collection, doc, documentId, getDocs, increment, query, serverTimestamp, setDoc, where } from 'firebase/firestore'
import { db } from './firebase'
import { VIDEOS_PRIVADOS } from './midias'

export type TelaUso = { id: string; nome: string }
type Def = TelaUso & { padrao: string; prefixo?: true; so?: boolean }

// Telas do painel do coach (mesmas rotas de PainelCoach.tsx). Tela nova no painel: acrescente aqui, senão conta como "outra".
const DEFS: Def[] = [
  { id: 'inicio', nome: 'Início', padrao: '/' },
  { id: 'alertas', nome: 'Alertas', padrao: '/alertas' },
  { id: 'alunos', nome: 'Alunos (lista)', padrao: '/alunos' },
  { id: 'novo-aluno', nome: 'Novo aluno', padrao: '/alunos/novo' },
  { id: 'leads', nome: 'Leads', padrao: '/leads' },
  { id: 'planos', nome: 'Planos', padrao: '/planos' },
  { id: 'agenda', nome: 'Agenda', padrao: '/agenda' },
  { id: 'aluno', nome: 'Aluno (treinos)', padrao: '/aluno/:uid' },
  { id: 'aluno-evolucao', nome: 'Aluno · Evolução', padrao: '/aluno/:uid/evolucao' },
  { id: 'aluno-historico', nome: 'Aluno · Histórico', padrao: '/aluno/:uid/historico' },
  { id: 'aluno-avaliacoes', nome: 'Aluno · Avaliações', padrao: '/aluno/:uid/avaliacoes' },
  { id: 'aluno-avaliacao', nome: 'Aluno · Uma avaliação', padrao: '/aluno/:uid/avaliacao/:id' },
  { id: 'aluno-anamnese', nome: 'Aluno · Anamnese', padrao: '/aluno/:uid/anamnese' },
  { id: 'aluno-fisio', nome: 'Aluno · Físio', padrao: '/aluno/:uid/fisio' },
  { id: 'aluno-registros', nome: 'Aluno · Registros', padrao: '/aluno/:uid/registros' },
  { id: 'presencial', nome: 'Presencial (escolher treino)', padrao: '/aluno/:uid/presencial' },
  { id: 'presencial-treino', nome: 'Presencial (treino)', padrao: '/aluno/:uid/presencial/treino/:meso/:semana/:treino' },
  { id: 'editor', nome: 'Editor do treino', padrao: '/meso/:id' },
  { id: 'semana', nome: 'Ver e editar a semana', padrao: '/meso/:id/semana/:n' },
  { id: 'relatorio', nome: 'Relatório do ciclo', padrao: '/meso/:id/relatorio' },
  { id: 'ranking', nome: 'Ranking', padrao: '/ranking' },
  { id: 'feedbacks', nome: 'Opiniões', padrao: '/feedbacks' },
  { id: 'execucoes', nome: 'Vídeos dos alunos', padrao: '/execucoes', so: VIDEOS_PRIVADOS },
  { id: 'execucao', nome: 'Revisar vídeo', padrao: '/execucao/:id', so: VIDEOS_PRIVADOS },
  { id: 'guia-treino', nome: 'Guias · Treino', padrao: '/metodos' },
  { id: 'guia-fisio', nome: 'Guias · Físio', padrao: '/fisio' },
  { id: 'guia-referencias', nome: 'Guias · Referências', padrao: '/referencias' },
  { id: 'guia-videos', nome: 'Guias · Vídeos', padrao: '/videos' },
  { id: 'catalogo', nome: 'Catálogo de exercícios', padrao: '/catalogo' },
  { id: 'maquinas', nome: 'Máquinas', padrao: '/maquinas' },
  { id: 'propostas', nome: 'Treinos do assistente', padrao: '/confirmar-treino-mcp', prefixo: true },
  { id: 'conectar-claude', nome: 'Conectar assistente', padrao: '/conectar-claude', prefixo: true },
  { id: 'conta', nome: 'Minha conta', padrao: '/conta' },
]
export const TELAS_COACH: TelaUso[] = DEFS.filter((d) => d.so !== false).map(({ id, nome }) => ({ id, nome }))
export const OUTRA: TelaUso = { id: 'outra', nome: 'Outra tela' }
export const ROTA_USO = '/uso-telas' // a própria tela do ranking não conta

// Mesma regra do `casar` de rota.ts (sem importar o roteador, que mexe no histórico ao carregar).
const bate = (padrao: string, rota: string) => {
  const p = padrao.split('/')
  const r = rota.split('/')
  return p.length === r.length && p.every((s, i) => s.startsWith(':') ? r[i] !== '' : s === r[i])
}

// Id da tela de uma rota do coach; null para a tela do ranking (não entra na conta).
export function idDaTela(rota: string): string | null {
  if (rota === ROTA_USO) return null
  for (const d of DEFS) {
    if (d.so === false) continue
    if (d.prefixo ? rota.startsWith(d.padrao) : bate(d.padrao, rota)) return d.id
  }
  return OUTRA.id
}

// ---- contagem no aparelho ----
export type Pendente = Record<string, Record<string, number>> // dia -> id -> visitas
const CHAVE = 'forca-uso-telas'
const MAX_DIAS = 14 // aparelho muito tempo sem internet: dias velhos saem (é estatística, não registro)

export const diaLocal = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function somar(p: Pendente, dia: string, id: string): Pendente {
  const novo = { ...p, [dia]: { ...p[dia], [id]: (p[dia]?.[id] ?? 0) + 1 } }
  const dias = Object.keys(novo).sort()
  for (const velho of dias.slice(0, Math.max(0, dias.length - MAX_DIAS))) delete novo[velho]
  return novo
}

const ler = (): Pendente => {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE) ?? '{}')
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}
const gravar = (p: Pendente) => {
  try {
    if (Object.keys(p).length) localStorage.setItem(CHAVE, JSON.stringify(p))
    else localStorage.removeItem(CHAVE)
  } catch {
    /* sem armazenamento: a contagem desta vez se perde */
  }
}

let timer: ReturnType<typeof setTimeout> | null = null
const ESPERA_MS = 60_000 // junta as telas de 1 minuto numa escrita só

// Envia o que está no aparelho. Limpa antes de enviar: falhar perde a contagem (nunca conta em dobro).
// Sem internet, o Firestore guarda a escrita e manda depois (cache persistente).
export function enviarUso() {
  try {
    if (timer) clearTimeout(timer)
    timer = null
    const p = ler()
    gravar({})
    for (const [dia, telas] of Object.entries(p)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) continue
      const inc = Object.fromEntries(Object.entries(telas).filter(([, n]) => n > 0).map(([id, n]) => [id, increment(n)]))
      if (!Object.keys(inc).length) continue
      setDoc(doc(db, 'usoTelas', `${dia}_coach`), { telas: inc, em: serverTimestamp() }, { merge: true }).catch(() => {})
    }
  } catch {
    /* nunca quebra o app */
  }
}

export function contarTela(rota: string, agora = new Date()) {
  try {
    const id = idDaTela(rota)
    if (!id) return
    gravar(somar(ler(), diaLocal(agora), id))
    timer ??= setTimeout(enviarUso, ESPERA_MS)
  } catch {
    /* nunca quebra o app */
  }
}

// Liga no painel do coach: manda o que sobrou da última vez e envia ao sair do app (aba escondida).
export function iniciarUsoTelas() {
  enviarUso()
  const esconder = () => document.visibilityState === 'hidden' && enviarUso()
  addEventListener('visibilitychange', esconder)
  return () => {
    removeEventListener('visibilitychange', esconder)
    enviarUso()
  }
}

// ---- ranking ----
export type LinhaUso = TelaUso & { visitas: number; dias: number }
export type DiaUso = { dia: string; telas: Record<string, number> }

// Todas as telas conhecidas entram (as nunca abertas com 0); "outra" só se apareceu. Mais visitas primeiro; empate: mais dias.
export function montarRanking(dias: DiaUso[], telas: TelaUso[] = TELAS_COACH): LinhaUso[] {
  const soma = new Map<string, { visitas: number; dias: number }>()
  for (const d of dias)
    for (const [id, n] of Object.entries(d.telas ?? {})) {
      if (typeof n !== 'number' || n <= 0) continue
      const s = soma.get(id) ?? { visitas: 0, dias: 0 }
      soma.set(id, { visitas: s.visitas + n, dias: s.dias + 1 })
    }
  const conhecidas = new Set(telas.map((t) => t.id))
  // Id que saiu da lista (tela removida) ou desconhecido soma em "outra".
  const outra = [...soma].filter(([id]) => !conhecidas.has(id)).reduce((a, [, s]) => ({ visitas: a.visitas + s.visitas, dias: Math.max(a.dias, s.dias) }), { visitas: 0, dias: 0 })
  const linhas: LinhaUso[] = telas.map((t) => ({ ...t, ...(soma.get(t.id) ?? { visitas: 0, dias: 0 }) }))
  if (outra.visitas) linhas.push({ ...OUTRA, ...outra })
  return linhas.sort((a, b) => b.visitas - a.visitas || b.dias - a.dias || a.nome.localeCompare(b.nome))
}

// Texto para colar num pedido aos agentes (Claude, Codex): período, como ler e a lista inteira.
export function textoParaAgentes(linhas: LinhaUso[], periodo: number, desde: string | null): string {
  const cab = `Uso das telas do coach no app (últimos ${periodo} dias${desde ? `, contagem desde ${desde}` : ''}). Visitas = vezes que a tela abriu; dias = dias com pelo menos 1 visita.`
  const lista = linhas.map((l, i) => `${i + 1}. ${l.nome}: ${l.visitas} ${l.visitas === 1 ? 'visita' : 'visitas'} · ${l.dias} ${l.dias === 1 ? 'dia' : 'dias'}`)
  return [cab, '', ...lista].join('\n')
}

export const inicioPeriodo = (hoje: Date, dias: number) => diaLocal(new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - (dias - 1)))

// Dias do coach desde `desde` (inclusive). Ids ordenam como texto: '2026-12-01_coach' >= '2026-12-01'.
export async function lerUso(desde: string): Promise<DiaUso[]> {
  const snap = await getDocs(query(collection(db, 'usoTelas'), where(documentId(), '>=', desde)))
  return snap.docs
    .filter((d) => d.id.endsWith('_coach'))
    .map((d) => ({ dia: d.id.slice(0, 10), telas: (d.data().telas ?? {}) as Record<string, number> }))
}
