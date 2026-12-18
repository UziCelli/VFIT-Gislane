import { useMemo, type ReactNode } from 'react'
import type { Usuario } from '../../../lib/acesso'
import { compromissosNoPeriodo, type DadosAgenda } from '../../../lib/agendaCoach'
import { DURACAO_PADRAO, horarioDe, segundaSP } from '../../../lib/aulas'
import { TEXTO_SEM_INTERNET, useHoje, useSemInternet } from '../../../lib/hooks'
import { usePlanos } from '../../../lib/usePlanos'
import { useDesmarcacoes, useHorariosCoach, useReposicoes, useTodasRemarcacoes, useTodosAgendamentos, useTodosFixos } from '../../../lib/useAgenda'
import { IcChevron, IcMais, IcGrupo } from '../../../icones'
import { Cartao } from '../../../ui'
import { LinhaAula, proximaAula, tipoAula } from '../agenda/LinhaAula'

const DIA = 24 * 3600_000
const primeiro = (n: string) => n.trim().split(/\s+/)[0] || n

// Início do coach, bloco do meio: a próxima aula em destaque + a fila (`children`) na coluna principal; agenda de hoje e atalhos na lateral.
// No celular tudo empilha. Lê a mesma agenda da tela Agenda (mesmos dados, nada novo no banco).
export default function AgendaHoje({ alunos, carregandoAlunos, erroAlunos, children }: { alunos: (Usuario & { id: string })[]; carregandoAlunos: boolean; erroAlunos: boolean; children: ReactNode }) {
  const agora = useHoje(60_000).getTime() // a "Próxima" avança sozinha com o relógio
  const horarios = useHorariosCoach()
  const fixos = useTodosFixos()
  const remarcacoes = useTodasRemarcacoes()
  const avaliacoes = useTodosAgendamentos()
  const desm = useDesmarcacoes(null)
  const repos = useReposicoes(null)
  const planosEstado = usePlanos()
  const planos = planosEstado.dados
  const ativos = useMemo(() => alunos.filter((a) => a.status !== 'arquivado'), [alunos])
  const nomes = new Map(ativos.map((a) => [a.id, primeiro(a.nome)]))
  const dados: DadosAgenda = useMemo(
    () => ({ alunos: ativos, planos, fixos: fixos.dados, juntos: fixos.juntos, atualizados: fixos.atualizados, remarcacoes: remarcacoes.dados, desmarcacoes: desm.dados, reposicoes: repos.dados, avaliacoes: avaliacoes.dados, duracaoMin: horarios.dados?.duracaoMin ?? DURACAO_PADRAO }),
    [ativos, planos, fixos.dados, fixos.juntos, fixos.atualizados, remarcacoes.dados, desm.dados, repos.dados, avaliacoes.dados, horarios.dados?.duracaoMin],
  )
  const hojeIni = segundaSP(agora) + ((horarioDe(agora).dia + 6) % 7) * DIA
  const hoje = useMemo(() => compromissosNoPeriodo(dados, hojeIni, hojeIni + DIA).sort((a, b) => a.inicio - b.inicio), [dados, hojeIni])
  // Agenda só é definitiva com TODAS as leituras prontas: com uma faltando, uma aula cancelada apareceria como próxima
  // e "Nenhuma aula hoje" poderia ser falso. Qualquer erro troca a agenda por um aviso.
  const leituras = [horarios, fixos, remarcacoes, avaliacoes, desm, repos, planosEstado]
  const carregando = carregandoAlunos || leituras.some((l) => l.carregando)
  const erro = erroAlunos || leituras.some((l) => !!l.erro)
  const semInternet = useSemInternet()
  const aviso = <p role="alert" className="py-3 text-sm text-amber-200">{semInternet ? TEXTO_SEM_INTERNET : 'Não foi possível carregar a agenda. Tente de novo.'}</p>
  const proxima = proximaAula(hoje, agora)
  const futuras = hoje.filter((x) => x.inicio >= agora || x.riscada)
  const anteriores = hoje.filter((x) => x.inicio < agora && !x.riscada)

  return (
    <div className="mb-3 grid gap-3 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:items-start">
      <div className="grid min-w-0 gap-3">
        <section aria-label="Próxima aula" className="vidro-escuro min-w-0 rounded-3xl p-5 desktop:rounded-xl">
          {erro ? aviso : carregando ? <p className="text-sm text-slate-300">Carregando a agenda…</p> : proxima ? (
            <>
              <p className="text-xs font-bold uppercase tracking-widest text-amber-300">Próxima aula · {horarioDe(proxima.inicio).hora}</p>
              <h2 className="mt-2 truncate text-2xl font-extrabold">{nomes.get(proxima.alunoId) ?? 'Aluno'}</h2>
              <p className="mb-4 text-sm text-slate-300">{tipoAula(proxima)}{proxima.remarcada ? '' : ' · Aula agendada'}</p>
              <a href="#/agenda" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-amber-400 px-5 font-semibold text-slate-950">Abrir agenda</a>
            </>
          ) : (
            <>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-300">Agenda de hoje</p>
              <h2 className="mt-2 text-2xl font-extrabold">Sem próximas aulas</h2>
              <p className="mb-4 text-sm text-slate-300">{hoje.length ? 'Todos os horários de hoje já passaram.' : 'Nenhuma aula hoje.'}</p>
              <a href="#/agenda" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-amber-400 px-5 font-semibold text-slate-950">Incluir aula</a>
            </>
          )}
        </section>
        {children}
      </div>
      <div className="grid min-w-0 gap-3">
        <Cartao className="!py-3">
          <div className="flex min-h-11 items-center justify-between gap-2">
            <h2 id="agenda-hoje" className="text-lg font-bold">Agenda de hoje</h2>
            <a href="#/agenda" className="flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-marca-300">Ver agenda <IcChevron className="size-4" /></a>
          </div>
          {erro ? aviso : carregando ? <p className="py-3 text-sm text-slate-300">Carregando…</p> : hoje.length === 0 ? <p className="py-3 text-sm text-slate-300">Nenhuma aula hoje.</p> : (
            <ul className="divide-y divide-white/5">
              {[...futuras, ...anteriores].map((x) => <li key={`${x.tipo}${x.alunoId}${x.inicio}`}><LinhaAula x={x} nome={nomes.get(x.alunoId) ?? 'Aluno'} agora={agora} proxima={x === proxima} href="#/agenda" /></li>)}
            </ul>
          )}
        </Cartao>
        <Cartao className="!py-3">
          <h2 className="flex min-h-11 items-center text-lg font-bold">Atalhos</h2>
          <a href="#/agenda" className="flex min-h-12 items-center gap-3 border-t border-white/5 text-sm font-semibold"><IcMais className="size-5 text-slate-300" /><span className="flex-1">Incluir aula</span><IcChevron className="size-4 text-slate-400" /></a>
          <a href="#/alunos" className="flex min-h-12 items-center gap-3 border-t border-white/5 text-sm font-semibold"><IcGrupo className="size-5 text-slate-300" /><span className="flex-1">Ver alunos ({ativos.length})</span><IcChevron className="size-4 text-slate-400" /></a>
        </Cartao>
      </div>
    </div>
  )
}
