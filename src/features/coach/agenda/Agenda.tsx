import { collection, query, where } from 'firebase/firestore'
import { useMemo, useState, type ReactNode } from 'react'
import type { Usuario } from '../../../lib/acesso'
import { apagarAgendamentoAvaliacao, cancelarReposicao, cancelarRemarcacao, criarDesmarcacao, criarRemarcacaoCoach, desfazerMarcacaoRepetida, reporAula, salvarHorariosLivres, trocarTipoDesmarcacao } from '../../../lib/acoes'
import { aulasParaRepor, conflitoAoDesfazer, podeRepor, compromissosNoPeriodo, SEMANAS_PARA_REPOR, foraDaAgenda, gradeDoMes, origem as origemDaAula, porDia, type Compromisso, type DadosAgenda } from '../../../lib/agendaCoach'
import { anoMesSP, DIAS_LONGOS, DURACAO_MAX, DURACAO_MIN, DURACAO_PADRAO, horarioDe, instanteNaSemana, LIVRES_MAX, lerPacote, mesmoHorario, nLivreCoach, nomeMes, rotuloAula, segundaSP, semanaDe, sobrepoe, type Horario } from '../../../lib/aulas'
import { db } from '../../../lib/firebase'
import { avaliacoesPendentes } from '../../../lib/avaliacao'
import { docParaMesoSeguro, type MesoSalvo } from '../../../lib/conversores'
import { useHoje, useLista, useSemInternet, TEXTO_SEM_INTERNET } from '../../../lib/hooks'
import { NAO_CONFIRMADO, OrigemReposta } from '../../../lib/reporAula'
import { haVersaoNova, TEXTO_RECARREGAR } from '../../../lib/atualizar'
import { registrarErro } from '../../../lib/log'
import { reposicoesDoPlano, aulasDoAluno } from '../../../lib/planos'
import { usePlanos } from '../../../lib/usePlanos'
import { mesDe, nomeDoMes } from '../../../lib/avaliacaoAgenda'
import { useDesmarcacoes, useHorariosCoach, useReposicoes, useSincronizarOcupacao, useTodasRemarcacoes, useTodosAgendamentos, useTodosFixos } from '../../../lib/useAgenda'
import { conflitosDaMudanca, SEMANAS_SIMULACAO, semReposicao, textoPacoteEstendido, conflitoNoHorario, nDoCoach, textoConflito, saldoReposicao, origemDoCredito, origensEmConflito, textoCreditoRepetido, rotuloSelo, TIPOS_DESMARCACAO, usadasNoMes, type Desmarcacao, type TipoDesmarcacao, type Reposicao } from '../../../lib/reposicoes'
import { IcChevron } from '../../../icones'
import { BotaoVoltar } from '../../../voltar'
import { DIAS_SEMANA, horasDoPeriodo, PERIODOS, soCheias, type PeriodoId } from '../../../lib/painelHorarios'
import { Aviso, Botao, campoBase, Cartao, classesOpcao, Folha, Pagina } from '../../../ui'
import PainelHorarios from '../../agenda/PainelHorarios'
import { LinhaAula, proximaAula, SELO_AULA } from './LinhaAula'
import SeletorDiaHora from '../../agenda/SeletorDiaHora'

const DIA = 24 * 3600_000
const GRAVAR = 'Não deu para gravar. Tente de novo.'
const primeiro = (n: string) => n.trim().split(/\s+/)[0] || n
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const fmt = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString('pt-BR', { ...o, timeZone: 'America/Sao_Paulo' })
const dataCurta = (t: number) => fmt(t, { day: '2-digit', month: '2-digit' })
const diaRotulo = (t: number) => `${cap(DIAS_LONGOS[horarioDe(t).dia])} ${dataCurta(t)}`
const diaHora = (t: number) => `${DIAS_LONGOS[horarioDe(t).dia].slice(0, 3)} ${dataCurta(t)} · ${horarioDe(t).hora}`
const chaveDe = (c: Compromisso) => `${c.tipo}:${c.alunoId}:${c.inicio}`

type Repor = { alunoId: string; origem?: number } // folha "Repor aula": aluno e, se já se sabe, a aula (ou o crédito) que está sendo reposta
type Passo = { id: 'acoes' } | { id: 'remarcar' } | { id: 'apagar'; texto: string; online?: boolean; fazer: () => Promise<unknown>} | { id: 'troca'; tipo: TipoDesmarcacao; repo: Reposicao; marca: Desmarcacao }

// Agenda do coach: mês inteiro + lista do dia (A3). Tocar num compromisso abre a folha de ações (B1 aula, B2 remarcar, B3 apagar).
export default function Agenda() {
  const agora = useHoje().getTime()
  const relogio = useHoje(60_000).getTime() // só para o que depende do minuto (próxima aula, anteriores); `agora` alimenta a ocupação e não deve recalcular a cada minuto
  useSincronizarOcupacao(agora)
  const horarios = useHorariosCoach()
  const fixos = useTodosFixos()
  const remarcacoes = useTodasRemarcacoes()
  const avaliacoes = useTodosAgendamentos()
  const desm = useDesmarcacoes(null)
  const repos = useReposicoes(null)
  const alunos = useLista<Usuario>(useMemo(() => query(collection(db, 'usuarios'), where('papel', '==', 'aluno')), []))
  const listaPlanos = usePlanos()
  const planos = listaPlanos.dados
  const semInternet = useSemInternet()
  const [erro, setErro] = useState('')
  const [mes, setMes] = useState(() => anoMesSP(agora))
  const [diaSel, setDiaSel] = useState(() => segundaSP(agora) + ((horarioDe(agora).dia + 6) % 7) * DIA)
  const [aberta, setAberta] = useState<string | null>(null) // chave do compromisso com a folha aberta
  const [passo, setPasso] = useState<Passo>({ id: 'acoes' })
  const [escolhido, setEscolhido] = useState<number | null>(null) // horário escolhido na folha Remarcar
  const [salvando, setSalvando] = useState(false)
  const [msg, setMsg] = useState('')
  const [repor, setRepor] = useState<Repor | null>(null)
  const [rAluno, setRAluno] = useState('')
  const [rOrigem, setROrigem] = useState('') // `${instante da aula de origem}`
  const [rData, setRData] = useState('')
  const [rHora, setRHora] = useState('')
  const [rSalvando, setRSalvando] = useState(false)
  // Desfazer/conciliar: a aula (pela origem gravada) e a marcação esperando confirmação. `id` = a marcação escolhida na agenda.
  const [conciliar, setConciliar] = useState<{ alunoId: string; em: number; id?: string } | null>(null)
  const [cConfirma, setCConfirma] = useState<{ marca: Desmarcacao; repo?: Reposicao } | null>(null) // o que a tela mostrava ao pedir
  const [cErro, setCErro] = useState('')
  const [cEnviando, setCEnviando] = useState(false)
  const [rErro, setRErro] = useState('')
  const [gravando, setGravando] = useState(false) // troca de tipo/apagar reposição esperando o servidor: trava outro toque
  const falha = (e: unknown) => {
    registrarErro('gravacao', `agenda: ${(e as { code?: string })?.code ?? e}`, e)
    setErro(GRAVAR)
  }

  const ativos = useMemo(() => alunos.dados.filter((a) => a.status !== 'arquivado'), [alunos.dados])
  const nomes = new Map(ativos.map((a) => [a.id, a.nome]))
  const nomeDe = (id: string) => primeiro(nomes.get(id) ?? '')
  const duracaoAula = horarios.dados?.duracaoMin ?? DURACAO_PADRAO
  const dados: DadosAgenda = useMemo(
    () => ({ alunos: ativos, planos, fixos: fixos.dados, juntos: fixos.juntos, atualizados: fixos.atualizados, remarcacoes: remarcacoes.dados, desmarcacoes: desm.dados, reposicoes: repos.dados, avaliacoes: avaliacoes.dados, duracaoMin: duracaoAula }),
    [ativos, planos, fixos.dados, fixos.juntos, fixos.atualizados, remarcacoes.dados, desm.dados, repos.dados, avaliacoes.dados, duracaoAula],
  )
  const grade = useMemo(() => gradeDoMes(mes.ano, mes.mes), [mes])
  const lista = useMemo(() => compromissosNoPeriodo(dados, grade.desde, grade.ate), [dados, grade])
  const dias = useMemo(() => porDia(lista), [lista])
  const doDia = dias.get(diaSel) ?? []
  const avisos = useMemo(() => foraDaAgenda(dados, agora), [dados, agora])
  const c = aberta ? lista.find((x) => chaveDe(x) === aberta) ?? null : null

  // Selo "Avaliação pendente" na lista do dia: a mesma regra da fila do Início; só com tudo lido e sem erro.
  const mesos = useLista<MesoSalvo & { id: string }>(useMemo(() => query(collection(db, 'mesos')), []))
  const feitas = useLista<{ alunoId: string; data: string }>(useMemo(() => query(collection(db, 'avaliacoes')), []))
  const semAvaliacao = useMemo(() => {
    if ([mesos, feitas, avaliacoes].some((l) => l.carregando || l.erro)) return new Set<string>()
    const ids = new Set(ativos.map((a) => a.id))
    const doAtivo = mesos.dados.filter((d) => ids.has(d.alunoId)).flatMap((d) => { const meso = docParaMesoSeguro(d); return meso ? [{ id: d.id, alunoId: d.alunoId, meso }] : [] })
    return new Set(avaliacoesPendentes(doAtivo, feitas.dados, avaliacoes.dados, new Date(agora)).map((x) => x.alunoId))
  }, [ativos, mesos, feitas, avaliacoes, agora])

  // Reposições por aluno: saldo para marcar e o uso do mês (o coach não é bloqueado pelo limite).
  const mesAgora = mesDe(agora)
  const saldos = ativos
    .map((al) => {
      const mine = desm.dados.filter((x) => x.alunoId === al.id)
      const n = saldoReposicao(mine, repos.dados.filter((x) => x.alunoId === al.id))
      const N = reposicoesDoPlano(planos.find((p) => p.id === al.planoId))
      return { id: al.id, nome: al.nome, n, usadas: N > 0 ? ` (já usou ${usadasNoMes(mine, mesAgora)} de ${N} em ${nomeDoMes(mesAgora)})` : '' }
    })
    .filter((x) => x.n > 0)
  // Mesma aula com 2+ créditos: aparece sempre, mesmo com saldo zero, para o coach conciliar.
  const repetidas = ativos.flatMap((al) => [...origensEmConflito(desm.dados.filter((x) => x.alunoId === al.id))]
    .map((o) => ({ chave: o, alunoId: al.id, nome: primeiro(al.nome), em: Number(o.slice(al.id.length + 1)) })))
  // Só deixa gravar com tudo carregado.
  const pronto = !fixos.carregando && !remarcacoes.carregando && !avaliacoes.carregando && !desm.carregando && !repos.carregando && !horarios.carregando && !listaPlanos.carregando && !gravando
  const carregando = (fixos.carregando || alunos.carregando) && fixos.dados.size === 0
  const erroLeitura = fixos.erro || alunos.erro || remarcacoes.erro || avaliacoes.erro || desm.erro || repos.erro || horarios.erro || listaPlanos.erro

  const escolherDia = (d: { inicio: number; doMes: boolean }) => {
    setDiaSel(d.inicio)
    if (!d.doMes) setMes(anoMesSP(d.inicio))
  }
  // Semana visível (segunda a domingo) em vez do mês inteiro: a grade do mês já traz as semanas inteiras, então a lista cobre a semana.
  const semanaIni = segundaSP(diaSel)
  const diasSemana = Array.from({ length: 7 }, (_, i) => semanaIni + i * DIA)
  const irSemana = (n: number) => escolherDia({ inicio: diaSel + n * 7 * DIA, doMes: false })
  const hojeIni = segundaSP(agora) + ((horarioDe(agora).dia + 6) % 7) * DIA
  const ehHoje = diaSel === hojeIni
  const proxima = ehHoje ? proximaAula(doDia, relogio) : undefined
  const extraAula = (x: Compromisso): ReactNode => (
    <>
      {(semAvaliacao.has(x.alunoId) || podeRepor(x, relogio)) && (
        <span className="my-0.5 flex flex-wrap gap-1">
          {podeRepor(x, relogio) && <span className={`${SELO_AULA} bg-white/10 text-slate-200`}>Repor?</span>}
          {x.tipo === 'aula' && !x.riscada && semAvaliacao.has(x.alunoId) && <span className={`${SELO_AULA} bg-amber-500/20 text-amber-300`}>Avaliação pendente</span>}
        </span>
      )}
      {x.juntoCom.length > 0 && <span className="block truncate text-xs text-slate-300">Junto com {x.juntoCom.map(nomeDe).join(', ')}</span>}
      {x.mesmoHorarioQue.length > 0 && <span className="block truncate text-xs text-amber-300">Mesmo horário que {x.mesmoHorarioQue.map(nomeDe).join(', ')}</span>}
    </>
  )
  const linhaDe = (x: Compromisso) => <li key={chaveDe(x)}><LinhaAula x={x} nome={nomeDe(x.alunoId)} agora={relogio} proxima={x === proxima} extra={extraAula(x)} onAbrir={() => abrir(x)} /></li>
  const abrir = (x: Compromisso) => { setErro(''); setMsg(''); setEscolhido(null); setSalvando(false); setPasso({ id: 'acoes' }); setAberta(chaveDe(x)) }
  const fechar = () => { setAberta(null); setPasso({ id: 'acoes' }) }

  // `ignorarId` = a marcação antiga que a nova substitui.
  // Estender o pacote com uma "Desmarcou" (repoe) de `origemEm` cria uma aula no fim: devolve o conflito dela com avaliação ou reposição, se houver.
  const conflitoDePacote = (alunoId: string, origemEm: number, ignorarId?: string, novaReposicaoEm?: number) => {
    const perfilA = ativos.find((p) => p.id === alunoId)
    const planoA = planos.find((p) => p.id === perfilA?.planoId)
    const baseA = perfilA ? lerPacote(perfilA) : undefined
    const fx = fixos.dados.get(alunoId) ?? []
    const rm = remarcacoes.dados.filter((r) => r.alunoId === alunoId)
    // `novaReposicaoEm`: a reposição que será criada junto (não pode cair na aula que o pacote ganha no fim).
    const rp = [...repos.dados.filter((r) => r.alunoId === alunoId), ...(novaReposicaoEm === undefined ? [] : [{ id: 'nova', alunoId, em: novaReposicaoEm }])]
    const todos = desm.dados.filter((x) => x.alunoId === alunoId)
    const sim = (d: Desmarcacao[]) => aulasDoAluno(planoA ?? null, fx, rm, baseA, agora, SEMANAS_SIMULACAO, d, rp).fixas
    const nova: Desmarcacao = { id: 'simulada', alunoId, em: origemEm, tipo: 'repoe' }
    return conflitosDaMudanca(sim(todos), sim([...todos.filter((x) => x.id !== ignorarId), nova]), rp, avaliacoes.dados.filter((v) => v.alunoId === alunoId), agora, duracaoAula)[0]
  }

  const abrirConciliar = (alunoId: string, em: number, id?: string) => { setCConfirma(null); setCErro(''); setCEnviando(false); setConciliar({ alunoId, em, id }) }

  const noServidor = (p: Promise<unknown>) => {
    setGravando(true)
    p.catch((e) => { falha(e); setErro(NAO_CONFIRMADO) }).finally(() => setGravando(false))
  }

  // Marcar (Desmarcou/Cancelada/Faltou) a aula `a`. Desfazer não passa por aqui: vai pela conciliação (só com o servidor).
  // `antiga` e `reposDela`: a marca e a reposição como a tela as mostrava ao tocar (ou ao abrir a confirmação).
  const marcar = (a: Compromisso, tipo: TipoDesmarcacao, reposDela: Reposicao | undefined, antiga = a.desm) => {
    setErro('')
    fechar()
    const origem = a.remarcada && a.deEm !== undefined ? a.deEm : a.inicio // a marca é da aula fixa de origem
    const todos = desm.dados.filter((x) => x.alunoId === a.alunoId)
    // Recolocar a aula na lista (Mudar para Faltou vindo de repoe/cancelada) não pode cair em cima de reposição, avaliação ou outra aula do aluno.
    if (antiga && antiga.tipo !== 'falta' && tipo === 'falta') {
      const aulasAluno = [
        ...lista.filter((l) => l.tipo === 'aula' && l.alunoId === a.alunoId && !l.riscada).map((l) => ({ inicio: l.inicio, remarcada: false, reposicao: l.reposicao })),
        ...repos.dados.filter((r) => r.alunoId === a.alunoId && r.id !== antiga.id).map((r) => ({ inicio: r.em, remarcada: false, reposicao: true })),
      ]
      const cf = conflitoNoHorario(a.inicio, { aulas: aulasAluno, ags: avaliacoes.dados.filter((v) => v.alunoId === a.alunoId) }, duracaoAula)
      if (cf) return setErro(textoConflito(cf))
    }
    if (tipo === 'repoe' && antiga?.tipo !== 'repoe') {
      // "Desmarcou" estende o pacote em uma aula no fim: não pode cair em avaliação ou reposição existente.
      const cf = conflitoDePacote(a.alunoId, origem, antiga?.id)
      if (cf) return setErro(textoPacoteEstendido(cf, 'coach'))
    }
    if (tipo === antiga?.tipo) return
    const n = nDoCoach(todos.filter((x) => x.id !== antiga?.id), a.alunoId, mesDe(origem), tipo)
    if (n === null) return setErro('Não há mais número livre para marcar nesta aula este mês.')
    if (antiga) noServidor(trocarTipoDesmarcacao(antiga, tipo, n, reposDela ?? null))
    else criarDesmarcacao(a.alunoId, n, origem, tipo, true).catch(falha)
  }

  // "+ Incluir aula" e "Repor aula": uma reposição de qualquer dia e hora (não só horários livres) para uma aula perdida ou um crédito.
  const abrirRepor = (r: Repor) => {
    setRepor(r); setRAluno(r.alunoId); setROrigem(r.origem ? String(r.origem) : ''); setRData(''); setRHora(''); setRErro(''); setRSalvando(false)
  }
  const fecharRepor = () => setRepor(null)

  return (
    <Pagina titulo="Agenda" voltar={<BotaoVoltar para="/alunos" />} acoes={<Botao tipo="primario" className="min-h-11" disabled={!pronto} onClick={() => abrirRepor({ alunoId: '' })}>+ Incluir aula</Botao>}>
      {erro && !c && <div className="mb-4"><Aviso>{erro}</Aviso></div>}
      {erroLeitura && <div className="mb-4"><Aviso>{semInternet ? TEXTO_SEM_INTERNET : 'Não deu para carregar tudo. Tente de novo.'}</Aviso></div>}
      {saldos.length > 0 && (
        <Cartao className="mb-4 space-y-1 !p-3">
          <h2 className="text-base font-bold">Reposições a marcar <span className="ml-1 rounded-lg bg-marca-500/20 px-2 py-0.5 text-sm text-marca-300">{saldos.length}</span></h2>
          {saldos.map((x) => (
            <div key={x.id} className="flex min-h-11 items-center justify-between gap-2">
              <p className="min-w-0 text-sm text-slate-300">{primeiro(x.nome)}: {x.n} {x.n === 1 ? 'reposição' : 'reposições'} para marcar{x.usadas}</p>
              <Botao className="min-h-11 shrink-0" disabled={!pronto} onClick={() => abrirRepor({ alunoId: x.id })}>Marcar</Botao>
            </div>
          ))}
        </Cartao>
      )}
      {repetidas.map((x) => (
        <Cartao key={x.chave} className="mb-2 space-y-2 !p-3 text-sm text-amber-300">
          <p>{x.nome}: {textoCreditoRepetido(diaHora(x.em), true)}</p>
          <Botao className="min-h-11" disabled={!pronto} onClick={() => abrirConciliar(x.alunoId, x.em)}>Conciliar</Botao>
        </Cartao>
      ))}
      {avisos.map((a) => (
        <Cartao key={a.alunoId} className="mb-2 !p-3 text-sm text-amber-300">
          {nomeDe(a.alunoId)} tem horários salvos, mas {a.motivo === 'semAulas' ? 'o plano dele não tem aulas presenciais' : 'o pacote dele fechou'}. Por isso não aparece aqui.
        </Cartao>
      ))}
      {carregando ? (
        <p className="mb-4 text-slate-400">Carregando…</p>
      ) : (
        <>
          <Cartao className="mb-4 space-y-3 !px-2 !py-3">
            <div className="flex items-center gap-2 px-1">
              <button type="button" aria-label="Semana anterior" onClick={() => irSemana(-1)} className="grid size-11 place-items-center rounded-full bg-white/5"><IcChevron className="size-5 rotate-180" /></button>
              <h2 className="flex-1 text-center text-base font-bold">{nomeMes(anoMesSP(diaSel).mes)} {anoMesSP(diaSel).ano}</h2>
              <button type="button" aria-label="Próxima semana" onClick={() => irSemana(1)} className="grid size-11 place-items-center rounded-full bg-white/5"><IcChevron className="size-5" /></button>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {diasSemana.map((inicio) => {
                const n = dias.get(inicio)?.length ?? 0
                const hoje = inicio === hojeIni
                const dia = horarioDe(inicio).dia // 0 = domingo
                return (
                  <button
                    key={inicio}
                    type="button"
                    aria-pressed={inicio === diaSel}
                    aria-label={`${diaRotulo(inicio)}${hoje ? ', hoje' : ''}${n ? `, ${n} ${n === 1 ? 'compromisso' : 'compromissos'}` : ''}`}
                    onClick={() => escolherDia({ inicio, doMes: false })}
                    className={classesOpcao(inicio === diaSel, `flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-xl tabular-nums ${hoje && inicio !== diaSel ? 'border-marca-300' : ''}`)}
                  >
                    <span className="text-xs font-normal">{['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][dia]}</span>
                    <span className={`text-base font-bold ${hoje ? 'underline underline-offset-4' : ''}`}>{new Date(inicio + 12 * 3600_000).toLocaleDateString('pt-BR', { day: 'numeric', timeZone: 'America/Sao_Paulo' })}</span>
                    <span aria-hidden className={`size-1.5 rounded-full ${n > 0 ? 'bg-current' : ''}`} />
                  </button>
                )
              })}
            </div>
            {!ehHoje && <button type="button" onClick={() => escolherDia({ inicio: hojeIni, doMes: false })} className="mx-auto flex min-h-11 items-center px-3 text-sm font-semibold text-marca-300">Voltar para hoje</button>}
          </Cartao>
          <section className="mb-5 space-y-2">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              {ehHoje ? 'Hoje' : diaRotulo(diaSel)}
              {doDia.length > 0 && <span className="rounded-lg bg-marca-500/20 px-2 py-0.5 text-sm font-semibold text-marca-300">{doDia.length} {doDia.length === 1 ? 'aula' : 'aulas'}</span>}
            </h2>
            {doDia.length === 0 ? (
              <p className="text-sm text-slate-400">{fixos.dados.size === 0 && avaliacoes.dados.length === 0 ? (semInternet ? TEXTO_SEM_INTERNET : 'Nenhum aluno com horário fixo ainda. Em Alunos, abra a engrenagem de um aluno com plano e toque em Horários das aulas.') : 'Sem aulas neste dia'}</p>
            ) : (
              <Cartao className="!px-4 !py-1">
                {/* Hoje: o que ainda vem primeiro; o que já passou fica em "Horários anteriores", sem competir com a próxima aula. */}
                <ul className="divide-y divide-white/5">{(ehHoje ? doDia.filter((x) => x.inicio >= relogio || x.riscada) : doDia).map(linhaDe)}</ul>
                {ehHoje && doDia.some((x) => x.inicio < relogio && !x.riscada) && (
                  <>
                    <h3 className="border-t border-white/10 pb-1 pt-4 text-xs font-bold uppercase tracking-widest text-slate-400">Horários anteriores</h3>
                    <ul className="divide-y divide-white/5">{doDia.filter((x) => x.inicio < relogio && !x.riscada).map(linhaDe)}</ul>
                  </>
                )}
              </Cartao>
            )}
          </section>
        </>
      )}
      {c && folhaDoCompromisso()}
      {repor && folhaRepor()}
      {conciliar && folhaConciliar(conciliar)}
      <Livres livres={horarios.dados?.livres ?? []} duracaoMin={horarios.dados?.duracaoMin ?? DURACAO_PADRAO} onErro={falha} />
    </Pagina>
  )

  // Folha de ações do compromisso aberto (`c`): B1 (aula), B2 (remarcar), B3 (apagar avaliação/reposição).
  function folhaDoCompromisso() {
    const x = c!
    const nome = nomeDe(x.alunoId)
    const titulo = `${nome} · ${diaHora(x.inicio)}`
    const ehAula = x.tipo === 'aula' && !x.reposicao
    const reposDela = x.desm ? repos.dados.find((r) => r.id === x.desm!.id) : undefined
    const feita = x.desm !== undefined
    const apagar = (texto: string, fazer: () => Promise<unknown>, online?: boolean) => setPasso({ id: 'apagar', texto, fazer, online })
    const aviso = erro && <Aviso>{erro}</Aviso>

    if (passo.id === 'apagar') {
      return (
        <Folha titulo={titulo} onFechar={fechar}>
          {aviso}
          <p className="text-sm">{passo.texto}</p>
          {passo.online && semInternet && <Aviso>Sem internet. Só dá para fazer isso com conexão.</Aviso>}
          <div className="flex gap-2">
            <Botao tipo="alerta" className="min-h-11 flex-1" disabled={passo.online && semInternet} onClick={() => { setErro(''); if (passo.online) noServidor(passo.fazer()); else passo.fazer().catch(falha); fechar() }}>Apagar</Botao>
            <Botao className="min-h-11 flex-1" onClick={() => setPasso({ id: 'acoes' })}>Voltar</Botao>
          </div>
        </Folha>
      )
    }
    if (passo.id === 'troca') {
      return (
        <Folha titulo={titulo} onFechar={fechar}>
          <p className="text-sm text-amber-300">Esta aula já tem reposição marcada{` (${rotuloAula(passo.repo.em)})`}. Ela será apagada junto. Continuar?</p>
          <div className="flex gap-2">
            <Botao tipo="alerta" className="min-h-11 flex-1" disabled={semInternet} onClick={() => marcar(x, passo.tipo, passo.repo, passo.marca)}>Continuar</Botao>
            <Botao className="min-h-11 flex-1" onClick={() => setPasso({ id: 'acoes' })}>Voltar</Botao>
          </div>
        </Folha>
      )
    }
    if (passo.id === 'remarcar' && ehAula) return folhaRemarcar(x, titulo)
    // B3: avaliação ou reposição.
    if (!ehAula) {
      const quem = x.tipo === 'avaliacao' ? 'avaliação' : 'reposição'
      const vinculada = desm.dados.find((d) => d.id === x.reposicaoId && d.alunoId === x.alunoId)
      const marcaDela = vinculada?.tipo === 'repoe' ? vinculada : undefined
      const mostrada = repos.dados.find((r) => r.id === x.reposicaoId) // capturada ao tocar em Apagar, antes de confirmar
      return (
        <Folha titulo={titulo} onFechar={fechar}>
          {aviso}
          {marcaDela && (
            <>
              <p className="text-sm text-slate-300">Reposição da aula de {diaHora(marcaDela.em)}.</p>
              <Botao className="min-h-11 w-full" disabled={!pronto} onClick={() => { fechar(); abrirConciliar(x.alunoId, marcaDela.em, marcaDela.id) }}>Desfazer desmarcação e reposição</Botao>
            </>
          )}
          <Botao tipo="alerta" className="min-h-11 w-full" disabled={x.tipo !== 'avaliacao' && gravando} onClick={() => apagar(`Apagar ${quem} de ${nome}, ${diaHora(x.inicio)}?`, () => (x.tipo === 'avaliacao' ? apagarAgendamentoAvaliacao(x.avaliacaoId!) : cancelarReposicao({ id: x.reposicaoId!, alunoId: x.alunoId, em: x.inicio, rev: mostrada?.rev, marcaRev: vinculada?.rev, origemEm: vinculada?.em, tipo: vinculada?.tipo })), x.tipo !== 'avaliacao')}>Apagar {quem}</Botao>
          <Botao className="min-h-11 w-full" onClick={fechar}>Fechar</Botao>
        </Folha>
      )
    }
    // B1: aula.
    const apagarRem = x.remarcacaoId && !feita ? (
      x.bloqueadaPor === undefined && x.deEm !== undefined && conflitoNoHorario(x.deEm, { aulas: [], ags: avaliacoes.dados.filter((v) => v.alunoId === x.alunoId) }, duracaoAula) ? (
        <p className="text-xs text-slate-400">Para apagar a remarcação, apague antes a avaliação marcada no horário original ({rotuloAula(x.deEm)}).</p>
      ) : x.bloqueadaPor !== undefined ? (
        <p className="text-xs text-slate-400">Para apagar a remarcação, apague antes a remarcação que está em {rotuloAula(x.bloqueadaPor)}.</p>
      ) : (
        <Botao className="min-h-11 w-full" onClick={() => apagar(`Apagar a remarcação de ${nome}? A aula volta para ${rotuloAula(x.deEm!)}.`, () => cancelarRemarcacao(x.remarcacaoId!))}>Apagar remarcação</Botao>
      )
    ) : null
    return (
      <Folha titulo={titulo} onFechar={fechar}>
        {aviso}
        <div className="space-y-2">
          {!feita && <Botao tipo={x.inicio < agora ? undefined : 'primario'} className="min-h-11 w-full" disabled={!pronto} onClick={() => { setErro(''); setPasso({ id: 'remarcar' }) }}>Remarcar</Botao>}
          {!feita && x.inicio < agora && <Botao tipo="primario" className="min-h-11 w-full" disabled={!pronto} onClick={() => { fechar(); abrirRepor({ alunoId: x.alunoId, origem: origemDaAula(x) }) }}>Repor aula · só desta vez</Botao>}
          {TIPOS_DESMARCACAO.map((t) => (
            <Botao key={t.id} className="min-h-11 w-full" disabled={!pronto || x.desm?.tipo === t.id || (feita && semInternet)} onClick={() => (reposDela && t.id !== 'repoe' ? setPasso({ id: 'troca', tipo: t.id, repo: reposDela, marca: x.desm! }) : marcar(x, t.id, reposDela))}>{t.rotulo}</Botao>
          ))}
          {feita && <Botao tipo="alerta" className="min-h-11 w-full" disabled={!pronto} onClick={() => { fechar(); abrirConciliar(x.alunoId, x.desm!.em, x.desm!.id) }}>Desfazer</Botao>}
          {feita && semInternet && <p className="text-xs text-slate-400">Sem internet: mudar ou desfazer a marcação precisa de conexão.</p>}
          {apagarRem}
          <Botao tipo="fantasma" className="min-h-11 w-full" onClick={fechar}>Fechar</Botao>
        </div>
      </Folha>
    )
  }

  // Lista as marcações gravadas da aula (não depende do horário fixo de hoje) e desfaz uma por vez, com confirmação.
  function folhaConciliar({ alunoId, em, id: daReposicao }: { alunoId: string; em: number; id?: string }) {
    const marcas = desm.dados.filter((d) => d.alunoId === alunoId && d.em === em && (d.tipo === 'repoe' || d.id === daReposicao)).sort((a, b) => a.id.localeCompare(b.id))
    const fechar = () => setConciliar(null)
    const desfazer = ({ id, tipo, rev }: Desmarcacao, repo: Reposicao | undefined) => {
      setCErro('')
      setCEnviando(true)
      desfazerMarcacaoRepetida({ id, tipo, alunoId, origemEm: em, outros: marcas.map((m) => m.id), repoEm: repo?.em ?? null, repoRev: repo?.rev, marcaRev: rev })
        .then(() => setCConfirma(null))
        .catch((e) => {
          registrarErro('gravacao', `conciliar: ${(e as { code?: string })?.code ?? e}`, e)
          setCErro(NAO_CONFIRMADO)
          setCConfirma(null) // a próxima confirmação captura o estado atual
        })
        .finally(() => setCEnviando(false))
    }
    return (
      <Folha titulo={`${primeiro(nomeDe(alunoId))}: aula de ${diaHora(em)}`} onFechar={fechar}>
        {cErro && <Aviso>{cErro}</Aviso>}
        {semInternet && <Aviso>Sem internet. Conciliar precisa de conexão.</Aviso>}
        {erroLeitura && <Aviso>Não deu para ler a agenda toda. Recarregue antes de desfazer.</Aviso>}
        <p className="text-sm text-slate-300">{marcas.length > 1 ? 'Esta aula tem mais de uma marcação. Desfaça a que não vale.' : marcas.length === 0 ? (desm.dados.some((d) => d.alunoId === alunoId && d.em === em) ? 'A marcação mudou. Feche e confira.' : 'Desfeito: esta aula não tem mais marcação.') : marcas[0].id === daReposicao ? (repos.dados.some((r) => r.id === daReposicao) ? 'Desfazer apaga a desmarcação e a reposição desta aula.' : 'Desfazer apaga a marcação desta aula.') : 'Conciliado: sobrou uma marcação.'}</p>
        {(ativos.find((p) => p.id === alunoId)?.pacoteDesde?.toMillis() ?? 0) > em && (
          <Aviso>O pacote recomeçou depois desta aula. A contagem de aulas feitas não é recalculada: confira o pacote deste aluno.</Aviso>
        )}
        {marcas.map((m, i) => {
          const r = repos.dados.find((x) => x.id === m.id)
          // Marcação única só tem ação quando foi a escolhida na agenda.
          const podeDesfazer = marcas.length > 1 || m.id === daReposicao
          const cf = podeDesfazer ? conflitoAoDesfazer(dados, m) : null
          return (
            <div key={m.id} className="space-y-2 rounded-xl bg-white/5 p-3 text-sm">
              <p>Marcação {i + 1} ({rotuloSelo(m.tipo)}){m.criadaEm ? `, feita em ${diaHora(m.criadaEm)}` : ''}: {r ? `reposição em ${diaHora(r.em)}` : 'sem reposição'}</p>
              {cf && <Aviso>A aula de origem voltaria para um horário ocupado. {textoConflito(cf)}</Aviso>}
              {podeDesfazer && (cConfirma?.marca.id === m.id ? (
                <Botao tipo="alerta" className="min-h-11 w-full" disabled={semInternet || !pronto || !!erroLeitura || !!cf} carregando={cEnviando} onClick={() => desfazer(cConfirma.marca, cConfirma.repo)}>{cConfirma.repo ? 'Confirmar: apaga a marcação e a reposição' : 'Confirmar: apaga a marcação'}</Botao>
              ) : (
                <Botao className="min-h-11 w-full" disabled={semInternet || cEnviando || !pronto || !!erroLeitura || !!cf} onClick={() => setCConfirma({ marca: m, repo: r })}>Desfazer esta</Botao>
              ))}
            </div>
          )
        })}
        <Botao tipo="fantasma" className="min-h-11 w-full" onClick={fechar}>Fechar</Botao>
      </Folha>
    )
  }

  // Reposição pelo coach. Origem: um crédito já existente (desmarcada sem reposição) ou uma aula passada sem marca (vira desmarcação `repoe` + reposição).
  function folhaRepor() {
    const doAluno = desm.dados.filter((x) => x.alunoId === rAluno)
    const conflito = origensEmConflito(doAluno)
    // Uma opção por aula: créditos repetidos aparecem juntos e não podem ser salvos.
    const creditos = semReposicao(doAluno, repos.dados).filter((c, i, l) => l.findIndex((x) => x.em === c.em) === i)
    const aulasPassadas = rAluno ? aulasParaRepor(dados, rAluno, agora).filter((a) => !creditos.some((cr) => cr.em === origemDaAula(a))) : []
    const opcoesOrigem = [
      ...creditos.map((cr) => ({ chave: String(cr.em), texto: `Desmarcada ${diaHora(cr.em)} (${conflito.has(origemDoCredito(cr)) ? 'repetida' : 'crédito'})`, credito: cr })),
      ...aulasPassadas.map((a) => ({ chave: String(origemDaAula(a)), texto: `Aula de ${diaHora(origemDaAula(a))}`, credito: undefined })),
    ]
    const escolha = opcoesOrigem.find((o) => o.chave === rOrigem)
    const em = rData && rHora ? Date.parse(`${rData}T${rHora}:00-03:00`) : NaN
    const passou = !Number.isNaN(em) && em <= agora
    // Conflitos: o próprio aluno bloqueia; outro aluno só avisa.
    const volta = Number.isNaN(em) ? [] : compromissosNoPeriodo(dados, em - DIA, em + DIA).filter((o) => !o.riscada)
    const proprias = volta.filter((o) => o.tipo === 'aula' && o.alunoId === rAluno).map((o) => ({ inicio: o.inicio, remarcada: false, reposicao: o.reposicao }))
    const cf = Number.isNaN(em) || !rAluno ? null : conflitoNoHorario(em, { aulas: proprias, ags: avaliacoes.dados.filter((v) => v.alunoId === rAluno) }, duracaoAula)
    const outros = [...new Set(volta.filter((o) => o.alunoId !== rAluno && sobrepoe(em, o.inicio, duracaoAula)).map((o) => nomeDe(o.alunoId)))]
    const repetida = !!escolha?.credito && conflito.has(origemDoCredito(escolha.credito))
    const pronta = !!rAluno && !!escolha && !repetida && !Number.isNaN(em) && !cf && !rSalvando && !semInternet && pronto

    const salvar = () => {
      if (!escolha || !pronta) return
      const p = async () => {
        if (await haVersaoNova()) return true
        if (escolha.credito) await reporAula(rAluno, 1, escolha.credito.em, em, escolha.credito.id)
        else {
          const origemEm = Number(escolha.chave)
          const todos = desm.dados.filter((x) => x.alunoId === rAluno)
          const n = nDoCoach(todos, rAluno, mesDe(origemEm), 'repoe')
          if (n === null) return Promise.reject(new Error('sem-n'))
          const pacote = conflitoDePacote(rAluno, origemEm, undefined, em)
          if (pacote) return Promise.reject(Object.assign(new Error('pacote'), { texto: pacote.em === em ? `Neste horário cairia a aula que o pacote ganha no fim (${rotuloAula(pacote.aula)}). Escolha outro horário.` : textoPacoteEstendido(pacote, 'coach') }))
          await reporAula(rAluno, n, origemEm, em)
        }
        return false
      }
      const erro = (e: unknown) => {
        registrarErro('gravacao', `agenda: ${(e as { code?: string })?.code ?? e}`, e)
        setRSalvando(false)
        const x = e as { message?: string; texto?: string }
        setRErro(e instanceof OrigemReposta ? `Essa aula já tem reposição em ${diaHora(e.em)}. Apague essa reposição antes de marcar outra.` : x.message === 'sem-n' ? 'Não há mais número livre para marcar esta aula este mês.' : x.message === 'pacote' && x.texto ? x.texto : NAO_CONFIRMADO)
      }
      setRErro('')
      setRSalvando(true)
      p().then((nova) => (nova ? (setRSalvando(false), setRErro(TEXTO_RECARREGAR)) : fecharRepor())).catch(erro)
    }
    const titulo = rAluno ? `Repor aula · ${nomeDe(rAluno)}` : 'Incluir aula'
    return (
      <Folha titulo={titulo} onFechar={fecharRepor}>
        {rErro && <Aviso>{rErro}</Aviso>}
        <p className="text-xs text-slate-400">Só neste dia: não muda os horários fixos do aluno.</p>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-slate-400">Aluno</span>
          <select className={`${campoBase} min-h-11 px-2`} value={rAluno} onChange={(e) => { setRAluno(e.target.value); setROrigem('') }}>
            <option value="">Escolha o aluno</option>
            {ativos.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </select>
        </label>
        {rAluno && opcoesOrigem.length === 0 && <p className="text-sm text-slate-300">{nomeDe(rAluno)} não tem aula passada nem reposição pendente nas últimas {SEMANAS_PARA_REPOR} semanas.</p>}
        {opcoesOrigem.length > 0 && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-slate-400">Qual aula está sendo reposta?</span>
            <select className={`${campoBase} min-h-11 px-2`} value={rOrigem} onChange={(e) => setROrigem(e.target.value)}>
              <option value="">Escolha a aula</option>
              {opcoesOrigem.map((o) => <option key={o.chave} value={o.chave}>{o.texto}</option>)}
            </select>
          </label>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-slate-400">Dia</span>
            <input type="date" className={`${campoBase} min-h-11 px-2`} value={rData} onChange={(e) => setRData(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-slate-400">Hora</span>
            <input type="time" step={900} className={`${campoBase} min-h-11 px-2`} value={rHora} onChange={(e) => setRHora(e.target.value)} />
          </label>
        </div>
        {repetida && <Aviso>{textoCreditoRepetido(diaHora(escolha!.credito!.em), true)}</Aviso>}
        {passou && <p className="text-sm text-slate-300">Dia que já passou: fica registrada como reposição feita.</p>}
        {semInternet && <Aviso>Sem internet. A reposição só é salva com conexão.</Aviso>}
        {cf && <Aviso>{textoConflito(cf)}</Aviso>}
        {!cf && outros.length > 0 && <p className="text-sm text-amber-300">Neste horário já tem {outros.join(', ')}.</p>}
        <Botao tipo="primario" className="min-h-11 w-full" disabled={!pronta} carregando={rSalvando} onClick={salvar}>{Number.isNaN(em) ? 'Salvar reposição' : `Salvar ${diaHora(em)}`}</Botao>
        <Botao tipo="fantasma" className="min-h-11 w-full" onClick={fecharRepor}>Fechar</Botao>
      </Folha>
    )
  }

  // B2: coach remarca a aula do aluno (não conta nas remarcações dele; sem regra de 24 h).
  function folhaRemarcar(x: Compromisso, titulo: string) {
    const deEm = x.remarcada && x.deEm !== undefined ? x.deEm : x.inicio // horário fixo original
    const seg = segundaSP(deEm)
    const semana = semanaDe(deEm)
    const doAluno = remarcacoes.dados.filter((r) => r.alunoId === x.alunoId)
    const n = nLivreCoach(doAluno, x.alunoId, semana)
    const daSemana = compromissosNoPeriodo(dados, seg, seg + 7 * DIA).filter((o) => !o.riscada)
    const opcoes = (horarios.dados?.livres ?? [])
      .map((h) => instanteNaSemana(seg, h))
      .filter((t) => t > agora && t !== x.inicio && t !== deEm && !daSemana.some((o) => o.alunoId === x.alunoId && chaveDe(o) !== chaveDe(x) && sobrepoe(t, o.inicio, duracaoAula)))
      .sort((a, b) => a - b)
    const rotuloExtra = (t: number) => {
      const outros = [...new Set(daSemana.filter((o) => o.alunoId !== x.alunoId && sobrepoe(t, o.inicio, duracaoAula)).map((o) => nomeDe(o.alunoId)))]
      return outros.length ? `com ${outros.join(', ')}` : null
    }
    const salvar = () => {
      if (escolhido === null || n === null) return
      setMsg('')
      const p = criarRemarcacaoCoach(x.alunoId, n, deEm, escolhido, x.remarcada ? x.remarcacaoId : undefined)
      if (semInternet) { p.catch(falha); return fechar() } // sem internet a gravação só termina ao voltar: a tela já mostra o valor
      setSalvando(true)
      p.then(fechar).catch((e) => { registrarErro('gravacao', `agenda: ${(e as { code?: string })?.code ?? e}`, e); setSalvando(false); setMsg(GRAVAR) })
    }
    return (
      <Folha titulo={titulo} onFechar={fechar}>
        {msg && <Aviso>{msg}</Aviso>}
        {n === null && <Aviso>Já há 5 remarcações do coach nesta semana. Apague uma antes.</Aviso>}
        <SeletorDiaHora opcoes={opcoes} rotuloExtra={rotuloExtra} escolhido={escolhido} onEscolher={setEscolhido} />
        <Botao tipo="primario" className="min-h-11 w-full" disabled={escolhido === null || n === null} carregando={salvando} onClick={salvar}>{escolhido === null ? 'Salvar' : `Salvar ${diaHora(escolhido)}`}</Botao>
        <p className="text-xs text-slate-400">Não conta nas remarcações do aluno.</p>
        <Botao tipo="fantasma" className="min-h-11 w-full" onClick={() => setPasso({ id: 'acoes' })}>Voltar</Botao>
      </Folha>
    )
  }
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
