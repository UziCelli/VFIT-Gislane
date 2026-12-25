// Academias do coach, vínculos do aluno e a associação das máquinas ao treino. Funções puras.
// Firestore: academias/{id} = { nome (1..60), filial? (≤40), obs? (≤140), arquivada?, em }. Só o coach lê e grava; id 'a-' + 20 sorteados.
// Aluno (usuarios/{uid}): `academiaIds` = todas as vinculadas; `academiaId` = a principal, opcional (cadastro antigo só tem ela).
// Só a principal aplica máquinas ao treino. `maquinas/{id}.academiaId` aponta para cá; `local` (texto livre) segue nos cadastros antigos.
import type { Meso, Slot } from '../engine/tipos'
import { idDoExercicio, paraSlot, sorteio, type Maquina } from './maquinas'

export const LIMITES_ACADEMIA = { nome: 60, filial: 40, obs: 140, porAluno: 20 } as const
export interface Academia { id: string; nome: string; filial?: string; obs?: string; arquivada?: boolean }
export type DocAcademia = Omit<Academia, 'id'>

export const novoIdAcademia = () => `a-${sorteio()}`
const chave = (s = '') => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const limpar = (s = '') => s.replace(/\s+/g, ' ').trim()

export const rotuloAcademia = (a: Pick<Academia, 'nome' | 'filial'>) => (a.filial ? `${a.nome} · ${a.filial}` : a.nome)

export function validarAcademia(e: { nome: string; filial?: string; obs?: string }, existentes: readonly Academia[], idAtual?: string, gerar = novoIdAcademia) {
  const nome = limpar(e.nome)
  const filial = limpar(e.filial)
  const obs = limpar(e.obs).slice(0, LIMITES_ACADEMIA.obs)
  if (!nome) return { erro: 'Escreva o nome da academia.' } as const
  if (nome.length > LIMITES_ACADEMIA.nome) return { erro: `Use até ${LIMITES_ACADEMIA.nome} letras no nome.` } as const
  if (filial.length > LIMITES_ACADEMIA.filial) return { erro: `Use até ${LIMITES_ACADEMIA.filial} letras na filial.` } as const
  const dup = existentes.find((a) => a.id !== idAtual && chave(a.nome) === chave(nome) && chave(a.filial) === chave(filial))
  if (dup) return { erro: `Já existe: ${rotuloAcademia(dup)}${dup.arquivada ? ' (arquivada: reative)' : ''}.` } as const
  const dados: DocAcademia = { nome, ...(filial ? { filial } : {}), ...(obs ? { obs } : {}) }
  return { id: idAtual ?? gerar(), dados } as const
}

// Aviso enquanto o coach digita: nomes iguais ou um contido no outro (3+ letras). Não bloqueia: pode ser outra filial.
export function possiveisDuplicatas(nome: string, existentes: readonly Academia[], idAtual?: string) {
  const k = chave(nome)
  if (k.length < 3) return []
  return existentes.filter((a) => a.id !== idAtual && chave(a.nome).length >= 3 && (chave(a.nome).includes(k) || k.includes(chave(a.nome))))
}

export const deDoc = ({ id, nome, filial, obs, arquivada }: DocAcademia & { id: string }): Academia =>
  ({ id, nome, ...(filial ? { filial } : {}), ...(obs ? { obs } : {}), ...(arquivada ? { arquivada: true } : {}) })

type Vinculos = { academiaId?: string; academiaIds?: readonly string[] }
// Principal primeiro. A principal conta como vinculada mesmo em cadastro antigo ou app desatualizado que só grava `academiaId`.
export const vinculosAluno = (a: Vinculos): string[] => [...new Set([...(a.academiaId ? [a.academiaId] : []), ...(a.academiaIds ?? [])])]

export function contarVinculos(alunos: readonly Vinculos[], id: string) {
  return { ligados: alunos.filter((a) => vinculosAluno(a).includes(id)).length, principal: alunos.filter((a) => a.academiaId === id).length }
}

// Quem ainda pode ser vinculado pela tela da academia: nem vinculado, nem arquivado, nem no limite de academias.
export function candidatosAoVinculo<T extends Vinculos & { nome: string; status?: string }>(alunos: readonly T[], id: string): T[] {
  return alunos
    .filter((a) => a.status !== 'arquivado' && !vinculosAluno(a).includes(id) && vinculosAluno(a).length < LIMITES_ACADEMIA.porAluno)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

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

// Plano do botão "Criar academias a partir dos locais": uma academia por local distinto. Reaproveita a de mesmo rótulo
// (ou a única de mesmo nome). Com 2+ filiais possíveis ou só arquivada, o local fica de fora: o coach revisa a máquina.
export function academiasDosLocais(maquinas: readonly Maquina[], existentes: readonly Academia[], gerar = novoIdAcademia) {
  return locaisSemAcademia(maquinas).flatMap(({ local, maquinas: ms }) => {
    const porRotulo = existentes.filter((a) => chave(rotuloAcademia(a)) === chave(local))
    const iguais = porRotulo.length ? porRotulo : existentes.filter((a) => chave(a.nome) === chave(local))
    if (iguais.length > 1 || iguais[0]?.arquivada) return []
    const id = iguais[0]?.id ?? gerar()
    return [{ id, ...(iguais[0] ? {} : { dados: { nome: local.slice(0, LIMITES_ACADEMIA.nome) } }), maquinas: ms.map((m) => ({ id: m.id, ref: m.ref })) }]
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
