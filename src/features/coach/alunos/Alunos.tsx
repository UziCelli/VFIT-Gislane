import { AnimatePresence, m } from 'motion/react'
import { agil, saida, suave } from '../../../movimento'
import { useEffect, useMemo, useState } from 'react'
import { collection, doc, getDocFromServer, query, where } from 'firebase/firestore'
import { coroaAtiva, diasParaVencer, hojeMaisDias, type Usuario } from '../../../lib/acesso'
import { apagarAluno, atribuirPlano, concluirAjustePrioritario, confirmarPagamento, definirAcesso, renovarPacote, salvarMensalidade, tirarPlano } from '../../../lib/acoes'
import { registrarErro } from '../../../lib/log'
import { docParaMesoSeguro, type MesoSalvo } from '../../../lib/conversores'
import { filtrosMeso, fimDoMeso, textoFimMeso, type FimMeso, type FiltroMeso } from '../../../lib/fimMeso'
import { db } from '../../../lib/firebase'
import { TEXTO_SEM_INTERNET, useHoje, useLista, useSemInternet, useValorAtrasado } from '../../../lib/hooks'
import { ir, trocarRota, useConsulta } from '../../../rota'
import { usePlanos } from '../../../lib/usePlanos'
import { MODALIDADES, modalidadeAluno, type ModalidadeAluno } from '../../../lib/modalidade'
import { aulasDoAluno, temAulas, textoPacoteCoach, tipoDoPlano, type PlanoComId } from '../../../lib/planos'
import { DURACAO_PADRAO, anoMesSP, aulasDoPacote, lerPacote, aulasNoMes, nomeMes, rotuloDia, situacaoPacote } from '../../../lib/aulas'
import { useDesmarcacoes, useHorariosCoach, useReposicoes, useSincronizarOcupacao, useTodasRemarcacoes, useTodosAgendamentos, useTodosFixos } from '../../../lib/useAgenda'
import { conflitosDaMudanca, instantesQueNaoContam, reposicoesQueSubstituem, saldoReposicao, SEMANAS_SIMULACAO, textoConflitoRenovacao } from '../../../lib/reposicoes'
import MarcarReposicao from '../../agenda/MarcarReposicao'
import { Avatar } from '../../../avatar'
import type { Foto } from '../../../lib/acesso'
import { contaDoDia, PIX, reais } from '../../aluno/PagarPix'
import EnviarAviso from './EnviarAviso'
import AcademiasDoAluno from './AcademiaAluno'
import ListaAcademias from './ListaAcademias'
import { rotuloAcademia, vinculosAluno } from '../../../lib/academias'
import { useAcademias } from '../../catalogo/useAcademias'
import EditorFixos from '../agenda/EditorFixos'
import AgendarAvaliacao from '../../agenda/AgendarAvaliacao'
import { IcEngrenagem, IcFiltros, IcPlay } from '../../../icones'
import { Aviso, Botao, Campo, campoBase, Cartao, classesOpcao, Folha, Msg, Pagina, sobe, mexe } from '../../../ui'

type Aluno = Usuario & { id: string }

const dataPadrao = (a: Aluno) => {
  const dias = a.pagoAte ? diasParaVencer(a.pagoAte, new Date()) : -1
  if (a.status === 'ativo' && dias >= 0) return hojeMaisDias(dias + 30)
  return hojeMaisDias(30)
}

const formatarData = (v: string) => {
  const [ano, mes, dia] = v.split('-')
  return `${dia}/${mes}/${ano}`
}

function statusAluno(a: Aluno): { texto: string; cor: string } {
  if (a.status === 'aguardando') return { texto: 'Aguardando', cor: 'bg-amber-900/50 text-amber-300' }
  if (a.status === 'demo') return { texto: 'Demo', cor: 'bg-sky-900/50 text-sky-300' }
  if (a.status === 'arquivado') return { texto: 'Arquivado', cor: 'bg-slate-700 text-slate-300' }
  if (a.status === 'bloqueado') return { texto: 'Bloqueado', cor: 'bg-slate-700 text-slate-300' }
  const dias = a.pagoAte ? diasParaVencer(a.pagoAte, new Date()) : -1
  if (dias < 0) return { texto: 'Vencido', cor: 'bg-red-900/50 text-red-300' }
  return { texto: 'Ativo', cor: 'bg-green-900/50 text-green-300' }
}

function textoVencimento(a: Aluno) {
  if (!a.pagoAte) return '—'
  const dias = diasParaVencer(a.pagoAte, new Date())
  const data = formatarData(hojeMaisDias(dias))
  if (dias === 0) return `${data} · vence hoje`
  if (dias > 0) return `${data} · vence em ${dias} dia${dias === 1 ? '' : 's'}`
  return `${data} · vencido há ${-dias} dia${-dias === 1 ? '' : 's'}`
}

// Lista que filtra (busca, arquivar, Arquivados). Duas camadas, para o Motion levar tudo à GPU:
// - por fora (`linha`): só `layout="position"`. Quando um cartão cresce (engrenagem) ou outro sai, os de baixo
//   deslizam por transform em vez de animar altura: sem trepidar no iPhone.
// - por dentro (`conteudo`): entrada em cascata (máx. 8 passos) e saída deslizando, com `transform` em string
//   (`x`/`y` soltos rodam na linha principal e engasgavam ao digitar na busca). Separado porque o `layout` reescreve
//   o transform do próprio elemento enquanto anima.
// No celular a lista usa `popLayout`: quem sai deixa o espaço na hora e os nomes de baixo já sobem; antes eles
// esperavam a saída terminar e cada letra digitada recomeçava a fila.
const linha = { layout: 'position' as const, transition: suave }
const conteudo = (i: number) => ({
  initial: { opacity: 0, ...mexe('translateY(8px)') },
  animate: { ...sobe, transition: { ...suave, delay: Math.min(i, 8) * 0.04 } },
  exit: { opacity: 0, ...mexe('translateX(60px)'), transition: saida },
})
// Linha da tabela (computador): `tr` não sai do fluxo (sem `popLayout`) e não leva transform próprio: só opacidade.
const linhaTabela = { ...linha, initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0, transition: saida } }

// Espera entre a última letra digitada e a lista filtrar (o campo mostra a letra na hora).
const ESPERA_BUSCA_MS = 150

const ordem = { aguardando: 0, demo: 1, ativo: 1, bloqueado: 2, arquivado: 3 }

// Filtros pelo fim do mesociclo (o pagamento já aparece no chip de status).
const FILTROS: [FiltroMeso, string][] = [
  ['vencendo', 'Meso vencendo'],
  ['vencido', 'Meso vencido'],
  ['semProximo', 'Sem próximo meso'],
]

// Pendência: os filtros de mesociclo mais acesso (aguardando, bloqueado ou vencido) e Pix informado (só com Pix ligado).
type Pendencia = FiltroMeso | 'acesso' | 'pix'
const PENDENCIAS: [Pendencia, string][] = [...FILTROS, ['acesso', 'Acesso'], ...(PIX ? [['pix', 'Pix informado'] as [Pendencia, string]] : [])]
const ehMeso = (p: Pendencia): p is FiltroMeso => FILTROS.some(([f]) => f === p)

// Ordem padrão (vencimento): aguardando primeiro, depois quem vence antes; o resto por nome.
function comparar(a: Aluno, b: Aluno) {
  if (ordem[a.status] !== ordem[b.status]) return ordem[a.status] - ordem[b.status]
  if (a.status === 'ativo' && a.pagoAte && b.pagoAte) return a.pagoAte.toMillis() - b.pagoAte.toMillis()
  return a.nome.localeCompare(b.nome)
}

// Ordenar a lista (pedido do Celli na #378). Só muda a ordem: nenhum aluno some.
type Ordem = 'vencimento' | 'nome' | 'meso'
const ORDENS: [Ordem, string][] = [['vencimento', 'Vencimento'], ['nome', 'A–Z'], ['meso', 'Fim do meso']]
// Fim do meso: quem termina antes (ou já terminou) primeiro; com o próximo já montado ou sem ciclo vai para o fim.
const diasMeso = (f: FimMeso | undefined) => (!f || f.proximo || f.dias == null ? Infinity : f.dias)

export default function Alunos() {
  const { dados, carregando, erro: erroAlunos, cache: alunosDoCache } = useLista<Usuario>(query(collection(db, 'usuarios'), where('papel', '==', 'aluno')))
  // Leads da demo grátis (status 'demo') ficam na tela Leads; aqui entram quando viram aluno.
  const alunos = (dados as Aluno[]).filter((a) => a.status !== 'demo')
  const nLeads = dados.length - alunos.length
  const mesos = useLista<MesoSalvo>(useMemo(() => query(collection(db, 'mesos')), []))
  const ciclos = useMemo(() => mesos.dados.flatMap((d) => { const meso = docParaMesoSeguro(d); return meso ? [{ id: d.id, alunoId: d.alunoId, meso }] : [] }), [mesos.dados])
  const agora = useHoje()
  useSincronizarOcupacao(agora.getTime())
  const fimDe = new Map<string, FimMeso>(alunos.map((a) => [a.id, fimDoMeso(a.id, ciclos, agora)]))
  const [filtro, setFiltro] = useState<Pendencia | null>(null)
  const [modalidade, setModalidade] = useState<ModalidadeAluno | 'todos'>('todos')
  const [ordenar, setOrdenar] = useState<Ordem>('vencimento')
  const [filtrosAbertos, setFiltrosAbertos] = useState(false)
  const [gerenciar, setGerenciar] = useState(false)
  const semInternet = useSemInternet()
  const planos = usePlanos().dados
  const nomePlano = new Map(planos.map((p) => [p.id, p.nome]))
  const fixosRes = useTodosFixos()
  const fixosTodos = fixosRes.dados
  const remarcRes = useTodasRemarcacoes()
  const remarcTodas = remarcRes.dados
  const desmRes = useDesmarcacoes(null)
  const desmTodas = desmRes.dados
  const reposRes = useReposicoes(null)
  const reposTodas = reposRes.dados
  const reposTodasCarregando = reposRes.carregando
  const avsTodas = useTodosAgendamentos()
  const horariosCoach = useHorariosCoach()
  // Renovar o pacote (ou atribuir um plano de pacote) recria as aulas dos fixos: não pode cair em avaliação ou reposição futura do aluno.
  // Devolve o texto do bloqueio (ou null). Espera tudo carregar antes de deixar gravar.
  const bloqueioPlano = (a: Aluno, p: PlanoComId | null, acao: string): string | null => {
    if (p && !temAulas(p.tipo)) return null // p === null: "Sem plano" também volta a mostrar todos os fixos (sem pacoteDesde)
    if (avsTodas.carregando || fixosRes.carregando || remarcRes.carregando || desmRes.carregando || reposTodasCarregando || horariosCoach.carregando) return 'Aguarde carregar as avaliações e reposições e tente de novo.'
    const agoraMs = Date.now()
    const fixos = fixosTodos.get(a.id) ?? []
    const rem = remarcTodas.filter((r) => r.alunoId === a.id)
    const repos = reposTodas.filter((r) => r.alunoId === a.id)
    const ags = avsTodas.dados.filter((v) => v.alunoId === a.id)
    const dur = horariosCoach.dados?.duracaoMin ?? DURACAO_PADRAO
    // Regra única: simula as aulas antes (plano e pacote de hoje) e depois (plano novo; pacote recomeça agora) e confere as que entram.
    const planoHoje = planos.find((x) => x.id === a.planoId) ?? null
    const baseDepois = p && tipoDoPlano(p) === 'pacote' ? { desde: agoraMs, feitas: 0 } : undefined
    const nc = desmDe(a.id)
    const antes = aulasDoAluno(planoHoje, fixos, rem, lerPacote(a), agoraMs, SEMANAS_SIMULACAO, nc, repos).fixas
    const depois = aulasDoAluno(p, fixos, rem, baseDepois, agoraMs, SEMANAS_SIMULACAO, nc, repos).fixas
    const cs = conflitosDaMudanca(antes, depois, repos, ags, agoraMs, dur)
    return cs.length > 0 ? textoConflitoRenovacao(cs[0], cs.length - 1, acao) : null
  }
  const desmDe = (id: string) => desmTodas.filter((d) => d.alunoId === id)
  const saldoDe = (id: string) => saldoReposicao(desmDe(id), reposTodas.filter((r) => r.alunoId === id))
  // "Reposições: N para marcar" (só quando o aluno tem saldo).
  const linhaRepos = (a: Aluno) => (a.presencial || saldoDe(a.id) === 0 ? null : <p className="text-sm text-sky-300">Reposições: {saldoDe(a.id)} para marcar</p>)
  // Linha do plano: mensal "Dezembro: 9 aulas"; pacote "6 de 10 aulas · termina qua 17/12" ou "Pacote fechado" + Renovar pacote.
  const linhaPlano = (a: Aluno) => {
    const p = a.planoId ? planos.find((x) => x.id === a.planoId) : undefined
    if (!p || !temAulas(p.tipo) || a.presencial) return null
    const fixos = fixosTodos.get(a.id) ?? []
    if (tipoDoPlano(p) === 'pacote') {
      const base = lerPacote(a)
      if (!base || !p.aulasPacote) return null
      const antes = Math.min(p.aulasPacote, base.feitas)
      const sit = situacaoPacote(aulasDoPacote(fixos, remarcTodas.filter((r) => r.alunoId === a.id), base.desde, p.aulasPacote - antes, instantesQueNaoContam(desmDe(a.id)), reposicoesQueSubstituem(desmDe(a.id), reposTodas.filter((r) => r.alunoId === a.id))), p.aulasPacote, agora.getTime(), antes)
      return (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-300">{textoPacoteCoach(sit.feitas, p.aulasPacote, sit.ultima !== null ? rotuloDia(sit.ultima) : null, sit.fechado)}</span>
          {sit.fechado && <Botao onClick={() => {
            const b = bloqueioPlano(a, p, 'renovar')
            if (b) return setErro(b)
            setErro('')
            renovarPacote(a.id).catch(() => setErro('Não deu para gravar. Tente de novo.'))
          }}>Renovar pacote</Botao>}
        </div>
      )
    }
    if (fixos.length === 0) return null
    const { ano, mes } = anoMesSP(agora.getTime())
    const n = aulasNoMes(fixos, ano, mes)
    return <p className="text-sm text-slate-300">{nomeMes(mes)}: {n} {n === 1 ? 'aula' : 'aulas'}</p>
  }
  const { dados: fotos } = useLista<Foto>(collection(db, 'fotos'))
  const imgs = new Map(fotos.map((f) => [f.id, f.img]))
  const avatar = (a: Aluno) => <Avatar img={imgs.get(a.id)} nome={a.nome} selo={a.selo} coroa={coroaAtiva(a)} tamanho={36} />
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState<string | null>(null)
  const [arquivados, setArquivados] = useState(false)
  const academias = useAcademias()
  const [academia, setAcademia] = useState('') // filtro por vínculo (principal ou não)
  const [listaAcademias, setListaAcademias] = useState(false)
  const [academiasDe, setAcademiasDe] = useState<string | null>(null) // id do aluno com o painel de academias aberto
  // Toque no aviso "Já paguei" ('#/alunos?aluno=<uid>'): abre a linha do aluno, rola até ela e limpa o endereço.
  const alvo = useConsulta().get('aluno')
  const alvoAluno = alvo ? alunos.find((a) => a.id === alvo) : undefined
  const alvoExiste = !!alvoAluno
  const alvoArquivado = alvoAluno?.status === 'arquivado'
  useEffect(() => {
    if (!alvo || !alvoExiste) return
    // Busca, filtro e lista de arquivados podem esconder a linha: deixa o aluno do aviso visível.
    setBusca('')
    setFiltro(null)
    setModalidade('todos')
    setAcademia('')
    setArquivados(alvoArquivado)
    setAberto(alvo)
    trocarRota('/alunos')
    // Espera a linha abrir; há duas listas (celular e tela grande), só uma visível.
    setTimeout(() => [...document.querySelectorAll<HTMLElement>(`[data-aluno="${alvo}"]`)].find((el) => el.offsetParent)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150)
  }, [alvo, alvoExiste, alvoArquivado])
  const [editando, setEditando] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')
  const [confirmando, setConfirmando] = useState<{ id: string; tipo: TipoConfirmacao } | null>(null)
  // "Desfazer" do bloqueio: some sozinho depois de DESFAZER_MS. Desfazer devolve o status de antes (nada mais muda no bloqueio).
  // Só vale enquanto o aluno continua bloqueado: outra mudança de acesso (arquivar, liberar, outro aparelho) o invalida.
  const [desfazer, setDesfazer] = useState<{ id: string; nome: string; anterior: Usuario['status'] } | null>(null)
  const podeDesfazer = !!desfazer && alunos.find((x) => x.id === desfazer.id)?.status === 'bloqueado'
  useEffect(() => {
    if (!desfazer) return
    const id = setTimeout(() => setDesfazer(null), DESFAZER_MS)
    return () => clearTimeout(id)
  }, [desfazer])
  const [avisando, setAvisando] = useState<string | null>(null) // id do aluno, ou 'todos'
  const [avaliando, setAvaliando] = useState<string | null>(null) // id do aluno com o painel de agendar avaliação aberto
  const [repondo, setRepondo] = useState<string | null>(null) // id do aluno com o painel de marcar reposição aberto
  const [horarios, setHorarios] = useState<string | null>(null) // id do aluno com o editor de horários fixos aberto
  const nArquivados = alunos.filter((a) => a.status === 'arquivado').length
  const termo = useValorAtrasado(busca, ESPERA_BUSCA_MS).trim().toLowerCase()

  const marcas = (a: Aluno) => filtrosMeso(a, fimDe.get(a.id)!)
  const marcaPendencia = (a: Aluno, f: Pendencia) => {
    if (ehMeso(f)) return marcas(a)[f]
    if (f === 'pix') return !!a.pagamentoInformadoEm && a.status === 'ativo' && !a.presencial
    const t = statusAluno(a).texto
    return t === 'Aguardando' || t === 'Bloqueado' || (!a.presencial && t === 'Vencido')
  }
  const modalidadeDe = (a: Aluno) => modalidadeAluno(a, planos)
  const contagem = Object.fromEntries(PENDENCIAS.map(([f]) => [f, alunos.filter((a) => a.status !== 'arquivado' && marcaPendencia(a, f)).length])) as Record<Pendencia, number>
  const contagemModalidade = { todos: 0, presencial: 0, hibrida: 0, online: 0 }
  for (const a of alunos) if (a.status !== 'arquivado') { contagemModalidade.todos++; contagemModalidade[modalidadeDe(a)]++ }
  const filtroAtivo = !arquivados && !(mesos.carregando && filtro && ehMeso(filtro)) ? filtro : null
  const modalidadeAtiva = arquivados ? 'todos' : modalidade
  const academiaAtiva = !arquivados && academias.lista.some((x) => x.id === academia) ? academia : ''
  const nFiltros = (filtroAtivo ? 1 : 0) + (modalidadeAtiva !== 'todos' ? 1 : 0) + (academiaAtiva ? 1 : 0)
  const filtrados = alunos
    .filter((a) => (a.status === 'arquivado') === arquivados)
    .filter((a) => modalidadeAtiva === 'todos' || modalidadeDe(a) === modalidadeAtiva)
    .filter((a) => !filtroAtivo || marcaPendencia(a, filtroAtivo))
    .filter((a) => !academiaAtiva || vinculosAluno(a).includes(academiaAtiva))
    .filter((a) => !termo || a.nome.toLowerCase().includes(termo) || a.email.toLowerCase().includes(termo))
    .sort((a, b) => ordenar === 'nome' ? a.nome.localeCompare(b.nome, 'pt-BR')
      : ordenar === 'meso' ? diasMeso(fimDe.get(a.id)) - diasMeso(fimDe.get(b.id)) || a.nome.localeCompare(b.nome, 'pt-BR')
      : comparar(a, b))

  async function liberar(uid: string, pagoAte: string) {
    setErro('')
    const a = alunos.find((x) => x.id === uid)
    if (a?.status === 'aguardando') {
      // Aluno apagado hoje: o login só some na limpeza da madrugada; liberar agora ressuscitaria o perfil.
      // Sem conseguir conferir (offline/erro), não libera: melhor tentar de novo do que ressuscitar um aluno apagado.
      const apagado = await getDocFromServer(doc(db, 'exclusoes', uid)).then((d) => d.exists() ? 'sim' : 'nao', () => 'erro')
      if (apagado !== 'nao') {
        setEditando(null)
        setErro(apagado === 'sim'
          ? 'Este aluno foi apagado hoje. O login some na limpeza da madrugada; peça para ele criar a conta de novo amanhã.'
          : 'Sem conexão para conferir. Tente de novo.')
        return
      }
    }
    definirAcesso(uid, { status: 'ativo', pagoAte }).catch((e) => {
      registrarErro('gravacao', `definir acesso: ${e?.code ?? e}`, e)
      setErro('Não deu para gravar. Tente de novo.')
    })
    setEditando(null)
    setAberto(null)
  }

  function confirmarPix(uid: string, pagoAte: Usuario['pagoAte']) {
    setErro('')
    const { data, gravando } = confirmarPagamento(uid, pagoAte)
    setOk(`Acesso até ${data.split('-').reverse().slice(0, 2).join('/')}`)
    gravando.catch((e) => {
      setOk('')
      registrarErro('gravacao', `confirmar pagamento: ${e?.code ?? e}`, e)
      setErro('Não deu para gravar. Tente de novo.')
    })
  }

  function gravarStatus(uid: string, status: Usuario['status']) {
    definirAcesso(uid, { status }).catch((e) => {
      registrarErro('gravacao', `definir acesso: ${e?.code ?? e}`, e)
      setErro('Não deu para gravar. Tente de novo.')
    })
  }

  // Chamado pela confirmação do app (ConfirmarAluno). O status anterior volta com "Desfazer".
  function bloquear(a: Aluno) {
    setErro('')
    setOk('')
    gravarStatus(a.id, 'bloqueado')
    setDesfazer({ id: a.id, nome: a.nome, anterior: a.status })
  }

  function desfazerBloqueio() {
    if (!desfazer || !podeDesfazer) return
    setDesfazer(null)
    setErro('')
    gravarStatus(desfazer.id, desfazer.anterior)
  }

  function reativar(uid: string) {
    setErro('')
    setAberto(null)
    definirAcesso(uid, { status: 'ativo' }).catch((e) => {
      registrarErro('gravacao', `definir acesso: ${e?.code ?? e}`, e)
      setErro('Não deu para gravar. Tente de novo.')
    })
  }

  function abrir(id: string | null) {
    setAberto(id)
    setErro('') // erro antigo não aparece na folha do próximo aluno; erros que chegam depois de fechar entram depois e seguem na página
    setEditando(null)
    setConfirmando(null)
    setAvisando((v) => (v === 'todos' ? v : null))
    setHorarios(null)
    setAvaliando(null)
    setRepondo(null)
    setAcademiasDe(null)
  }

  const ativosApp = alunos.filter((a) => a.status === 'ativo' && !a.presencial).map((a) => a.id)
  const linhaAcao = 'flex h-11 w-full items-center text-left text-sm font-semibold'
  // Lista de ações do menu (folha) do aluno.
  const menuDe = (a: Aluno) => {
    const arq = a.status === 'arquivado'
    const especifica = (a.status === 'aguardando' && !a.presencial) || !!(PIX && a.pagamentoInformadoEm && a.status === 'ativo' && !a.presencial)
    const presencialPrincipal = !arq && !especifica && modalidadeDe(a) === 'presencial'
    return arq ? (
      <>
        <button className={linhaAcao} onClick={() => reativar(a.id)}>Reativar</button>
        <button className={`${linhaAcao} text-red-400`} onClick={() => setConfirmando({ id: a.id, tipo: 'apagar' })}>Apagar de vez</button>
      </>
    ) : (
      <>
        {!presencialPrincipal && <button className={linhaAcao} onClick={() => { abrir(null); ir('/aluno/' + a.id + '/presencial') }}>Treino presencial</button>}
        {!a.presencial && a.status === 'bloqueado' && <button className={linhaAcao} onClick={() => setEditando(a.id)}>Liberar</button>}
        {!a.presencial && a.status === 'ativo' && <button className={linhaAcao} onClick={() => { abrir(null); confirmarPix(a.id, a.pagoAte) }}>Renovar</button>}
        {!a.presencial && a.status === 'ativo' && <button className={linhaAcao} onClick={() => setEditando(a.id)}>Mudar data ou mensalidade</button>}
        {!a.presencial && <button className={linhaAcao} onClick={() => setAvisando(a.id)}>Enviar aviso</button>}
        {!a.presencial && a.planoId && temAulas(tipoDoPlano(planos.find((p) => p.id === a.planoId))) && <button className={linhaAcao} onClick={() => setHorarios(a.id)}>Horários das aulas</button>}
        {!a.presencial && a.status === 'ativo' && <button className={linhaAcao} onClick={() => setAvaliando(a.id)}>Agendar avaliação</button>}
        {!a.presencial && saldoDe(a.id) > 0 && <button className={linhaAcao} onClick={() => setRepondo(a.id)}>Marcar reposição</button>}
        <button className={linhaAcao} onClick={() => setAcademiasDe(a.id)}>Academias</button>
        {a.ajustePrioritario && <button className={linhaAcao} onClick={() => { abrir(null); concluirAjustePrioritario(a.id).catch((e) => registrarErro('gravacao', `ajuste: ${e?.code ?? e}`, e)) }}>Ajuste feito</button>}
        {!a.presencial && a.status !== 'bloqueado' && (
          <button className={`${linhaAcao} text-red-400`} onClick={() => setConfirmando({ id: a.id, tipo: 'bloquear' })}>Bloquear</button>
        )}
        <button className={`${linhaAcao} text-red-400`} onClick={() => setConfirmando({ id: a.id, tipo: 'arquivar' })}>Arquivar</button>
      </>
    )
  }
  const acoes = (a: Aluno) => {
    const arq = a.status === 'arquivado'
    // Uma ação principal por linha: a específica (Liberar, Confirmar pagamento) ou, na falta dela, Abrir Presencial / Abrir ficha.
    const especifica = (a.status === 'aguardando' && !a.presencial) || !!(PIX && a.pagamentoInformadoEm && a.status === 'ativo' && !a.presencial)
    const presencialPrincipal = !arq && !especifica && modalidadeDe(a) === 'presencial'
    return (
      <div className="w-full">
        <div className="flex flex-wrap items-center gap-2">
          {presencialPrincipal && (
            <Botao tipo="destaque" className="inline-flex items-center gap-1.5" onClick={() => ir('/aluno/' + a.id + '/presencial')}>
              <IcPlay className="size-4" />
              Abrir Presencial
            </Botao>
          )}
          {!arq && !especifica && !presencialPrincipal && <Botao tipo="primario" onClick={() => ir('/aluno/' + a.id)}>Abrir ficha</Botao>}
          {a.status === 'aguardando' && !a.presencial && (
            <Botao tipo="primario" onClick={() => { setAberto(a.id); setConfirmando(null); setEditando(a.id) }}>Liberar</Botao>
          )}
          {PIX && a.pagamentoInformadoEm && a.status === 'ativo' && !a.presencial && <Botao tipo="primario" onClick={() => confirmarPix(a.id, a.pagoAte)}>Confirmar pagamento</Botao>}
          <button
            aria-label={`Configurações de ${a.nome}`}
            aria-expanded={aberto === a.id}
            className="ml-auto grid size-10 place-items-center rounded-full bg-slate-800 text-slate-200"
            onClick={() => abrir(aberto === a.id ? null : a.id)}
          >
            <m.span className="grid" animate={{ rotate: aberto === a.id ? 90 : 0 }} transition={agil}>
              <IcEngrenagem className="size-5" />
            </m.span>
          </button>
        </div>
      </div>
    )
  }

  // Menu do aluno: painel separado (folha) com o nome dele. Antes abria dentro da lista e empurrava os outros alunos para baixo.
  const painel = (a: Aluno) => (
    <>
      {confirmando?.id === a.id ? (
              <ConfirmarAluno id={a.id} nome={a.nome} tipo={confirmando.tipo} onFechar={() => abrir(null)} onBloquear={() => bloquear(a)} onErro={() => setErro('Não deu para gravar. Tente de novo.')} />
            ) : avisando === a.id ? (
              <EnviarAviso ids={[a.id]} para={a.nome} onFechar={() => setAvisando(null)} />
            ) : avaliando === a.id ? (
              <div className="space-y-2 pb-2">
                <p className="text-sm font-semibold">Avaliação física de {a.nome}</p>
                <AgendarAvaliacao alunoId={a.id} plano={planos.find((p) => p.id === a.planoId)} base={lerPacote(a)} porCoach onFechar={() => setAvaliando(null)} />
              </div>
            ) : academiasDe === a.id ? (
              <AcademiasDoAluno a={a} />
            ) : repondo === a.id ? (
              <div className="space-y-2 pb-2">
                <p className="text-sm font-semibold">Reposição de {a.nome}</p>
                <MarcarReposicao alunoId={a.id} plano={planos.find((p) => p.id === a.planoId)} base={lerPacote(a)} porCoach onFechar={() => setRepondo(null)} />
              </div>
            ) : horarios === a.id ? (
              <EditorFixos alunoId={a.id} nome={a.nome} plano={planos.find((p) => p.id === a.planoId)} pacote={lerPacote(a)} onFechar={() => setHorarios(null)} onErro={setErro} />
            ) : editando === a.id ? (
              <div className="w-full space-y-3 pb-2">
                <FormularioData padrao={dataPadrao(a)} onConfirmar={(v) => liberar(a.id, v)} onCancelar={() => setEditando(null)} />
                {a.status === 'ativo' && !a.presencial && <EscolherPlano a={a} planos={planos} onErro={() => setErro('Não deu para gravar. Tente de novo.')} bloqueio={(p) => bloqueioPlano(a, p, 'trocar o plano')} onBloqueio={setErro} />}
                {PIX && <Mensalidade key={a.mensalidade ?? 'sem'} a={a} onSalvo={() => abrir(null)} onErro={() => setErro('Não deu para gravar. Tente de novo.')} />}
              </div>
            ) : (
              <div className="divide-y divide-white/5">{menuDe(a)}</div>
            )}
    </>
  )

  return (
    <Pagina titulo="Alunos" acoes={<><Botao onClick={() => ir('/agenda')}>Agenda</Botao><Botao aria-expanded={gerenciar} onClick={() => setGerenciar((v) => !v)}>Gerenciar</Botao><Botao tipo="primario" onClick={() => ir('/alunos/novo')}>Novo aluno</Botao></>}>
      {gerenciar && (
        <Cartao className="mb-4 flex flex-wrap gap-2">
          <Botao onClick={() => ir('/planos')}>Planos</Botao>
          <Botao onClick={() => { setListaAcademias(true); setGerenciar(false) }}>Academias</Botao>
          <Botao onClick={() => ir('/leads')}>{nLeads > 0 ? `Leads (${nLeads})` : 'Leads e demo grátis'}</Botao>
          {!arquivados && ativosApp.length > 0 && <Botao onClick={() => { setAvisando('todos'); setGerenciar(false) }}>Aviso para todos</Botao>}
        </Cartao>
      )}
      {/* Busca, filtros e ordem juntos, acima dos resultados. Os filtros ficam recolhidos; o número no botão mostra quantos estão ligados. */}
      <Cartao className="mb-4 space-y-3 !p-3">
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Campo rotulo="Buscar" placeholder="Nome ou e-mail" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          {!arquivados && alunos.length > 0 && (
            <Botao className="inline-flex min-h-12 shrink-0 items-center gap-2" aria-expanded={filtrosAbertos} onClick={() => setFiltrosAbertos((v) => !v)}>
              <IcFiltros className="size-5" /> Filtros{nFiltros > 0 && <span className="rounded-full bg-marca-500 px-1.5 text-xs text-white">{nFiltros}</span>}
            </Botao>
          )}
        </div>
        {!arquivados && alunos.length > 0 && filtrosAbertos && (
          <div className="space-y-3">
            <div>
              <p className="mb-1 text-xs text-slate-400">Modalidade</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por modalidade">
                {MODALIDADES.map(([k, rotulo]) => (
                  <button key={k} type="button" aria-pressed={modalidade === k} onClick={() => setModalidade(k)} className={classesOpcao(modalidade === k, 'min-h-11 rounded-full px-4 text-sm')}>
                    {rotulo} <span className="font-display">({contagemModalidade[k]})</span>
                  </button>
                ))}
              </div>
            </div>
            {academias.lista.length > 0 && (
              <label className="flex flex-col gap-1 text-xs text-slate-400">
                Academia
                <select aria-label="Filtrar por academia" value={academia} onChange={(e) => setAcademia(e.target.value)} className={`${campoBase} min-h-11 px-2 text-sm outline-none focus:border-marca-500`}>
                  <option value="">Todas</option>
                  {academias.lista.map((x) => <option key={x.id} value={x.id}>{rotuloAcademia(x)}{x.arquivada ? ' (arquivada)' : ''}</option>)}
                </select>
              </label>
            )}
            <div>
              <p className="mb-1 text-xs text-slate-400">Pendência</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por pendência">
                {PENDENCIAS.map(([f, rotulo]) => {
                  const espera = ehMeso(f) && mesos.carregando
                  return (
                    <button key={f} type="button" aria-pressed={filtro === f} disabled={espera} onClick={() => setFiltro((v) => (v === f ? null : f))} className={classesOpcao(filtro === f, 'min-h-11 rounded-full px-4 text-sm disabled:opacity-50')}>
                      {rotulo} {!espera && <span className="font-display">({contagem[f]})</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}
        {alunos.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-white/10 pt-3">
            <p className="text-lg font-bold" aria-live="polite">{filtrados.length} {filtrados.length === 1 ? 'aluno' : 'alunos'}</p>
            <label className="flex items-center gap-2 text-sm text-slate-300">
              Ordenar por
              <select value={ordenar} onChange={(e) => setOrdenar(e.target.value as Ordem)} className={`${campoBase} min-h-11 px-2 font-semibold text-marca-300`}>
                {ORDENS.map(([k, rotulo]) => <option key={k} value={k} disabled={k === 'meso' && mesos.carregando}>{rotulo}</option>)}
              </select>
            </label>
          </div>
        )}
      </Cartao>
      {(nArquivados > 0 || arquivados) && (
        <div className="mb-4">
          <Botao onClick={() => setArquivados((v) => !v)}>{arquivados ? 'Voltar aos alunos' : `Arquivados (${nArquivados})`}</Botao>
        </div>
      )}
      {!arquivados && avisando === 'todos' && ativosApp.length > 0 && (
        <Cartao className="mb-4">
          <EnviarAviso ids={ativosApp} para={`todos os alunos ativos (${ativosApp.length})`} onFechar={() => setAvisando(null)} />
        </Cartao>
      )}
      {arquivados && <p className="mb-4 text-sm text-slate-400">Apagar de vez apaga tudo do aluno, inclusive o login e as cópias de segurança (em até 24 h).</p>}
      <Msg>{ok && <p className="mb-4 text-sm text-emerald-400">{ok}</p>}</Msg>
      <Msg>
        {desfazer && podeDesfazer && (
          <div role="status" className="mb-4 flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-900 py-1 pl-3 pr-1">
            <p className="text-sm">Acesso de {desfazer.nome} bloqueado.</p>
            <Botao className="shrink-0" onClick={desfazerBloqueio}>Desfazer</Botao>
          </div>
        )}
      </Msg>
      <Msg>
        {erro && (
          <div className="mb-4">
            <Aviso>{erro}</Aviso>
          </div>
        )}
      </Msg>
      {carregando && alunos.length === 0 ? (
        <p className="text-slate-400">Carregando…</p>
      ) : alunos.length === 0 ? (
        <Cartao className="text-slate-400">
          {semInternet
            ? TEXTO_SEM_INTERNET
            : 'Nenhum aluno ainda. Use Novo aluno, ou peça para seus alunos criarem a conta no app — eles aparecem aqui para você liberar.'}
        </Cartao>
      ) : filtrados.length === 0 ? (
        <Cartao className="space-y-3 text-slate-400">
          <p>Nenhum aluno encontrado.</p>
          {(filtroAtivo || modalidadeAtiva !== 'todos' || academiaAtiva) && <Botao onClick={() => { setFiltro(null); setModalidade('todos'); setAcademia('') }}>Ver todos</Botao>}
        </Cartao>
      ) : (
        <>
        <div className="relative space-y-3 md:hidden">
          <AnimatePresence initial={false} mode="popLayout">
          {filtrados.map((a, i) => {
            const s = statusAluno(a)
            return (
              <m.div key={a.id} data-aluno={a.id} {...linha}>
              <m.div {...conteudo(i)}>
              <Cartao className="space-y-2">
                <button className="flex w-full min-w-0 items-center gap-3 text-left" onClick={() => ir('/aluno/' + a.id)}>
                  {avatar(a)}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{a.nome}</span>
                    <span className="block truncate text-xs text-slate-500">{a.email}</span>
                  </span>
                </button>
                <div className="flex flex-wrap items-center gap-2">
                  <Chip a={a} s={s} plano={a.planoId ? nomePlano.get(a.planoId) : undefined} />
                  <ChipMeso a={a} f={fimDe.get(a.id)!} />
                  {!a.presencial && <span className="text-sm text-slate-300">{textoVencimento(a)}</span>}
                </div>
                {linhaPlano(a)}
                {linhaRepos(a)}
                {acoes(a)}
              </Cartao>
              </m.div>
              </m.div>
            )
          })}
          </AnimatePresence>
        </div>
        <Cartao className="hidden overflow-x-auto p-0 md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="p-3">Nome</th>
                <th className="p-3">Status</th>
                <th className="p-3">Pago até</th>
                <th className="p-3">Ações</th>
              </tr>
            </thead>
            <tbody>
              <AnimatePresence initial={false}>
              {filtrados.map((a) => {
                const s = statusAluno(a)
                return (
                  <m.tr key={a.id} data-aluno={a.id} {...linhaTabela} className="border-b border-slate-800 last:border-0">
                    <td className="p-3">
                      <button className="flex items-center gap-3 text-left hover:underline" onClick={() => ir('/aluno/' + a.id)}>
                        {avatar(a)}
                        <span>
                          <span className="block font-medium">{a.nome}</span>
                          <span className="block text-xs text-slate-500">{a.email}</span>
                        </span>
                      </button>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Chip a={a} s={s} plano={a.planoId ? nomePlano.get(a.planoId) : undefined} />
                        <ChipMeso a={a} f={fimDe.get(a.id)!} />
                      </div>
                      {linhaPlano(a) && <div className="mt-2">{linhaPlano(a)}</div>}
                      {linhaRepos(a)}
                    </td>
                    <td className="p-3 text-slate-300">{a.presencial ? '' : textoVencimento(a)}</td>
                    <td className="p-3">
                      {acoes(a)}
                    </td>
                  </m.tr>
                )
              })}
              </AnimatePresence>
            </tbody>
          </table>
        </Cartao>
        </>
      )}
      {aberto && (() => {
        const a = alunos.find((x) => x.id === aberto)
        return a ? <Folha titulo={a.nome} onFechar={() => abrir(null)}>{erro && <Aviso>{erro}</Aviso>}{painel(a)}</Folha> : null // o erro também vale aqui: a folha cobre o aviso do topo da página
      })()}
      {listaAcademias && <ListaAcademias alunos={alunos} contagemConfirmada={!carregando && !erroAlunos && !alunosDoCache} onFechar={() => setListaAcademias(false)} />}
    </Pagina>
  )
}

type TipoConfirmacao = 'arquivar' | 'apagar' | 'bloquear'
const DESFAZER_MS = 8000

function ConfirmarAluno({ id, nome, tipo, onFechar, onBloquear, onErro }: { id: string; nome: string; tipo: TipoConfirmacao; onFechar: () => void; onBloquear: () => void; onErro: () => void }) {
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const apagar = tipo === 'apagar'

  function confirmar() {
    if (tipo === 'bloquear') {
      // Grava na hora (offline) e fecha o menu; o "Desfazer" aparece no topo da lista.
      onBloquear()
      onFechar()
      return
    }
    setEnviando(true)
    setErro('')
    if (!apagar) {
      // Arquivar grava na hora (offline) e o aluno já passa para Arquivados: fecha o menu agora. Esperar o servidor
      // fechava o menu que o coach tivesse acabado de abrir lá (o mesmo aluno). Erro aparece no topo da lista.
      definirAcesso(id, { status: 'arquivado' }).catch((e) => {
        registrarErro('gravacao', `arquivar: ${e?.code ?? e}`, e)
        onErro()
      })
      onFechar()
      return
    }
    // Sucesso: o aluno some da lista sozinho.
    apagarAluno(id).then(onFechar).catch(() => {
      setErro(apagar ? 'Não foi possível apagar. Confira a internet e tente de novo.' : 'Não deu para gravar. Tente de novo.')
      setEnviando(false)
    })
  }

  return (
    <m.div className="w-full space-y-2" initial={{ opacity: 0, ...mexe('translateY(-8px)') }} animate={sobe} transition={suave}>
      <p className="text-sm">
        {tipo === 'bloquear'
          ? `Bloquear “${nome}”? O acesso ao app trava até você tocar em Liberar. Treinos e cargas ficam guardados.`
          : apagar
          ? `Apagar “${nome}” de vez? Apaga perfil, mesociclos, cargas, anotações e o login. A limpeza automática apaga também os registros de erro e as cópias de segurança em até 24 h. Não dá para desfazer.`
          : `Arquivar “${nome}”? Perde o acesso e some da lista. Dá para reativar depois.`}
      </p>
      <Msg>{erro && <p className="text-sm text-red-400">{erro}</p>}</Msg>
      <div className="flex flex-wrap gap-2">
        <Botao tipo="perigo" disabled={enviando} carregando={enviando} onClick={confirmar}>
          {enviando ? 'Aguarde…' : tipo === 'bloquear' ? 'Sim, bloquear' : apagar ? 'Sim, apagar de vez' : 'Sim, arquivar'}
        </Botao>
        <Botao onClick={onFechar}>Cancelar</Botao>
      </div>
    </m.div>
  )
}

function Chip({ a, s, plano }: { a: Aluno; s: { texto: string; cor: string }; plano?: string }) {
  return a.presencial ? (
    <span className="rounded-full bg-sky-900/50 px-2 py-1 text-xs font-semibold text-sky-300">Presencial</span>
  ) : (
    <>
      <span className={`rounded-full px-2 py-1 text-xs font-semibold ${s.cor}`}>{s.texto}</span>
      {plano && <span className="rounded-full bg-slate-700 px-2 py-1 text-xs font-semibold text-slate-200">{plano}</span>}
      {PIX && a.mensalidade != null && <span className="text-xs text-slate-400">{reais(a.mensalidade)}/mês</span>}
      {PIX && a.pagamentoInformadoEm && <span className="rounded-full bg-amber-900/50 px-2 py-1 text-xs font-semibold text-amber-300">Informou pagamento</span>}
      {PIX && a.status === 'ativo' && <ComAtraso a={a} />}
      {a.ajustePrioritario && <span className="rounded-full bg-amber-900/50 px-2 py-1 text-xs font-semibold text-amber-300">Ajuste prioritário</span>}
    </>
  )
}

// Fim do mesociclo perto (até 14 dias) ou passado, sem o próximo montado. Só para aluno ativo.
function ChipMeso({ a, f }: { a: Aluno; f: FimMeso }) {
  const texto = a.status === 'ativo' ? textoFimMeso(f) : null
  if (!texto) return null
  const cor = f.dias! < 0 ? 'bg-red-900/50 text-red-300' : 'bg-amber-900/50 text-amber-300'
  return <span className={`rounded-full px-2 py-1 text-xs font-semibold ${cor}`}>{texto}</span>
}

// Mensalidade com multa e juros: valor de hoje ou, se o aluno tocou "Já paguei", do dia em que pagou.
function ComAtraso({ a }: { a: Aluno }) {
  const c = contaDoDia(a, a.pagamentoInformadoEm?.toDate() ?? new Date())
  if (!c || c.total <= a.mensalidade!) return null
  return <span className="rounded-full bg-red-900/50 px-2 py-1 text-xs font-semibold text-red-300">Com atraso: {reais(c.total)}</span>
}

function FormularioData({
  padrao,
  onConfirmar,
  onCancelar,
}: {
  padrao: string
  onConfirmar: (v: string) => void
  onCancelar: () => void
}) {
  const [valor, setValor] = useState(padrao)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        type="date"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        className={`${campoBase} px-2 py-1 outline-none focus:border-marca-500`}
      />
      <Botao tipo="primario" disabled={!valor} onClick={() => onConfirmar(valor)}>
        Confirmar
      </Botao>
      <Botao onClick={onCancelar}>Cancelar</Botao>
    </div>
  )
}

function Mensalidade({ a, onSalvo, onErro }: { a: Aluno; onSalvo: () => void; onErro: () => void }) {
  const [v, setV] = useState(a.mensalidade != null ? String(a.mensalidade) : '')
  const n = Number(v.replace(',', '.'))
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        salvarMensalidade(a.id, v.trim() === '' ? null : n).catch(onErro)
        onSalvo() // fecha o formulário: o valor aparece na linha do aluno
      }}
    >
      <Campo rotulo="Mensalidade (R$)" type="number" inputMode="decimal" min={0} step="0.01" value={v} onChange={(e) => setV(e.target.value)} />
      <Botao disabled={v.trim() !== '' && !(n > 0)}>Salvar mensalidade</Botao>
    </form>
  )
}

// Plano do aluno com app: só planos ativos (mais o atual, se já foi desativado). Atribuir grava a mensalidade do plano;
// "Sem plano" tira o plano e mantém a mensalidade. Grava ao escolher (sem await: o valor aparece na linha).
function EscolherPlano({ a, planos, onErro, bloqueio, onBloqueio }: { a: Aluno; planos: PlanoComId[]; onErro: () => void; bloqueio: (p: PlanoComId | null) => string | null; onBloqueio: (msg: string) => void }) {
  const opcoes = planos.filter((p) => p.ativo || p.id === a.planoId)
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm">
      <span className="text-slate-400">Plano</span>
      <select
        className={`${campoBase} min-h-11 px-2 outline-none focus:border-marca-500`}
        value={opcoes.some((p) => p.id === a.planoId) ? a.planoId : ''}
        onChange={(e) => {
          const p = opcoes.find((x) => x.id === e.target.value)
          const b = bloqueio(p ?? null)
          if (b) return onBloqueio(b) // plano novo (ou sem plano) recria as aulas dos fixos: não pode cair em avaliação ou reposição futura
          ;(p ? atribuirPlano(a.id, p) : tirarPlano(a.id)).catch(onErro)
        }}
      >
        <option value="">Sem plano</option>
        {opcoes.map((p) => (
          <option key={p.id} value={p.id}>{p.nome}{p.ativo ? '' : ' (desativado)'}</option>
        ))}
      </select>
      {planos.length === 0 && <span className="text-xs text-slate-400">Crie planos em Planos, no topo desta tela.</span>}
    </label>
  )
}
