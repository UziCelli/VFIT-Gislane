// Academias do coach (aluno treina em 1) e a associação das máquinas ao treino. Funções puras.
// Firestore: academias/{id} = { nome (1..60), obs? (≤140), em }. Só o coach lê e grava; id 'a-' + 20 sorteados.
// `maquinas/{id}.academiaId` e `usuarios/{uid}.academiaId` apontam para cá. `local` (texto livre) segue nos cadastros antigos.
import type { Meso, Slot } from '../engine/tipos'
import { idDoExercicio, paraSlot, sorteio, type Maquina } from './maquinas'

export const LIMITES_ACADEMIA = { nome: 60, obs: 140 } as const
export interface Academia { id: string; nome: string; obs?: string }
export type DocAcademia = { nome: string; obs?: string }

export const novoIdAcademia = () => `a-${sorteio()}`
const chave = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const limpar = (s = '') => s.replace(/\s+/g, ' ').trim()

export function validarAcademia(e: { nome: string; obs?: string }, existentes: readonly Academia[], idAtual?: string, gerar = novoIdAcademia) {
  const nome = limpar(e.nome)
  const obs = limpar(e.obs).slice(0, LIMITES_ACADEMIA.obs)
  if (!nome) return { erro: 'Escreva o nome da academia.' } as const
  if (nome.length > LIMITES_ACADEMIA.nome) return { erro: `Use até ${LIMITES_ACADEMIA.nome} letras no nome.` } as const
  const dup = existentes.find((a) => a.id !== idAtual && chave(a.nome) === chave(nome))
  if (dup) return { erro: `Já existe: ${dup.nome}.` } as const
  const dados: DocAcademia = { nome, ...(obs ? { obs } : {}) }
  return { id: idAtual ?? gerar(), dados } as const
}

export const deDoc = (d: DocAcademia & { id: string }): Academia => ({ id: d.id, nome: d.nome, ...(d.obs ? { obs: d.obs } : {}) })

// Máquinas sem academia que têm `local` (texto antigo), agrupadas por local (sem acento/caixa). Base do botão "Criar academias a partir dos locais".
export function locaisSemAcademia(maquinas: readonly Maquina[]): { local: string; maquinas: Maquina[] }[] {
  const g = new Map<string, { local: string; maquinas: Maquina[] }>()
  for (const m of maquinas) {
    if (m.academiaId || !limpar(m.local)) continue
    const k = chave(m.local)
    g.set(k, { local: g.get(k)?.local ?? limpar(m.local), maquinas: [...(g.get(k)?.maquinas ?? []), m] })
  }
  return [...g.values()]
}

// Plano do botão "Criar academias a partir dos locais": uma academia por local distinto (reaproveita a de mesmo nome que já existe).
export function academiasDosLocais(maquinas: readonly Maquina[], existentes: readonly Academia[], gerar = novoIdAcademia) {
  return locaisSemAcademia(maquinas).map(({ local, maquinas: ms }) => {
    const igual = existentes.find((a) => chave(a.nome) === chave(local))
    const id = igual?.id ?? gerar()
    return { id, ...(igual ? {} : { dados: { nome: local.slice(0, LIMITES_ACADEMIA.nome) } }), maquinas: ms.map((m) => ({ id: m.id, ref: m.ref })) }
  })
}

// Única máquina da academia que serve ao exercício (nome no treino); com 0 ou 2+, null (o coach escolhe).
export function maquinaUnica(maquinas: readonly Maquina[], academiaId: string | undefined, nomeExercicio: string) {
  const id = academiaId ? idDoExercicio(nomeExercicio) : null
  const c = id ? maquinas.filter((m) => m.academiaId === academiaId && m.ref && m.exercicios.includes(id)) : []
  return c.length === 1 ? paraSlot(c[0]) : null
}

export interface PlanoDeMaquinas {
  meso: Meso
  associadas: { exercicioId: string; exercicio: string; maquina: string }[]
  escolher: { exercicioId: string; exercicio: string; opcoes: Maquina[] }[]
  semMaquina: string[]
}

// Ajusta as máquinas do treino à academia do aluno (divisão, trocas e adições):
// - máquina atual já é da academia: mantém; 1 máquina da academia serve ao exercício: associa; 2+: `escolher`
//   (resolvido por `escolhas`: exercicioId → id da máquina; sem escolha, o slot fica sem máquina);
// - máquina atual de cadastro sem academia: mantém, a menos que exista exatamente 1 da academia para o exercício ou o coach tenha escolhido uma (2+ seguem em `escolher`);
// - nenhuma serve: tira a máquina (que não é de outra academia) e mantém o exercício. Entra em `semMaquina` só se o
//   exercício tinha máquina ou consta em alguma máquina cadastrada (peso do corpo e afins não poluem a lista).
// `somenteSemMaquina`: só preenche slots sem máquina (1 máquina da academia); não remove nada e não lista `semMaquina`.
// Máquina sem `ref` (cadastro antigo) não vai para o treino (paraSlot): não conta como opção.
export function planoDeMaquinas(meso: Meso, academiaId: string, maquinas: readonly Maquina[], escolhas: Readonly<Record<string, string>> = {}, somenteSemMaquina = false): PlanoDeMaquinas {
  const daAcademia = maquinas.filter((m) => m.academiaId === academiaId && m.ref)
  const refsDaAcademia = new Set(daAcademia.map((m) => m.ref))
  const comAlgumaMaquina = new Set(maquinas.flatMap((m) => m.exercicios))
  const associadas = new Map<string, PlanoDeMaquinas['associadas'][number]>()
  const escolher = new Map<string, PlanoDeMaquinas['escolher'][number]>()
  const sem = new Set<string>()

  const ajustar = (s: Slot): Slot => {
    const { maquina: atual, ...resto } = s
    // Proposta do agente: só completa slot sem máquina; nunca troca nem remove.
    if (somenteSemMaquina && atual) return s
    const id = idDoExercicio(s.nome)
    const opcoes = id ? daAcademia.filter((m) => m.exercicios.includes(id)) : []
    // "Sem máquina" escolhido de propósito (chave presente e vazia, 2+ opções): tira a máquina de todos os slots do exercício.
    // Chave ausente = ainda não decidiu.
    if (!somenteSemMaquina && id && opcoes.length > 1 && id in escolhas && !escolhas[id]) return resto
    // Escolha explícita do coach vale para todos os slots do exercício, inclusive os que já têm máquina da academia.
    if (atual && refsDaAcademia.has(atual.ref) && !opcoes.some((m) => m.id === escolhas[id!])) return s
    // Máquina cadastrada sem academia (só `local` texto) pode estar na academia certa: só sai se 1 máquina da academia a substitui.
    // Escolha explícita do coach (folha) vale e substitui; sem escolha, 2+ opções continuam pendentes e a antiga fica.
    if (atual && opcoes.length !== 1 && !opcoes.some((m) => m.id === escolhas[id!]) && maquinas.some((m) => m.ref === atual.ref && !m.academiaId)) {
      if (opcoes.length) escolher.set(id!, { exercicioId: id!, exercicio: s.nome, opcoes })
      return s
    }
    const escolhida = opcoes.length === 1 ? opcoes[0] : opcoes.find((m) => m.id === escolhas[id!])
    if (escolhida) {
      associadas.set(id!, { exercicioId: id!, exercicio: s.nome, maquina: escolhida.rotuloAluno || escolhida.nome })
      return { ...resto, maquina: paraSlot(escolhida)! }
    }
    if (opcoes.length) escolher.set(id!, { exercicioId: id!, exercicio: s.nome, opcoes })
    else if (!somenteSemMaquina && (atual || (id && comAlgumaMaquina.has(id)))) sem.add(s.nome)
    return resto
  }

  const divisao = meso.divisao.map((t) => t.map(ajustar))
  const trocas = meso.trocas && Object.fromEntries(Object.entries(meso.trocas).map(([k, s]) => [k, ajustar(s)]))
  const adicoes = meso.adicoes && Object.fromEntries(Object.entries(meso.adicoes).map(([k, l]) => [k, l.map(ajustar)]))
  return {
    meso: { ...meso, divisao, ...(trocas && { trocas }), ...(adicoes && { adicoes }) },
    associadas: [...associadas.values()], escolher: [...escolher.values()], semMaquina: [...sem],
  }
}

// Junta os resumos de vários mesos (o atual e os futuros): um item por exercício.
export function juntarResumos(rs: readonly Omit<PlanoDeMaquinas, 'meso'>[]): Omit<PlanoDeMaquinas, 'meso'> {
  const por = <T extends { exercicioId: string }>(l: T[]) => [...new Map(l.map((x) => [x.exercicioId, x])).values()]
  return {
    associadas: por(rs.flatMap((r) => r.associadas)),
    escolher: por(rs.flatMap((r) => r.escolher)),
    semMaquina: [...new Set(rs.flatMap((r) => r.semMaquina))],
  }
}
