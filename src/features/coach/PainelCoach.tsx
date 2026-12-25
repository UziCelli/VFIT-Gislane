import { Suspense, useEffect, useMemo, useState } from 'react'
import { collection, query, where } from 'firebase/firestore'
import { AnimatePresence } from 'motion/react'
import Logo from '@marca/Logo'
import { LogoFestivo } from '../festivo/Festivo'
import OnboardingReport, { onboardingBetaNaoVisto } from '../report/OnboardingReport'
import ReportBeta from '../report/ReportBeta'
import { aoPedirOnboardingBeta } from '../../lib/reports'
import marca from '@marca/marca.json'
import { faltaSegundoFator, type Usuario } from '../../lib/acesso'
import { consultaRegistrosRecentes } from '../../lib/acoes'
import type { MesoSalvo } from '../../lib/conversores'
import { auth, db } from '../../lib/firebase'
import { useLista } from '../../lib/hooks'
import { VIDEOS_PRIVADOS } from '../../lib/midias'
import { usePropostasMcp } from '../../lib/propostasMcp'
import { inscreverAvisos } from '../../lib/push'
import { inicioJanela, type AlunoComId } from '../../lib/resumo'
import { contarTela, iniciarUsoTelas, ROTA_USO } from '../../lib/usoTelas'
import { baixarDepois, tela as preguicosa } from '../../lib/telas'
import { casar, useConsulta, useRota } from '../../rota'
import { Aviso, Tela } from '../../ui'
import { IcBalao, IcCasa, IcGrupo, IcLivro, IcPessoa, IcPrancheta, IcSair, IcSino, IcTrofeu } from '../../icones'
import { BarraAbas, Bolha, Brilho } from '../../vidro'
import BotaoSair, { useSair } from '../auth/BotaoSair'
import { useAjustesCatalogo } from '../catalogo/useAjustes'
import { useExerciciosProprios } from '../catalogo/useProprios'
import { AvisoPropostaMcp } from '../conta/AvisoPropostaMcp'
import { useSugestoesFisio } from '../fisio/useSugestoes'
import GuiasCoach, { ROTAS_GUIA } from '../metodos/GuiasCoach'
import Alertas, { calcularAlertas, useArquivados, type Reg } from './alertas/Alertas'
import Feedbacks, { useFeedbacks } from './feedbacks/Feedbacks'
import { useReportsNovos } from './feedbacks/Reports'
import Inicio from './inicio/Inicio'
import Grupo, { limparGrupo } from './presencial/Presencial'
import BolhaTreino from '../treino/BolhaTreino'
import { FilaExecucoes, RevisarExecucao } from '../videos/Execucoes'
import TutorialCoach, { tutorialCoachNaoVisto } from './TutorialCoach'

// Painel do coach: só baixa para quem é coach (o aluno nunca carrega este arquivo).
// Início, Alertas, Opiniões, Guias, presencial e vídeos vêm junto (o menu e o Início já usam esses arquivos); as demais telas
// baixam ao abrir, e todas são pré-carregadas quando o aparelho fica livre (trocar de tela segue instantâneo).
const NovoAluno = preguicosa(() => import('./alunos/NovoAluno').then((m) => m.default))
const Alunos = preguicosa(() => import('./alunos/Alunos').then((m) => m.default))
const Leads = preguicosa(() => import('./leads/Leads').then((m) => m.default))
const Planos = preguicosa(() => import('./planos/Planos').then((m) => m.default))
const Agenda = preguicosa(() => import('./agenda/Agenda').then((m) => m.default))
const MesosDoAluno = preguicosa(() => import('./meso/MesosDoAluno').then((m) => m.default))
const EditorMeso = preguicosa(() => import('./meso/EditorMeso').then((m) => m.default))
const VisaoSemana = preguicosa(() => import('./semana/VisaoSemana').then((m) => m.default))
const RankingAlunos = preguicosa(() => import('./RankingAlunos').then((m) => m.default))
const RelatorioCoach = preguicosa(() => import('../relatorio/RelatorioCoach').then((m) => m.default))
const AvaliacoesCoach = preguicosa(() => import('../avaliacao/AvaliacoesCoach').then((m) => m.default))
const AvaliacaoCoach = preguicosa(() => import('../avaliacao/AvaliacaoCoach').then((m) => m.default))
const AnamneseCoach = preguicosa(() => import('../anamnese/AnamneseCoach').then((m) => m.default))
const EvolucaoCoach = preguicosa(() => import('../evolucao/PainelEvolucao').then((m) => m.EvolucaoCoach))
const HistoricoAluno = preguicosa(() => import('./HistoricoAluno').then((m) => m.default))
const FisioCoach = preguicosa(() => import('../fisio/FisioCoach').then((m) => m.default))
const RegistrosAluno = preguicosa(() => import('./RegistrosAluno').then((m) => m.default))
const Catalogo = preguicosa(() => import('../catalogo/Catalogo').then((m) => m.default))
const Maquinas = preguicosa(() => import('../catalogo/Maquinas').then((m) => m.default))
const MinhaConta = preguicosa(() => import('../conta/MinhaConta').then((m) => m.default))
const ConectarClaude = preguicosa(() => import('../conta/ConectarClaude').then((m) => m.default))
const ConfirmarTreinoMcp = preguicosa(() => import('../conta/ConfirmarTreinoMcp').then((m) => m.default))
const UsoTelas = preguicosa(() => import('./usoTelas/UsoTelas').then((m) => m.default))
const TELAS = [Alunos, Leads, Planos, Agenda, MesosDoAluno, EditorMeso, VisaoSemana, NovoAluno, RankingAlunos, RelatorioCoach, AvaliacoesCoach, AvaliacaoCoach, AnamneseCoach, EvolucaoCoach, HistoricoAluno, FisioCoach, RegistrosAluno, Catalogo, Maquinas, MinhaConta, ConectarClaude, ConfirmarTreinoMcp, UsoTelas]

const ativaAba = (rota: string) =>
  rota.startsWith('/confirmar-treino-mcp') ? 'propostas'
  : rota === '/alertas' || rota === '/ranking' || rota === '/feedbacks' || rota === '/metodos' || rota === '/conta' ? rota.slice(1)
  : rota === ROTA_USO ? 'conta'
  : rota === '/fisio' || rota === '/referencias' || rota === '/videos' || rota === '/catalogo' || rota === '/maquinas' ? 'metodos'
  : rota === '/alunos' || rota === '/leads' || rota === '/planos' || rota === '/agenda' || rota.startsWith('/alunos/') || rota.startsWith('/aluno/') || rota.startsWith('/meso/') ? 'alunos'
  : 'inicio' // '/' e rotas desconhecidas (a tela padrão é o Início)

// Menu do coach: abas embaixo no celular, menu lateral fixo no computador (≥ lg).
function Menu({ rota, propostas }: { rota: string; propostas: number }) {
  const [saindo, sairAgora] = useSair()
  const at = ativaAba(rota)
  // Mesmas 4 consultas do Início (com os arquivados): o Firestore junta as iguais (sem leitura extra). Menu não existe no presencial.
  const alunos = useLista<Usuario>(useMemo(() => query(collection(db, 'usuarios'), where('papel', '==', 'aluno')), []))
  const mesos = useLista<MesoSalvo & { id: string }>(useMemo(() => query(collection(db, 'mesos')), []))
  const agora = new Date()
  const chave = inicioJanela(agora, 14)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const registros = useLista<Reg>(useMemo(() => consultaRegistrosRecentes(agora), [chave]))
  const arquivados = useArquivados()
  // Mesma consulta do Início (o Firestore junta, sem leitura extra).
  const naoLidos = useFeedbacks().dados.filter((f) => !f.lido).length + useReportsNovos()
  const fisio = useSugestoesFisio(alunos.dados as AlunoComId[], arquivados.chaves).visiveis.length
  // Memo: o Coach re-renderiza a cada rota; sem isto recalculava os alertas toda vez. recalcula quando os dados mudam ou o dia vira.
  const alertas = useMemo(
    () => calcularAlertas(alunos.dados as AlunoComId[], mesos.dados, registros.dados, new Date(), arquivados.chaves).total,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [alunos.dados, mesos.dados, registros.dados, arquivados.chaves, agora.toDateString()],
  )
  const selo = alertas + fisio
  const itens = [
    { id: 'inicio', rotulo: 'Início', href: '#/', Icone: IcCasa },
    { id: 'alunos', rotulo: 'Alunos', href: '#/alunos', Icone: IcGrupo },
    { id: 'alertas', rotulo: 'Alertas', href: '#/alertas', Icone: IcSino, selo },
    { id: 'ranking', rotulo: 'Ranking', href: '#/ranking', Icone: IcTrofeu },
    { id: 'feedbacks', rotulo: 'Feedbacks', href: '#/feedbacks', Icone: IcBalao, selo: naoLidos },
    // Só aparece quando o assistente deixou treino aguardando (ou na própria tela): evita aba morta para quem não usa o conector.
    ...(propostas > 0 || at === 'propostas' ? [{ id: 'propostas', rotulo: 'Propostas de treino', href: '#/confirmar-treino-mcp', Icone: IcPrancheta, selo: propostas }] : []),
    { id: 'metodos', rotulo: 'Consultas', href: '#/metodos', Icone: IcLivro },
    { id: 'conta', rotulo: 'Minha conta', href: '#/conta', Icone: IcPessoa },
  ]
  return (
    <>
      <aside className="vidro-escuro sticky top-0 hidden self-start h-dvh w-64 shrink-0 flex-col p-5 lg:flex">
        <a href="#/" className="mb-8 text-white" aria-label={marca.nome}>
          <LogoFestivo>
            <Logo className="h-5" />
          </LogoFestivo>
        </a>
        <nav aria-label="Menu lateral" className="flex-1 space-y-1">
          {itens.map(({ id, rotulo, href, Icone, selo }) => (
            <a
              key={id}
              href={href}
              aria-current={at === id ? 'page' : undefined}
              className={`relative flex h-12 items-center gap-3 rounded-2xl px-4 text-base font-semibold ${at === id ? 'text-white' : 'text-slate-300 hover:text-white'}`}
            >
              {at === id && <Bolha className="rounded-2xl" />}
              <Icone className={`size-5 ${at === id ? 'text-marca-400' : ''}`} /> <span className="flex-1">{rotulo}</span>
              {selo ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-xs font-bold text-white">{selo}</span> : null}
            </a>
          ))}
        </nav>
        <button disabled={saindo} onClick={sairAgora} className="flex h-12 items-center gap-3 px-4 text-base font-semibold text-slate-400 hover:text-white disabled:opacity-50">
          <IcSair className="size-5" /> {saindo ? 'Saindo…' : 'Sair'}
        </button>
      </aside>
      <BarraAbas
        className="lg:hidden"
        abas={itens
          // Celular: 6 abas (7 não cabem). Ranking e Propostas só aparecem no menu lateral; no celular a proposta chega pelo aviso do topo e pelo selo do Início.
          .filter((i) => i.id !== 'ranking' && i.id !== 'propostas')
          .map((i) => ({ rotulo: i.id === 'conta' ? 'Conta' : i.id === 'feedbacks' ? 'Opiniões' : i.id === 'metodos' ? 'Guias' : i.rotulo, href: i.href, Icone: i.Icone, ativo: (at === 'ranking' || at === 'propostas' ? 'inicio' : at) === i.id, selo: i.id === 'inicio' ? propostas : i.selo }))}
      />
    </>
  )
}

export default function Coach({ uid, email, nome }: { uid: string; email: string; nome: string }) {
  const rota = useRota()
  const consulta = useConsulta()
  const [semFator, setSemFator] = useState(false)
  const [tutorial, setTutorial] = useState(tutorialCoachNaoVisto)
  const [beta, setBeta] = useState(onboardingBetaNaoVisto) // mini onboarding do report do beta (1x por aparelho)
  useEffect(() => aoPedirOnboardingBeta(() => setBeta(true)), [])
  const { lista: propostasMcp, verificando: verificandoMcp } = usePropostasMcp(true) // treinos que o assistente (Claude, ChatGPT…) preparou e aguardam o coach
  useAjustesCatalogo() // correções do coach no catálogo base: carga por lado, equipamento e degrau de carga
  useExerciciosProprios() // exercícios cadastrados pelo coach: entram na busca da montagem do treino e nas pílulas
  useEffect(() => baixarDepois(TELAS), [])
  useEffect(() => iniciarUsoTelas(), []) // conta as telas abertas (ranking em Minha conta → Uso das telas)
  useEffect(() => contarTela(rota), [rota])
  useEffect(() => {
    // O token vale até o próximo login: quem acabou de ativar o 2º fator precisa sair e entrar de novo.
    auth.currentUser?.getIdTokenResult().then((t) => setSemFator(faltaSegundoFator(t.claims))).catch(() => {})
  }, [uid])
  // Treino presencial: sem menu nem logo (a barra do presencial cobre a área segura); o Grupo fica montado entre as telas.
  useEffect(() => {
    void inscreverAvisos(true) // avisos dos alunos (concluiu, anotou, "Já paguei"); só faz algo com a permissão já dada
  }, [uid])
  const presencial = rota.startsWith('/aluno/') && rota.includes('/presencial')
  // O Grupo nasce no presencial e fica montado (escondido) nas outras telas, com treinos e cronômetros vivos, até "Encerrar".
  const [grupoVivo, setGrupoVivo] = useState(false)
  const [rotaPresencial, setRotaPresencial] = useState('') // última tela do presencial: a bolha volta a ela
  useEffect(() => { if (presencial) { setGrupoVivo(true); setRotaPresencial(rota) } }, [presencial, rota])
  useEffect(() => { if (!presencial) limparGrupo() }, []) // eslint-disable-line react-hooks/exhaustive-deps -- recarregou fora do presencial: o grupo guardado é velho
  const guia = ROTAS_GUIA[rota] // as 4 guias são uma tela só: o seletor fica, o conteúdo desliza
  let p: Record<string, string> | null
  let tela = <Inicio nome={nome} />
  if (presencial) tela = <></> // o Grupo vive fora da Tela (abaixo), que nem é desenhada
  else if (rota === '/alertas') tela = <Alertas />
  else if (rota === '/alunos') tela = <Alunos />
  else if (rota === '/leads') tela = <Leads />
  else if (rota === '/planos') tela = <Planos />
  else if (rota === '/agenda') tela = <Agenda />
  else if (rota === '/alunos/novo') tela = <NovoAluno />
  else if ((p = casar('/aluno/:uid', rota))) tela = <MesosDoAluno key={p.uid} uid={p.uid} />
  else if ((p = casar('/aluno/:uid/evolucao', rota))) tela = <EvolucaoCoach key={p.uid} uid={p.uid} />
  else if ((p = casar('/aluno/:uid/historico', rota))) tela = <HistoricoAluno key={p.uid} uid={p.uid} />
  else if ((p = casar('/aluno/:uid/avaliacoes', rota))) tela = <AvaliacoesCoach key={p.uid} uid={p.uid} />
  else if ((p = casar('/aluno/:uid/avaliacao/:id', rota))) tela = <AvaliacaoCoach key={p.uid} uid={p.uid} id={p.id} />
  else if ((p = casar('/aluno/:uid/anamnese', rota))) tela = <AnamneseCoach key={p.uid} uid={p.uid} />
  else if ((p = casar('/aluno/:uid/fisio', rota))) tela = <FisioCoach key={p.uid} uid={p.uid} />
  else if ((p = casar('/aluno/:uid/registros', rota))) tela = <RegistrosAluno key={p.uid} uid={p.uid} />
  else if (rota === '/ranking') tela = <RankingAlunos />
  else if (rota === '/feedbacks') tela = <Feedbacks />
  else if (VIDEOS_PRIVADOS && rota === '/execucoes') tela = <FilaExecucoes />
  else if (VIDEOS_PRIVADOS && (p = casar('/execucao/:id', rota))) tela = <RevisarExecucao key={p.id} id={p.id} />
  else if ((p = casar('/meso/:id', rota))) tela = <EditorMeso id={p.id} />
  else if ((p = casar('/meso/:id/relatorio', rota))) tela = <RelatorioCoach key={p.id} mesoId={p.id} />
  else if ((p = casar('/meso/:id/semana/:n', rota))) tela = <VisaoSemana id={p.id} semana={Number(p.n) || 1} />
  else if (guia) tela = <GuiasCoach guia={guia} nome={nome} />
  else if (rota === '/catalogo') tela = <Catalogo nome={nome} />
  else if (rota === '/maquinas') tela = <Maquinas nome={nome} />
  else if (rota.startsWith('/confirmar-treino-mcp')) tela = <ConfirmarTreinoMcp id={consulta.get('id')} pendentes={propostasMcp} verificando={verificandoMcp} />
  else if (rota.startsWith('/conectar-claude')) tela = <ConectarClaude pedido={consulta.get('pedido')} />
  else if (rota === '/conta') tela = <MinhaConta uid={uid} email={email} abrirTutorial={() => setTutorial(true)} />
  else if (rota === ROTA_USO) tela = <UsoTelas />
  return (
    <div className="lg:flex">
      <Brilho />
      <AnimatePresence>
        {tutorial && <TutorialCoach nome={nome} fechar={() => setTutorial(false)} />}
        {beta && !tutorial && !presencial && <OnboardingReport papel="coach" fechar={() => setBeta(false)} />}
      </AnimatePresence>
      {!presencial && <Menu rota={rota} propostas={propostasMcp.length} />}
      <div className={`min-w-0 flex-1 min-h-lvh ${presencial ? '' : 'pb-barra lg:pb-0'}`}>
        <header hidden={presencial} className="pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-topo lg:hidden">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 pb-3">
            <a href="#/" className="inline-block text-white" aria-label={marca.nome}>
              <LogoFestivo>
                <Logo className="h-5" />
              </LogoFestivo>
            </a>
            <BotaoSair />
          </div>
        </header>
        {semFator && (
          <div className="mx-auto max-w-6xl px-4 pt-3">
            <Aviso>
              Por segurança, o painel exige a verificação em 2 etapas. Ative em Minha conta (se ainda não ativou) e depois
              saia e entre de novo com o código.
            </Aviso>
          </div>
        )}
        {!presencial && !rota.startsWith('/confirmar-treino-mcp') && <AvisoPropostaMcp propostas={propostasMcp} />}
        {/* No presencial a Tela some na hora (o Grupo vive fora dela, logo abaixo): a tela anterior saindo o empurraria. */}
        {!presencial && <Tela chave={guia ? '/guias' : rota} abrir={/^\/(aluno|meso)\/|^\/alunos\/novo/.test(rota)} dentro><Suspense fallback={null}>{tela}</Suspense></Tela>}
        {(presencial || grupoVivo) && <Grupo rota={rota} visivel={presencial} aoEncerrar={() => setGrupoVivo(false)} />}
      </div>
      <BolhaTreino esconder={presencial} reserva={grupoVivo ? rotaPresencial : null} />
      {/* Report do beta: selo na borda direita em toda tela (mais fino no presencial); no presencial, balançar só mostra um aviso pequeno. */}
      <ReportBeta uid={uid} papel="coach" emTreino={presencial} />
    </div>
  )
}
