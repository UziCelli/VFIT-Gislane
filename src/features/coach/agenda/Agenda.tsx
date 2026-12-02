import { collection, query, where } from 'firebase/firestore'
import { useMemo, useState } from 'react'
import type { Usuario } from '../../../lib/acesso'
import { apagarDesmarcacao, cancelarReposicao, cancelarRemarcacao, criarDesmarcacao, salvarHorariosLivres, trocarTipoDesmarcacao } from '../../../lib/acoes'
import { ocupanteDoOriginal, horarioDe, sobrepoe, DIAS_LONGOS, DURACAO_MAX, DURACAO_MIN, DURACAO_PADRAO, LIVRES_MAX, lerPacote, mesmoHorario, rotuloAula, segundaSP, type Horario } from '../../../lib/aulas'
import { db } from '../../../lib/firebase'
import { useHoje, useLista, useSemInternet, TEXTO_SEM_INTERNET } from '../../../lib/hooks'
import { registrarErro } from '../../../lib/log'
import { aulasDoAluno, reposicoesDoPlano, temAulas, tipoDoPlano } from '../../../lib/planos'
import { usePlanos } from '../../../lib/usePlanos'
import { apagarAgendamentoAvaliacao } from '../../../lib/acoes'
import { rotuloAvaliacao } from '../../../lib/avaliacaoAgenda'
import { useDesmarcacoes, useHorariosCoach, useReposicoes, useSincronizarOcupacao, useTodasRemarcacoes, useTodosAgendamentos, useTodosFixos } from '../../../lib/useAgenda'
import { conflitosDaMudanca, SEMANAS_SIMULACAO, textoPacoteEstendido, conflitoNoHorario, nDoCoach, textoConflito, rotuloSelo, saldoReposicao, TIPOS_DESMARCACAO, type Desmarcacao, type TipoDesmarcacao } from '../../../lib/reposicoes'
import { mesDe, nomeDoMes } from '../../../lib/avaliacaoAgenda'
import { usadasNoMes } from '../../../lib/reposicoes'
import { BotaoVoltar } from '../../../voltar'
import { DIAS_SEMANA, horasDoPeriodo, PERIODOS, soCheias, type PeriodoId } from '../../../lib/painelHorarios'
import { Aviso, Botao, campoBase, Cartao, Pagina } from '../../../ui'
import PainelHorarios from '../../agenda/PainelHorarios'

const DIA = 24 * 3600_000
const GRAVAR = 'Não deu para gravar. Tente de novo.'
const dataCurta = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })
const primeiro = (n: string) => n.trim().split(/\s+/)[0] || n

// Tela Agenda (fase 3): aulas da semana atual e da próxima (fixos + remarcações) e os horários em que o coach atende.
// Sem controle de vagas: o aluno não vê a agenda dos outros; o coach vê tudo aqui e pode apagar uma remarcação.
export default function Agenda() {
  const agora = useHoje().getTime()
  useSincronizarOcupacao(agora)
  const horarios = useHorariosCoach()
  const fixos = useTodosFixos()
  const remarcacoes = useTodasRemarcacoes()
  const avaliacoes = useTodosAgendamentos()
  const desm = useDesmarcacoes(null)
  const repos = useReposicoes(null)
  const [menu, setMenu] = useState<string | null>(null) // aula com o menu "Marcar" aberto (alunoId + início)
  const [confirmaTroca, setConfirmaTroca] = useState<{ chave: string; tipo: TipoDesmarcacao | null } | null>(null) // tipo null = desfazer
  const alunos = useLista<Usuario>(useMemo(() => query(collection(db, 'usuarios'), where('papel', '==', 'aluno')), []))
  const planos = usePlanos().dados
  const semInternet = useSemInternet()
  const [erro, setErro] = useState('')
  const [apagando, setApagando] = useState<string | null>(null)
  const falha = (e: unknown) => {
    registrarErro('gravacao', `agenda: ${(e as { code?: string })?.code ?? e}`, e)
    setErro(GRAVAR)
  }

  const ativos = alunos.dados.filter((a) => a.status !== 'arquivado')
  const nomes = new Map(ativos.map((a) => [a.id, a.nome]))
  const perfis = new Map(ativos.map((a) => [a.id, a]))
  // Dia a dia: instante do início do dia -> aulas { aluno, inicio, remarcacao }.
  const seg = segundaSP(agora)
  const duracaoAula = horarios.dados?.duracaoMin ?? DURACAO_PADRAO
  type Linha = { alunoId: string; inicio: number; remarcada: boolean; deEm?: number; remarcacaoId?: string; bloqueadaPor?: number; reposicao?: boolean; reposicaoId?: string; falta?: boolean; desm?: Desmarcacao }
  const porDia = new Map<number, Linha[]>()
  const semAulas: string[] = []
  const fimJanela2 = seg + 14 * DIA
  for (const [alunoId, f] of fixos.dados) {
    if (!nomes.has(alunoId)) continue
    const dele = remarcacoes.dados.filter((r) => r.alunoId === alunoId)
    const perfil = perfis.get(alunoId)
    const plano = planos.find((p) => p.id === perfil?.planoId) ?? null
    // Consultoria não tem aulas; pacote mostra só as aulas do pacote (fechado = nenhuma depois da última).
    const desmDele = desm.dados.filter((x) => x.alunoId === alunoId)
    const sit = aulasDoAluno(plano, f, dele, lerPacote(perfil), agora, 2, desmDele, repos.dados.filter((x) => x.alunoId === alunoId))
    const aulasDele = sit.doPlano
    // Horários salvos que não aparecem na agenda: plano sem aulas ou pacote fechado.
    if (f.length > 0 && !temAulas(tipoDoPlano(plano))) semAulas.push(`${primeiro(nomes.get(alunoId) ?? '')} tem horários salvos, mas o plano dele não tem aulas presenciais. Por isso não aparece aqui.`)
    else if (f.length > 0 && sit.pacote?.fechado) semAulas.push(`${primeiro(nomes.get(alunoId) ?? '')} tem horários salvos, mas o pacote dele fechou. Por isso não aparece aqui.`)
    // Aulas desmarcadas (repoe/cancelada) saem da lista do aluno, mas o coach as vê riscadas com o selo do tipo.
    for (const x of desmDele) {
      // Aula remarcada desmarcada pelo coach: a marca fica na origem (`deEm`) e a linha riscada aparece no destino.
      const rem = dele.find((r) => r.deEm === x.em)
      const inicio = rem ? rem.paraEm : x.em
      if (x.tipo === 'falta' || inicio < seg || inicio >= fimJanela2 || aulasDele.some((a) => a.inicio === inicio && (a.reposicao || (a.remarcada ? a.deEm : a.inicio) === x.em))) continue
      const dia = seg + Math.floor((inicio - seg) / DIA) * DIA
      porDia.set(dia, [...(porDia.get(dia) ?? []), rem ? { alunoId, inicio, remarcada: true, deEm: rem.deEm, remarcacaoId: rem.id, desm: x } : { alunoId, inicio, remarcada: false, desm: x }])
    }
    for (const a of aulasDele) {
      const ocupante = a.remarcacaoId && a.deEm !== undefined ? ocupanteDoOriginal({ id: a.remarcacaoId, deEm: a.deEm }, aulasDele, horarios.dados?.duracaoMin ?? DURACAO_PADRAO) : undefined
      const dia = seg + Math.floor((a.inicio - seg) / DIA) * DIA
      porDia.set(dia, [...(porDia.get(dia) ?? []), { alunoId, ...a, bloqueadaPor: ocupante?.inicio, desm: a.falta ? desmDele.find((x) => x.em === (a.remarcada && a.deEm !== undefined ? a.deEm : a.inicio)) : undefined }])
    }
  }
  // Avaliações físicas agendadas entram no mesmo dia a dia.
  const avPorDia = new Map<number, { id: string; alunoId: string; em: number }[]>()
  for (const v of avaliacoes.dados) {
    if (!nomes.has(v.alunoId)) continue
    const dia = seg + Math.floor((v.em - seg) / DIA) * DIA
    avPorDia.set(dia, [...(avPorDia.get(dia) ?? []), v])
  }
  // Outros alunos no mesmo horário (pela duração) entre as linhas do dia, sem as desmarcadas repoe/cancelada.
  // "Junto" quando a coach confirmou (fixo de um dos dois no `juntos`); senão "Mesmo horário".
  type NoDia = { alunoId: string; inicio: number; junta: boolean }
  const vivas = (d: number): NoDia[] => [
    ...(porDia.get(d) ?? []).filter((l) => !(l.desm && l.desm.tipo !== 'falta')).map((l) => ({ alunoId: l.alunoId, inicio: l.inicio, junta: !l.remarcada && !l.reposicao && !!fixos.juntos.get(l.alunoId)?.some((h) => mesmoHorario(h, horarioDe(l.inicio))) })),
    ...(avPorDia.get(d) ?? []).map((v) => ({ alunoId: v.alunoId, inicio: v.em, junta: false })),
  ]
  const selosDe = (d: number, alunoId: string, inicio: number, minhaJunta: boolean) => {
    const outros = vivas(d).filter((o) => o.alunoId !== alunoId && sobrepoe(inicio, o.inicio, duracaoAula))
    const nome = (l: NoDia[]) => [...new Set(l.map((o) => primeiro(nomes.get(o.alunoId) ?? '')))].join(', ')
    return { juntos: nome(outros.filter((o) => minhaJunta || o.junta)), mesmo: nome(outros.filter((o) => !minhaJunta && !o.junta)) }
  }
  const SelosHorario = ({ s }: { s: { juntos: string; mesmo: string } }) => (
    <>
      {s.juntos && <span className="rounded-full bg-sky-500/20 px-2 py-1 text-xs font-semibold text-sky-300">Junto com {s.juntos}</span>}
      {s.mesmo && <span className="rounded-full bg-amber-500/20 px-2 py-1 text-xs font-semibold text-amber-300">Mesmo horário que {s.mesmo}</span>}
    </>
  )
  // Reposições por aluno: saldo para marcar e o uso do mês ("já usou X de N em dezembro"; o coach não é bloqueado pelo limite).
  const mesAgora = mesDe(agora)
  const saldos = ativos
    .map((al) => {
      const mine = desm.dados.filter((x) => x.alunoId === al.id)
      const n = saldoReposicao(mine, repos.dados.filter((x) => x.alunoId === al.id))
      const N = reposicoesDoPlano(planos.find((p) => p.id === al.planoId))
      return { id: al.id, nome: al.nome, n, usadas: N > 0 ? ` (já usou ${usadasNoMes(mine, mesAgora)} de ${N} em ${nomeDoMes(mesAgora)})` : '' }
    })
    .filter((x) => x.n > 0)
  // Só deixa gravar ou restaurar horário com tudo carregado.
  const pronto = !fixos.carregando && !remarcacoes.carregando && !avaliacoes.carregando && !desm.carregando && !repos.carregando && !horarios.carregando
  const carregando = (fixos.carregando || alunos.carregando) && fixos.dados.size === 0
  const semanas = [0, 1].map((s) => Array.from({ length: 7 }, (_, i) => seg + (s * 7 + i) * DIA))
  // Avaliações depois destas duas semanas (dá para agendar até 4 semanas à frente): lista própria, com o mesmo Apagar.
  const fimJanela = seg + 14 * DIA
  const depoisRepos = repos.dados.filter((x) => nomes.has(x.alunoId) && x.em >= fimJanela)
  const depois = [
    ...avaliacoes.dados.filter((v) => nomes.has(v.alunoId) && v.em >= fimJanela).map((v) => ({ ...v, repo: false })),
    ...depoisRepos.map((x) => ({ ...x, repo: true })),
  ].sort((a, b) => a.em - b.em)

  return (
    <Pagina titulo="Agenda" voltar={<BotaoVoltar para="/alunos" />}>
      {erro && <div className="mb-4"><Aviso>{erro}</Aviso></div>}
      {saldos.length > 0 && (
        <Cartao className="mb-4 space-y-1 !p-3">
          <h2 className="text-sm font-bold">Reposições para marcar</h2>
          {saldos.map((x) => <p key={x.id} className="text-sm text-slate-300">{primeiro(x.nome)}: {x.n} {x.n === 1 ? 'reposição' : 'reposições'} para marcar{x.usadas}</p>)}
        </Cartao>
      )}
      <p className="mb-4 text-xs text-slate-400">Horário de São Paulo. Dois alunos no mesmo horário só com a sua confirmação de que treinam juntos.</p>
      {semAulas.map((t) => <Cartao key={t} className="mb-2 !p-3 text-sm text-amber-300">{t}</Cartao>)}
      {carregando ? (
        <p className="text-slate-400">Carregando…</p>
      ) : fixos.dados.size === 0 && avaliacoes.dados.length === 0 ? (
        <Cartao className="mb-4 text-slate-400">{semInternet ? TEXTO_SEM_INTERNET : 'Nenhum aluno com horário fixo ainda. Em Alunos, abra a engrenagem de um aluno com plano e toque em Horários das aulas.'}</Cartao>
      ) : (
        semanas.map((dias, s) => (
          <section key={s} className="mb-5 space-y-2">
            <h2 className="text-base font-bold">{s === 0 ? 'Esta semana' : 'Próxima semana'}</h2>
            {dias.map((d) => {
              const aulas = (porDia.get(d) ?? []).sort((a, b) => a.inicio - b.inicio)
              const avs = (avPorDia.get(d) ?? []).sort((a, b) => a.em - b.em)
              const hoje = agora >= d && agora < d + DIA
              return (
                <Cartao key={d} className="space-y-1 !p-3">
                  <p className={`text-sm font-semibold ${hoje ? 'text-marca-300' : 'text-slate-300'}`}>
                    {DIAS_LONGOS[new Date(d - 3 * 3600_000).getUTCDay()]} {dataCurta(d)}{hoje ? ' · hoje' : ''}
                  </p>
                  {aulas.length === 0 && avs.length === 0 ? (
                    <p className="text-xs text-slate-400">Sem aulas</p>
                  ) : (
                    <ul className="divide-y divide-white/5">
                      {avs.map((v) => (
                        <li key={v.id} className="flex min-h-11 items-center gap-2 py-1 text-sm">
                          <span className="w-12 font-semibold tabular-nums">{rotuloAvaliacao(v.em).slice(-5)}</span>
                          <span className="min-w-0 flex-1 truncate">{primeiro(nomes.get(v.alunoId) ?? '')}</span>
                          <span className="rounded-full bg-emerald-500/20 px-2 py-1 text-xs font-semibold text-emerald-300">Avaliação</span>
                          <SelosHorario s={selosDe(d, v.alunoId, v.em, false)} />
                          {apagando === v.id ? (
                            <>
                              <Botao tipo="alerta" onClick={() => { setErro(''); apagarAgendamentoAvaliacao(v.id).catch(falha); setApagando(null) }}>Apagar</Botao>
                              <Botao onClick={() => setApagando(null)}>Voltar</Botao>
                            </>
                          ) : (
                            <Botao onClick={() => setApagando(v.id)}>Apagar avaliação</Botao>
                          )}
                        </li>
                      ))}
                      {aulas.map((a) => {
                        const chave = `${a.alunoId}${a.inicio}`
                        const feita = a.desm !== undefined // desmarcada (riscada) ou com falta
                        const reposDela = a.desm ? repos.dados.find((r) => r.id === a.desm!.id) : undefined
                        const aberto = menu === chave
                        const marcar = (tipo: TipoDesmarcacao | null) => {
                          setErro('')
                          setMenu(null)
                          setConfirmaTroca(null)
                          const antiga = a.desm
                          const origem = a.remarcada && a.deEm !== undefined ? a.deEm : a.inicio // a marca é da aula fixa de origem
                          const mes = mesDe(origem)
                          const todos = desm.dados.filter((x) => x.alunoId === a.alunoId)
                          // Recolocar a aula na lista (Desfazer, ou Mudar para Faltou vindo de repoe/cancelada) não pode cair em cima de
                          // reposição, avaliação ou outra aula do aluno. A lista já exclui a própria linha desmarcada; nada é ignorado por início,
                          // então outra aula (ex.: remarcada) no mesmo instante bloqueia.
                          if (antiga && antiga.tipo !== 'falta' && (tipo === null || tipo === 'falta')) {
                            const aulasAluno = [
                              ...[...porDia.values()].flat().filter((l) => l.alunoId === a.alunoId && !(l.desm && l.desm.tipo !== 'falta')).map((l) => ({ inicio: l.inicio, remarcada: false, reposicao: l.reposicao })),
                              ...repos.dados.filter((r) => r.alunoId === a.alunoId && r.id !== antiga.id).map((r) => ({ inicio: r.em, remarcada: false, reposicao: true })),
                            ]
                            const c = conflitoNoHorario(a.inicio, { aulas: aulasAluno, ags: avaliacoes.dados.filter((v) => v.alunoId === a.alunoId) }, duracaoAula)
                            if (c) return setErro(textoConflito(c))
                          }
                          if (tipo === 'repoe' && antiga?.tipo !== 'repoe') {
                            // "Desmarcou" estende o pacote em uma aula no fim: não pode cair em avaliação ou reposição existente.
                            const perfilA = perfis.get(a.alunoId)
                            const planoA = planos.find((p) => p.id === perfilA?.planoId)
                            const baseA = perfilA ? lerPacote(perfilA) : undefined
                            const fx = fixos.dados.get(a.alunoId) ?? []
                            const rm = remarcacoes.dados.filter((r) => r.alunoId === a.alunoId)
                            const rp = repos.dados.filter((r) => r.alunoId === a.alunoId)
                            const sim = (d: Desmarcacao[]) => aulasDoAluno(planoA ?? null, fx, rm, baseA, agora, SEMANAS_SIMULACAO, d, rp).fixas
                            const nova: Desmarcacao = { id: 'simulada', alunoId: a.alunoId, em: origem, tipo: 'repoe' }
                            const c = conflitosDaMudanca(sim(todos), sim([...todos.filter((x) => x.id !== antiga?.id), nova]), rp, avaliacoes.dados.filter((v) => v.alunoId === a.alunoId), agora, duracaoAula)[0]
                            if (c) return setErro(textoPacoteEstendido(c, 'coach'))
                          }
                          if (tipo === null && antiga) return void apagarDesmarcacao(antiga.id, reposDela?.id).catch(falha)
                          if (tipo === null || tipo === antiga?.tipo) return
                          const n = nDoCoach(todos.filter((x) => x.id !== antiga?.id), a.alunoId, mes, tipo)
                          if (n === null) return setErro('Não há mais número livre para marcar nesta aula este mês.')
                          if (antiga) trocarTipoDesmarcacao(antiga, tipo, n, reposDela?.id).catch(falha)
                          else criarDesmarcacao(a.alunoId, n, origem, tipo, true).catch(falha)
                        }
                        return (
                          <li key={chave} className="py-1 text-sm">
                            <div className="flex min-h-11 flex-wrap items-center gap-2">
                              <span className={`w-12 font-semibold tabular-nums ${a.desm && a.desm.tipo !== 'falta' ? 'line-through opacity-60' : ''}`}>{rotuloAula(a.inicio).slice(4)}</span>
                              <span className={`min-w-0 flex-1 truncate ${a.desm && a.desm.tipo !== 'falta' ? 'line-through opacity-60' : ''}`}>{primeiro(nomes.get(a.alunoId) ?? '')}</span>
                              {a.desm && <span className="rounded-full bg-red-500/20 px-2 py-1 text-xs font-semibold text-red-300">{rotuloSelo(a.desm.tipo)}</span>}
                              {!(a.desm && a.desm.tipo !== 'falta') && <SelosHorario s={selosDe(d, a.alunoId, a.inicio, !a.remarcada && !a.reposicao && !!fixos.juntos.get(a.alunoId)?.some((h) => mesmoHorario(h, horarioDe(a.inicio))))} />}
                              {a.reposicao && <span className="rounded-full bg-sky-500/20 px-2 py-1 text-xs font-semibold text-sky-300">Reposição</span>}
                              {a.remarcada && a.deEm !== undefined && <span className="rounded-full bg-amber-500/20 px-2 py-1 text-xs font-semibold text-amber-300">Remarcada de {rotuloAula(a.deEm)}</span>}
                              {a.reposicao && a.reposicaoId && (apagando === a.reposicaoId ? (
                                <>
                                  <Botao tipo="alerta" onClick={() => { setErro(''); cancelarReposicao(a.reposicaoId!).catch(falha); setApagando(null) }}>Apagar</Botao>
                                  <Botao onClick={() => setApagando(null)}>Voltar</Botao>
                                </>
                              ) : (
                                <Botao onClick={() => setApagando(a.reposicaoId!)}>Apagar reposição</Botao>
                              ))}
                              {!a.reposicao && <Botao disabled={!pronto} onClick={() => { setMenu(aberto ? null : chave); setConfirmaTroca(null) }}>{feita ? 'Mudar' : 'Marcar'}</Botao>}
                              {a.remarcacaoId && !feita && (a.bloqueadaPor === undefined && a.deEm !== undefined && conflitoNoHorario(a.deEm, { aulas: [], ags: avaliacoes.dados.filter((v) => v.alunoId === a.alunoId) }, duracaoAula) ? (
                                <span className="text-xs text-slate-400">Para apagar, apague antes a avaliação marcada no horário original ({rotuloAula(a.deEm)})</span>
                              ) : a.bloqueadaPor !== undefined ? (
                                <span className="text-xs text-slate-400">Para apagar, apague antes a remarcação que está em {rotuloAula(a.bloqueadaPor)}</span>
                              ) : apagando === a.remarcacaoId ? (
                                <>
                                  <Botao tipo="alerta" onClick={() => { setErro(''); cancelarRemarcacao(a.remarcacaoId!).catch(falha); setApagando(null) }}>Apagar</Botao>
                                  <Botao onClick={() => setApagando(null)}>Voltar</Botao>
                                </>
                              ) : (
                                <Botao onClick={() => setApagando(a.remarcacaoId!)}>Apagar remarcação</Botao>
                              ))}
                            </div>
                            {aberto && (
                              <div className="space-y-2 pb-2">
                                {reposDela && confirmaTroca?.chave === chave ? (
                                  <>
                                    <p className="text-sm text-amber-300">Esta aula já tem reposição marcada ({rotuloAula(reposDela.em)}). Ela será apagada junto. Continuar?</p>
                                    <div className="flex gap-2">
                                      <Botao tipo="alerta" onClick={() => marcar(confirmaTroca.tipo)}>Continuar</Botao>
                                      <Botao onClick={() => setConfirmaTroca(null)}>Voltar</Botao>
                                    </div>
                                  </>
                                ) : (
                                  <div className="flex flex-wrap gap-2">
                                    {TIPOS_DESMARCACAO.map((t) => (
                                      <Botao key={t.id} disabled={a.desm?.tipo === t.id} onClick={() => (reposDela && t.id !== 'repoe' ? setConfirmaTroca({ chave, tipo: t.id }) : marcar(t.id))}>{t.rotulo}</Botao>
                                    ))}
                                    {feita && <Botao tipo="alerta" onClick={() => (reposDela ? setConfirmaTroca({ chave, tipo: null }) : marcar(null))}>Desfazer</Botao>}
                                  </div>
                                )}
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </Cartao>
              )
            })}
          </section>
        ))
      )}
      {!carregando && depois.length > 0 && (
        <section className="mb-5 space-y-2">
          <h2 className="text-base font-bold">{depoisRepos.length > 0 ? 'Próximas avaliações e reposições' : 'Próximas avaliações'}</h2>
          <Cartao className="!p-3">
            <ul className="divide-y divide-white/5">
              {depois.map((v) => {
                const chave = `${v.repo ? 'r' : 'a'}:${v.id}` // avaliação e reposição usam o mesmo formato de id
                return (
                  <li key={chave} className="flex min-h-11 items-center gap-2 py-1 text-sm">
                    <span className="font-semibold tabular-nums">{rotuloAvaliacao(v.em)} ({dataCurta(v.em)})</span>
                    <span className="min-w-0 flex-1 truncate">{primeiro(nomes.get(v.alunoId) ?? '')}</span>
                    {v.repo && <span className="rounded-full bg-sky-500/20 px-2 py-1 text-xs font-semibold text-sky-300">Reposição</span>}
                    {apagando === chave ? (
                      <>
                        <Botao tipo="alerta" onClick={() => { setErro(''); (v.repo ? cancelarReposicao(v.id) : apagarAgendamentoAvaliacao(v.id)).catch(falha); setApagando(null) }}>Apagar</Botao>
                        <Botao onClick={() => setApagando(null)}>Voltar</Botao>
                      </>
                    ) : (
                      <Botao onClick={() => setApagando(chave)}>{v.repo ? 'Apagar reposição' : 'Apagar avaliação'}</Botao>
                    )}
                  </li>
                )
              })}
            </ul>
          </Cartao>
        </section>
      )}
      <Livres livres={horarios.dados?.livres ?? []} duracaoMin={horarios.dados?.duracaoMin ?? DURACAO_PADRAO} onErro={falha} />
    </Pagina>
  )
}

// Meus horários livres: painel por período, um botão por horário. Grava ao tocar (sem await: a tela já mostra o valor).
function Livres({ livres, duracaoMin, onErro }: { livres: Horario[]; duracaoMin: number; onErro: (e: unknown) => void }) {
  const [quebrados, setQuebrados] = useState(false)
  const cheio = livres.length >= LIVRES_MAX
  const salvar = (l: Horario[], d = duracaoMin) => salvarHorariosLivres(l, d).catch(onErro)
  const mostraQuebrados = quebrados || !soCheias(livres) // com horário quebrado já salvo, os de 15 em 15 ficam ligados
  const linhas = Object.fromEntries(PERIODOS.map((p) => [p.id, horasDoPeriodo(p.id, mostraQuebrados, livres.map((h) => h.hora))])) as Record<PeriodoId, string[]>
  const ativo = (h: Horario) => livres.some((x) => mesmoHorario(x, h))
  return (
    <Cartao className="space-y-3">
      <h2 className="text-base font-bold">Meus horários livres</h2>
      <p className="text-xs text-slate-400">Os alunos só remarcam para estes horários.</p>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" className="h-5 w-5" checked={mostraQuebrados} disabled={!soCheias(livres)} onChange={(e) => setQuebrados(e.target.checked)} />
        Horários quebrados (de 15 em 15)
      </label>
      <PainelHorarios
        mostrarVazios
        dias={DIAS_SEMANA}
        linhas={linhas}
        estado={(h) => (ativo(h) ? 'ativo' : cheio ? 'off' : 'livre')}
        onToque={(h) => salvar(ativo(h) ? livres.filter((x) => !mesmoHorario(x, h)) : [...livres, h])}
      />
      {cheio && <p className="text-sm text-amber-300">Máximo de {LIVRES_MAX} horários.</p>}
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-slate-400">Duração da aula (minutos)</span>
        <select className={`${campoBase} min-h-11 px-2`} value={duracaoMin} onChange={(e) => salvar(livres, Number(e.target.value))}>
          {Array.from({ length: (DURACAO_MAX - DURACAO_MIN) / 15 + 1 }, (_, i) => DURACAO_MIN + i * 15).map((m) => <option key={m} value={m}>{m} min</option>)}
        </select>
      </label>
    </Cartao>
  )
}
