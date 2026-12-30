import { AnimatePresence } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { diasDeDemo, emAtraso, type Usuario } from '../../lib/acesso'
import { useHoje } from '../../lib/hooks'
import { inscreverAvisos } from '../../lib/push'
import { casar, useRota } from '../../rota'
import { useEmAndamento } from '../../lib/emAndamento'
import BolhaTreino from '../treino/BolhaTreino'
import { Centro, Escondido, Tela } from '../../ui'
import { IcCasa, IcFisio, IcGrafico, IcHaltere, IcPessoa } from '../../icones'
import { BarraAbas, Brilho } from '../../vidro'
import AvisoAtraso from './AvisoAtraso'
import AvisoIOS from '../instalar/AvisoIOS'
import EvolucaoAluno from './EvolucaoAluno'
import GuiaMetodos from '../metodos/GuiaMetodos'
import FisioAluno from '../fisio/FisioAluno'
import ContaAluno from './ContaAluno'
import Hoje from './Hoje'
import InicioAluno from './InicioAluno'
import Treino from './Treino'
import RankingAluno from './RankingAluno'
import MinhasAulas from './MinhasAulas'
import RelatorioAluno from '../relatorio/RelatorioAluno'
import AnamneseAluno from '../anamnese/AnamneseAluno'
import PausaSaude from '../anamnese/PausaSaude'
import { useAnamnese } from '../anamnese/useAnamnese'
import { useAjustesCatalogo } from '../catalogo/useAjustes'
import AvaliacaoAluno from '../avaliacao/AvaliacaoAluno'
import EnviarFeedback from '../feedback/EnviarFeedback'
import Tutorial, { tutorialNaoVisto } from './Tutorial'
import Novidades, { CHAVE_NOVIDADES, novidadesNaoVistas } from './Novidades'
import OnboardingReport, { onboardingBetaNaoVisto } from '../report/OnboardingReport'
import ReportBeta from '../report/ReportBeta'
import { aoPedirOnboardingBeta } from '../../lib/reports'
import PreviaAno from './PreviaAno'
import { abrirPreviaSozinha, previaVista } from '../../lib/previa2027'
import { janelaNestaAbertura } from '../../lib/aberturaAvisos'
import { marcarVisto } from '../onboarding/Onboarding'
import { portaDemo } from '../../lib/demo'
import AvisoDemo from '../demo/AvisoDemo'
import ComecarDemo from '../demo/ComecarDemo'
import MontarDemo from '../demo/MontarDemo'
import PausaDemo from '../demo/PausaDemo'
import { lerPacote } from '../../lib/aulas'
import ErroCarregar from './ErroCarregar'
import { INICIO_2027 } from '../../lib/inicio2027'

export default function AlunoApp({ uid, perfil }: { uid: string; perfil: Usuario }) {
  const nome = perfil.nome
  const rota = useRota()
  const atraso = emAtraso(perfil, useHoje())
  const [tutorial, setTutorial] = useState(tutorialNaoVisto)
  // Novidades: só para quem já conhece o app. Aluno novo vê o tutorial e as novidades ficam como vistas.
  // 'sozinho' (abriu na entrada): não dá para pular; 'conta' (reaberto em Conta): pode fechar.
  const [novidades, setNovidades] = useState<false | 'sozinho' | 'conta'>(() => !tutorial && novidadesNaoVistas() && 'sozinho')
  // Beta: mini onboarding do report (1x por aparelho, depois do tutorial/novidades e fora do treino). Reabre em Conta → Sobre.
  const [beta, setBeta] = useState(onboardingBetaNaoVisto)
  useEffect(() => aoPedirOnboardingBeta(() => setBeta(true)), [])
  useAjustesCatalogo() // correções do coach no catálogo: a carga por lado do treino lê o catálogo ajustado
  const anamnese = useAnamnese(uid)
  const { pausado } = anamnese
  const diasDemo = diasDeDemo(perfil, useHoje())
  useEffect(() => {
    void inscreverAvisos()
  }, [uid])
  let p: Record<string, string> | null
  let tela = <InicioAluno uid={uid} nome={nome} />
  // O Treino fica fora da Tela, sempre a mesma instância: ao sair com o treino em andamento, só esconde (cronômetro e anotações vivos).
  const pTreino = casar('/treino/:mesoId/:semana/:treino', rota)
  const chaveTreino = pTreino ? `${pTreino.mesoId}/${pTreino.semana}/${pTreino.treino}` : null
  const [ultimoTreino, setUltimoTreino] = useState<string | null>(null)
  useEffect(() => { if (chaveTreino) setUltimoTreino(chaveTreino) }, [chaveTreino])
  const emAndamento = useEmAndamento().some((a) => a.uid === uid)
  // Prévia de 2027 (#457): por último na fila de janelas. Espera 2 s no Início e confere de novo, para não abrir junto
  // com o Pix automático; nunca na mesma abertura do aceite dos termos ou de um onboarding (tour, novidades, beta).
  const [previa, setPrevia] = useState(false)
  const emTreino = !!chaveTreino || emAndamento
  const outraPendente = tutorial || !!novidades || beta
  const noInicio = rota === '/' && !pausado && perfil.status !== 'demo'
  useEffect(() => {
    const pode = () => abrirPreviaSozinha({ vista: previaVista(uid), noInicio, emTreino, outraPendente, outraJanelaNestaAbertura: janelaNestaAbertura() })
    if (!pode()) return
    const t = setTimeout(() => { if (pode()) setPrevia(true) }, 2000)
    return () => clearTimeout(t)
  }, [uid, noInicio, emTreino, outraPendente])
  const chaveMontada = chaveTreino ?? (emAndamento ? ultimoTreino : null)
  // Rolagem de cada treino: guardada enquanto à vista e restaurada ao voltar (pela bolha). `agora` ignora o "scroll"
  // que o navegador dispara ao esconder o treino (ajuste da página, não do aluno).
  const rolagem = useRef<Record<string, number>>({})
  const agora = useRef(chaveTreino)
  agora.current = chaveTreino
  useEffect(() => {
    if (!chaveTreino) return
    const salva = rolagem.current[chaveTreino]
    if (salva != null) window.scrollTo(0, salva)
    const guardar = () => { if (agora.current === chaveTreino) rolagem.current[chaveTreino] = window.scrollY }
    window.addEventListener('scroll', guardar, { passive: true })
    return () => window.removeEventListener('scroll', guardar)
  }, [chaveTreino])
  if ((p = pTreino)) tela = <></>
  else if ((p = casar('/relatorio/:mesoId', rota))) tela = <RelatorioAluno uid={uid} nome={nome} mesoId={p.mesoId} />
  else if ((p = casar('/avaliacao/:id', rota))) tela = <AvaliacaoAluno key={p.id} uid={uid} nome={nome} id={p.id} />
  else if (rota === '/treino') tela = <Hoje uid={uid} />
  else if (rota === '/anamnese') tela = <AnamneseAluno uid={uid} demo={perfil.status === 'demo'} />
  else if (rota === '/metodos') tela = <GuiaMetodos />
  else if (rota === '/fisio') tela = <FisioAluno uid={uid} pausado={pausado} />
  else if (rota === '/feedback') tela = <EnviarFeedback uid={uid} nome={nome} />
  else if (rota === '/ranking') tela = <RankingAluno uid={uid} perfil={perfil} />
  else if (rota === '/aulas') tela = <MinhasAulas uid={uid} planoId={perfil.planoId} base={lerPacote(perfil)} />
  else if (rota === '/evolucao') tela = <EvolucaoAluno uid={uid} nome={nome} />
  else if (rota === '/conta') tela = <ContaAluno uid={uid} perfil={perfil} pausado={pausado} abrirTutorial={() => setTutorial(true)} abrirNovidades={() => setNovidades('conta')} />

  // Lead da demo grátis: anamnese (PAR-Q) -> sem "sim" (ou liberado pelo coach) -> monta o treino. Sem leitura confiável, nada de treino.
  if (perfil.status === 'demo' && rota !== '/anamnese' && rota !== '/conta') {
    const porta = portaDemo(anamnese)
    if (porta === 'carregando') return <Centro>Carregando…</Centro>
    if (porta === 'erro') return <ErroCarregar tentar={() => location.reload()} />
    if (porta === 'anamnese') return <><Brilho /><ComecarDemo nome={nome} /></>
    if (porta === 'sincronizar') return <Centro>Confirmando suas respostas… Conecte-se à internet para montar o treino.</Centro>
    if (porta === 'pausa') return <><Brilho /><PausaDemo /></>
    if (porta === 'montar') return <><Brilho /><MontarDemo uid={uid} respostas={anamnese.ultima?.r ?? {}} /></>
  }

  // PAR-Q grave: anamnese, conta (LGPD) e alertas Físio continuam acessíveis; FisioAluno oculta protocolos/recados durante a pausa.
  if (pausado && rota !== '/anamnese' && rota !== '/conta' && rota !== '/fisio')
    return (
      <>
        <Brilho />
        <PausaSaude />
      </>
    )

  // Sem barra na tela do treino (e no fim do treino, que mora nela): ela cobriria os botões.
  const interna = !!p || rota === '/anamnese'
  const comBarra = !interna
  // Redesenho 2027 (chave): 4 abas; "Você" é a rota /conta de sempre e reúne o Físio.
  const abas = INICIO_2027 ? [
    { rotulo: 'Início', href: '#/', Icone: IcCasa, ativo: rota === '/' || rota === '/aulas' },
    { rotulo: 'Treino', href: '#/treino', Icone: IcHaltere, ativo: rota === '/treino' },
    { rotulo: 'Evolução', href: '#/evolucao', Icone: IcGrafico, ativo: rota === '/evolucao' },
    { rotulo: 'Você', href: '#/conta', Icone: IcPessoa, ativo: ['/conta', '/fisio', '/metodos', '/feedback', '/ranking'].includes(rota) },
  ] : [
    { rotulo: 'Início', href: '#/', Icone: IcCasa, ativo: rota === '/' || rota === '/ranking' || rota === '/aulas' },
    { rotulo: 'Treino', href: '#/treino', Icone: IcHaltere, ativo: rota === '/treino' },
    { rotulo: 'Físio', href: '#/fisio', Icone: IcFisio, ativo: rota === '/fisio' },
    { rotulo: 'Evolução', href: '#/evolucao', Icone: IcGrafico, ativo: rota === '/evolucao' },
    { rotulo: 'Conta', href: '#/conta', Icone: IcPessoa, ativo: rota === '/conta' || rota === '/metodos' || rota === '/feedback' },
  ]

  return (
    <div className={`min-h-lvh ${comBarra ? 'pb-barra' : ''}`}>
      <Brilho />
      {atraso != null && <AvisoAtraso uid={uid} perfil={perfil} dias={atraso} />}
      <AnimatePresence>
        {tutorial && <Tutorial nome={nome} fechar={() => { marcarVisto(CHAVE_NOVIDADES); setTutorial(false) }} />}
        {/* Sem Pular: não abre sozinho no meio de um treino; espera o aluno sair dele. */}
        {novidades && !tutorial && !(novidades === 'sozinho' && chaveTreino) && <Novidades nome={nome} sozinho={novidades === 'sozinho'} fechar={() => { setNovidades(false); setBeta(false) }} />}
        {beta && !tutorial && !novidades && !chaveTreino && <OnboardingReport papel="aluno" fechar={() => setBeta(false)} />}
        {previa && !chaveTreino && <PreviaAno uid={uid} fechar={() => setPrevia(false)} />}
      </AnimatePresence>
      <div className="pt-topo">
        {diasDemo != null && <AvisoDemo dias={diasDemo} />}
        <AvisoIOS />
        {/* Na rota do treino a Tela some na hora: a tela anterior, saindo animada, ficaria em cima do treino (que vive fora
            dela) e o empurraria para baixo, deslocando a rolagem. */}
        {!chaveTreino && <Tela chave={rota} abrir={interna} dentro>{tela}</Tela>}
        {chaveMontada && (() => {
          const [mesoId, semana, treino] = chaveMontada.split('/')
          return <section key={chaveMontada} aria-label="Treino" hidden={!chaveTreino}><Escondido ativo={!chaveTreino}><Treino uid={uid} mesoId={mesoId} semana={Number(semana)} treino={Number(treino)} /></Escondido></section>
        })()}
      </div>
      {comBarra && <BarraAbas abas={abas} opaca={INICIO_2027} />}
      <BolhaTreino esconder={!!chaveTreino} />
      {/* Report do beta: selo na borda direita em toda tela (mais fino no treino); no treino, balançar só mostra um aviso pequeno. */}
      <ReportBeta uid={uid} papel="aluno" emTreino={!!chaveTreino} />
    </div>
  )
}
