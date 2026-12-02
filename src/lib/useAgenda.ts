// Leitura da agenda (onSnapshot via useDoc/useLista). Documento malformado nunca derruba a tela.
import { collection, doc, query, where } from 'firebase/firestore'
import { useMemo } from 'react'
import { aulasDoAluno, type PlanoComId } from './planos'
import { usePlanos } from './usePlanos'
import { ocupacaoGeral, type Ocupante } from './ocupacao'
import { lerPacote } from './aulas'
import type { Usuario } from './acesso'
import type { PacoteBase } from './aulas'
import { lerFixos, lerHorarios, lerJuntos, lerRemarcacao, type Horario, type HorariosCoach, type Remarcacao } from './aulas'
import { lerDesmarcacao, lerReposicao, type Desmarcacao, type Reposicao } from './reposicoes'
import { lerAgendamento, type Agendamento } from './avaliacaoAgenda'
import { db } from './firebase'
import { useDoc, useLista } from './hooks'

// config/horarios (coach e aluno leem). null = ainda sem horários ou malformado.
export function useHorariosCoach() {
  const r = useDoc<object>(useMemo(() => doc(db, 'config', 'horarios'), []))
  const dados = useMemo<HorariosCoach | null>(() => (r.dados && !r.erro ? lerHorarios(r.dados) : null), [r.dados, r.erro])
  return { ...r, dados }
}

// agenda/{uid}: fixos de um aluno (o aluno só lê a própria).
export function useFixos(uid: string | null) {
  const r = useDoc<object>(useMemo(() => (uid ? doc(db, 'agenda', uid) : null), [uid]))
  const dados = useMemo<Horario[]>(() => (r.dados && !r.erro ? lerFixos(r.dados) : []), [r.dados, r.erro])
  const juntos = useMemo<Horario[]>(() => (r.dados && !r.erro ? lerJuntos(r.dados) : []), [r.dados, r.erro])
  return { ...r, dados, juntos }
}

// Coach: fixos de todos os alunos (id do aluno -> horários).
// `ativo` false = não consulta nada (só o coach pode listar).
export function useTodosFixos(ativo = true) {
  const r = useLista<object>(useMemo(() => (ativo ? query(collection(db, 'agenda')) : null), [ativo]))
  const dados = useMemo(() => new Map(r.dados.map((d) => [d.id, lerFixos(d)])), [r.dados])
  const juntos = useMemo(() => new Map(r.dados.map((d) => [d.id, lerJuntos(d)])), [r.dados])
  return { ...r, dados, juntos }
}

// Aluno: só as próprias remarcações (a regra exige o where por alunoId).
export function useRemarcacoesDoAluno(uid: string | null) {
  const r = useLista<object>(useMemo(() => (uid ? query(collection(db, 'remarcacoes'), where('alunoId', '==', uid)) : null), [uid]))
  const dados = useMemo(() => r.dados.map((d) => lerRemarcacao(d.id, d)).filter((x): x is Remarcacao => !!x), [r.dados])
  return { ...r, dados }
}

// Coach: todas as remarcações.
export function useTodasRemarcacoes(ativo = true) {
  const r = useLista<object>(useMemo(() => (ativo ? query(collection(db, 'remarcacoes')) : null), [ativo]))
  const dados = useMemo(() => r.dados.map((d) => lerRemarcacao(d.id, d)).filter((x): x is Remarcacao => !!x), [r.dados])
  return { ...r, dados }
}

// Avaliações agendadas de um aluno (o aluno só lê as próprias; o coach lê todas).
export function useAgendamentosDoAluno(uid: string | null) {
  const r = useLista<object>(useMemo(() => (uid ? query(collection(db, 'agendamentosAvaliacao'), where('alunoId', '==', uid)) : null), [uid]))
  const dados = useMemo(() => r.dados.map((d) => lerAgendamento(d.id, d)).filter((x): x is Agendamento => !!x), [r.dados])
  return { ...r, dados }
}

// Coach: todas as avaliações agendadas.
export function useTodosAgendamentos(ativo = true) {
  const r = useLista<object>(useMemo(() => (ativo ? query(collection(db, 'agendamentosAvaliacao')) : null), [ativo]))
  const dados = useMemo(() => r.dados.map((d) => lerAgendamento(d.id, d)).filter((x): x is Agendamento => !!x), [r.dados])
  return { ...r, dados }
}

// Reposições (fase 6). Aluno: só as próprias (a regra exige o where por alunoId). Coach: todas.
const lerLista = <T,>(dados: (object & { id: string })[], ler: (id: string, d: unknown) => T | null) => dados.map((d) => ler(d.id, d)).filter((x): x is T => !!x)
export function useDesmarcacoes(uid: string | null | undefined) {
  const r = useLista<object>(useMemo(() => (uid === undefined ? null : uid === null ? query(collection(db, 'desmarcacoes')) : query(collection(db, 'desmarcacoes'), where('alunoId', '==', uid))), [uid]))
  const dados = useMemo<Desmarcacao[]>(() => lerLista(r.dados, lerDesmarcacao), [r.dados])
  return { ...r, dados }
}
export function useReposicoes(uid: string | null | undefined) {
  const r = useLista<object>(useMemo(() => (uid === undefined ? null : uid === null ? query(collection(db, 'reposicoes')) : query(collection(db, 'reposicoes'), where('alunoId', '==', uid))), [uid]))
  const dados = useMemo<Reposicao[]>(() => lerLista(r.dados, lerReposicao), [r.dados])
  return { ...r, dados }
}

// Tudo que as telas do aluno precisam das aulas (fixos, remarcações, desmarcações e reposições já juntos em aulasDoAluno), num lugar só.
// `uid` null = não lê nada. `carregando` fica true até chegarem as quatro leituras (não ofereça horário antes disso).
export function useAulasDoAluno(uid: string | null, plano: Pick<PlanoComId, 'tipo' | 'aulasPacote'> | null, base: PacoteBase | undefined, agora: number, nSemanas = 2) {
  const fixos = useFixos(uid)
  const rem = useRemarcacoesDoAluno(uid)
  const desm = useDesmarcacoes(uid ?? undefined)
  const repos = useReposicoes(uid ?? undefined)
  const aulas = useMemo(() => aulasDoAluno(plano, fixos.dados, rem.dados, base, agora, nSemanas, desm.dados, repos.dados), [plano, fixos.dados, rem.dados, base, agora, nSemanas, desm.dados, repos.dados])
  return { ...aulas, fixos, rem, desm, repos, carregando: !!uid && (fixos.carregando || rem.carregando || desm.carregando || repos.carregando) }
}

// Coach: ocupação de todos os alunos ativos (aulas do plano, reposições e avaliações) para avisar horário repetido.
// `ativo` false = não consulta nada (o aluno não pode listar). `nomes` só tem alunos ativos.
export function useOcupacaoGeral(ativo: boolean, agora: number, nSemanas: number) {
  const fixos = useTodosFixos(ativo)
  const rem = useTodasRemarcacoes(ativo)
  const desm = useDesmarcacoes(ativo ? null : undefined)
  const repos = useReposicoes(ativo ? null : undefined)
  const ags = useTodosAgendamentos(ativo)
  const alunos = useLista<Usuario>(useMemo(() => (ativo ? query(collection(db, 'usuarios'), where('papel', '==', 'aluno')) : null), [ativo]))
  const planos = usePlanos(ativo)
  const carregando = ativo && (fixos.carregando || rem.carregando || desm.carregando || repos.carregando || ags.carregando || alunos.carregando || planos.carregando)
  const { ocup, nomes } = useMemo(() => {
    const ativos = alunos.dados.filter((a) => a.status !== 'arquivado')
    const nomes = new Map(ativos.map((a) => [a.id, a.nome]))
    const porAluno = ativos.map((a) => {
      const plano = planos.dados.find((p) => p.id === a.planoId) ?? null
      const aulas = aulasDoAluno(plano, fixos.dados.get(a.id) ?? [], rem.dados.filter((r) => r.alunoId === a.id), lerPacote(a), agora, nSemanas, desm.dados.filter((x) => x.alunoId === a.id), repos.dados.filter((x) => x.alunoId === a.id)).doPlano
      return { alunoId: a.id, aulas }
    })
    return { ocup: ocupacaoGeral(porAluno, ags.dados.filter((v) => nomes.has(v.alunoId))) as Ocupante[], nomes }
  }, [alunos.dados, planos.dados, fixos.dados, rem.dados, desm.dados, repos.dados, ags.dados, agora, nSemanas])
  return { ocup, nomes, juntos: fixos.juntos, carregando }
}
