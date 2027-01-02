import './treino.css'
import { collection, doc, query, where } from 'firebase/firestore'
import { createPortal } from 'react-dom'
import { AnimatePresence, animate, m, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { contagem, elastico, saida, suave } from '../../movimento'
import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from 'react'
import { ALVO_ABERTO, cargaDoDrop, copiaVazia, degrauDasSetas, mecanicaMetodo, serieDoDrop, isometrico, mecanicasDoExercicio, metricasSessao, metodosDaSessao, partesDoExercicio, prescreverSessao, type Cargas, type ExercicioPrescrito, type Meso, type Metodo, type PartesSerie, type Slot } from '../../engine'
import { COR_METODO, METODOS, metodoDoRotulo } from '../../data/metodos'
import { limparTreino, marcarTreino } from '../../lib/inatividade'
import { chaveIsometria, descreverCronometro, ehIsometria, lerChaveIsometria, mmss, useContagemDescanso, useDescanso, type ContagemDescanso } from '../../lib/descanso'
import { registrarAndamento, removerAndamento, type Andamento } from '../../lib/emAndamento'
import { avisarCoach } from '../../lib/push'
import { esquecerConvite } from '../feedback/ConviteFeedback'
import CheckinFim from '../fisio/CheckinFim'
import { dispensarNota, notaDispensada } from '../../lib/notasMetodo'
import { seriesDoRotulo } from '../../lib/metodoSeries'
import RelatarDor from '../fisio/RelatarDor'
import IconeMusculo from './IconeMusculo'
import ConteudoMetodo from '../fisio/ConteudoMetodo'
import BotaoSinal from '../fisio/BotaoSinal'
import { useOrientacoes } from '../fisio/useOrientacoes'
import { metodoFisio, metodoLiberavel, orientacoesDoExercicio, type OrientacaoFisio } from '../../lib/fisio'
import IconeMetodo from '../metodos/IconeMetodo'
import MecanicaMetodos from '../metodos/MecanicaMetodos'
import AvisoNotificacoes from './AvisoNotificacoes'
import GuiaTreino from '../onboarding/GuiaTreino'
import FimTreino from './FimTreino'
import EtapasTreino from './EtapasTreino'
import { esquecerEtapa } from '../../lib/etapaSalva'
import { TREINO_2027 } from '../../lib/treino2027'
import EstenderDescanso from './EstenderDescanso'
import { descansoAoConfirmar, descansoManualDaRodada, paraAoDesfazer, proximoDaRodada, serieEmDestaque, type DescansoDaSerie, type MembroDescanso, type SerieDaVez } from '../../lib/etapasTreino'
import FolhaMais from './FolhaMais'
import { cancelarTreino, confirmarSerie, registrarSerieFeita, marcarInicio, marcarRealizado, reabrirTreino, registrarCarga, registrarCargaLados, registrarPc, registrarReps, registrarSerieIsometrica, registrarUnidade, salvarNota, salvarPeso } from '../../lib/acoes'
import { alternarSerie, cartaoRecolhido, confirmarAoRegistrar, progressoExercicio } from '../../lib/seriesConfirmadas'
import { duracaoTreino, fimDaSessao, TETO_TREINO_MS } from '../../lib/resumo'
import { diaSP, type Usuario } from '../../lib/acesso'
import { corpoEhCarga, fracaoPC, preencherCorpo, rebasear } from '../../lib/pesoCorporal'
import { docParaCargas, docParaMeso, docParaOk, docParaMesoSeguro, mesoDocUsavel, docsParaLados, docsParaRegistros, docsParaRegistrosReps, docsParaRegistrosRir, lerPc, type MesoSalvo, type NotasDoc, type RegistroDoc } from '../../lib/conversores'
import { acompanharMaquinas, type AparelhoNaGravacao } from '../../lib/gravacaoMaquina'
import { comPrescricoesRegistradas, lerPrescricaoRegistrada } from '../../lib/prescricaoRegistrada'
import { db } from '../../lib/firebase'
import { useAnamnese } from '../anamnese/useAnamnese'
import { TEXTO_SEM_INTERNET, useDoc, useLista, useSemInternet, useUsuarioAtual } from '../../lib/hooks'
import PilulasExercicio, { LinhaMaquina } from '../catalogo/PilulasExercicio'
import { aparelhoDeHoje, maquinaDesconhecida } from '../../lib/maquinas'
import { seriesDe, soKg, temMaquinaPorSerie } from '../../lib/maquinaSerie'
import { historicoExercicios, recordeAnterior, resumoTreino, type RegistroEvolucao } from '../../lib/evolucao'
import { ehRecorde } from '../../lib/recorde'
import { cargaAnterior, semanaAtual, type Fonte } from '../../lib/treino'
import { fonteDe, mesoAnterior } from '../../lib/fonteAnterior'
import { dicaAutomatica, lerFoco } from '../../lib/focoCarga'
import { dicaDe, kgDaDica, lerDicasCarga, textoDica } from '../../lib/dicaCarga'
import { calculadoraCabe, referenciaInicial, maximoPorCampo } from '../../lib/calculadoraCarga'
import { modelosPorExercicio } from '../../lib/rmPessoal'
import { cargaVolta, comVolta, semanaAbreEm, semanaDeVolta, travado as travadoAgenda } from '../../lib/agenda'
import { confirmarExclusao, dataDaNota, notaDoExercicio } from '../../lib/notas'
import { IcCadeado, IcCheck, IcInfo, IcLapis, IcLixeira, IcMais, IcPausa, IcPlay, IcReiniciar, IcRelogio, IcSino, IcSinoMudo, IcVoltar } from '../../icones'
import { ir, trocarRota, useConsulta, voltar } from '../../rota'
import { versaoAjustes } from '../../data/catalogo'
import { Botao, classesBotao, Centro, Fixo, item, Modal, Painel, PilulaSeletora, sobe, useDepoisDaEntrada, useMontou, mexe } from '../../ui'
import { BrilhoBorda } from '../../vidro'
import { BotaoVoltar } from '../../voltar'
import { lembrarSemana } from './semanaVista'
import { acimaDoLimite, fmtMin } from '../../lib/tempo'
import { diaCurto } from './mesoAtual'
import { fmt, fmtData } from '../coach/semana/format'
import LoadInput, { type Coletor } from '../coach/semana/LoadInput'
import { valoresAoConfirmar, type ValoresSerie } from '../../lib/serieFeita'
import { paraUnidade, paraUnidadeOuNulo, deUnidade, unidadeDoExercicio, unidadeNoExercicio, emNivelDoPino, kgDoCampo, kgParaLb, rotuloUnidade, type Unidade } from '../../lib/unidade'
import CampoLados, { BotaoLadosDiferentes } from '../coach/semana/CampoLados'
import { doisLados, ladosDiferentes, lerCelula } from '../../lib/lados'
import { Chave } from '../conta/ChavesAvisos'
import { AdicionarExercicio, EditarExercicio, FaixaAjustado } from '../coach/presencial/EditarTreino'
import AvisoEstimativaRm from './AvisoEstimativaRm'
import { textosVoz, useTextosVoz, VozTreino, type Voz } from './voz'
import PerguntaRir from './PerguntaRir'
import { Demonstracao, useDemos } from '../videos/Demonstracao'
import BotaoCalculadora from './CalculadoraCarga'
import { idDoVideo, type FonteDemo } from '../../lib/videos'
import { chaveExercicio, resumoPorExercicio, VIDEOS_PRIVADOS, type DocMidia, type Resumo } from '../../lib/midias'
import { ORIENTACAO_POR_CICLO, resumoPorCiclo } from '../../lib/midiasCiclo'
import VideosDoCartao from '../videos/VideosDoCartao'
import { envioPendentes } from '../../lib/envioVideo'
import { FaixaPolimento, SeloPolimento } from './Polimento'
import FaixaPendentes from './FaixaPendentes'
import { escopoPolimento, mudancasPolimento, prescricaoNormal, resumoPolimento, semanaDePolimento } from '../../lib/polimentoAluno'

type RegistroFlag = RegistroDoc & { realizado?: boolean; inicioEm?: unknown; realizadoEm?: { toMillis(): number } | null; pc?: Record<string, number> }

// Cartão "Novidades": só nas 2 primeiras aberturas (contador no localStorage; sem ele, aparece sempre).
const CHAVE_NOVIDADES = 'forca-novidades-pc'
function Novidades() {
  const [ver, setVer] = useState(() => {
    try {
      const n = Number(localStorage.getItem(CHAVE_NOVIDADES) ?? 0)
      if (n >= 2) return false
      localStorage.setItem(CHAVE_NOVIDADES, String(n + 1))
    } catch {
      /* sem armazenamento: mostra */
    }
    return true
  })
  const fechar = () => {
    try {
      localStorage.setItem(CHAVE_NOVIDADES, '2')
    } catch {
      /* ignora */
    }
    setVer(false)
  }
  return (
    <Painel aberto={ver}>
    <div className="mb-4 rounded-2xl border border-marca-400/60 bg-gradient-to-br from-marca-500/30 to-marca-700/10 p-4 text-sm shadow-lg shadow-marca-500/20">
      <div className="mb-3 flex items-center gap-2 text-base font-bold text-white">
        <span className="grid size-8 place-items-center rounded-full bg-marca-500"><IcInfo className="size-4" /></span>
        Novidades
      </div>
      <ul className="mb-4 space-y-2 text-slate-100">
        {[
          'Anotação em cada exercício',
          'Peso do corpo: interruptor acima das séries',
          'Número cinza = carga da semana passada',
          'Treino do dia em destaque na tela Hoje',
        ].map((t) => (
          <li key={t} className="flex gap-2"><IcCheck className="mt-0.5 size-4 shrink-0 text-marca-300" />{t}</li>
        ))}
      </ul>
      <Botao tipo="primario" tamanho="lg" className="w-full" onClick={fechar}>Entendi</Botao>
    </div>
    </Painel>
  )
}

const METODOS_SEQUENCIA = /Biset|Triset|Superset|Circuito/
// Explicação de um método (toque no selo): sempre abre.
function ExplicacaoMetodo({ metodo, texto, fechar }: { metodo: Metodo; texto?: string; fechar: () => void }) {
  const t = METODOS[metodo]
  return (
    <Modal rotulo={`Como fazer ${metodo}`}>
      <div className={`mb-3 flex items-center gap-3 ${COR_METODO[metodo].texto}`}>
        <IconeMetodo metodo={metodo} tamanho={48} />
        <h2 className="text-lg font-bold text-slate-100">{metodo}</h2>
      </div>
      {texto && <p className={`mb-3 text-sm font-semibold ${COR_METODO[metodo].texto}`}>Neste treino: {texto}</p>}
      <h3 className="mb-1 text-sm font-semibold">Como fazer</h3>
      <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm text-slate-300">
        {t.comoFazer.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ol>
      {t.dica && <p className="mb-3 text-sm text-slate-400">Dica: {t.dica}</p>}
      <a href="#/metodos" className="mb-4 block text-sm text-marca-500 underline">
        Ver todos os métodos
      </a>
      <Botao tipo="primario" tamanho="lg" className="w-full" onClick={fechar}>
        Fechar
      </Botao>
    </Modal>
  )
}

// Nota ao abrir o treino: uma só, com os métodos ainda não dispensados.
function NotaMetodos({ metodos }: { metodos: Metodo[] }) {
  const [ver, setVer] = useState(() => metodos.length > 0)
  return (
    <AnimatePresence>
      {ver && (
        <Modal rotulo="Métodos deste treino">
          <h2 className="mb-3 text-lg font-bold">Métodos deste treino</h2>
          <div className="mb-3 space-y-3">
            {metodos.map((x) => (
              <div key={x} className={`flex gap-3 ${COR_METODO[x].texto}`}>
                <IconeMetodo metodo={x} tamanho={40} />
                <div className="min-w-0 text-sm text-slate-300">
                  <div className="font-bold text-slate-100">{x}</div>
                  {METODOS[x].comoFazer.join(' ')}
                </div>
              </div>
            ))}
          </div>
          <p className="mb-4 text-xs text-slate-400">Toque no selo colorido do exercício para ver esta explicação de novo.</p>
          <div className="flex flex-col gap-2">
            <Botao tipo="primario" tamanho="lg" className="w-full" onClick={() => setVer(false)}>
              Entendi
            </Botao>
            <Botao
              tipo="fantasma"
              className="w-full"
              onClick={() => {
                metodos.forEach(dispensarNota)
                setVer(false)
              }}
            >
              Não mostrar de novo
            </Botao>
          </div>
        </Modal>
      )}
    </AnimatePresence>
  )
}

function AvisoAdaptado({ chave }: { chave: string }) {
  const t = useTextosVoz()
  const [ver, setVer] = useState(() => {
    try {
      return localStorage.getItem(chave) !== '1'
    } catch {
      return true
    }
  })
  const fechar = () => {
    try {
      localStorage.setItem(chave, '1')
    } catch {
      /* ignora */
    }
    setVer(false)
  }
  return (
    <AnimatePresence>
      {ver && (
        <m.div
          role="dialog"
          aria-label="Treino adaptado"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: saida }}
          transition={suave}
          className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/85 p-4"
        >
          <m.div
            initial={{ ...mexe('translateY(48px)'), opacity: 0 }}
            animate={sobe}
            exit={{ ...mexe('translateY(48px)'), opacity: 0, transition: saida }}
            transition={suave}
            className="w-full max-w-sm rounded-xl border border-slate-700 bg-slate-900 p-5"
          >
            <p className="mb-4 text-sm text-slate-300">{t.adaptado}</p>
            <Botao tipo="primario" tamanho="lg" className="w-full" onClick={fechar}>
              Entendi
            </Botao>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  )
}

function Nota({ uid, nome, texto, em, outras, sessao, aoEditar, atalho }: { uid: string; nome: string; texto: string; em?: number; outras: string[]; sessao: { treino: number; semana: number; mesoId: string }; aoEditar?: (editando: boolean) => void; atalho?: boolean }) {
  const [editando, setEditando] = useState(false)
  const [rascunho, setRascunho] = useState('')
  // Avisa o cartão enquanto há anotação aberta (#370): ele não recolhe, senão o rascunho não salvo se perde.
  useEffect(() => {
    if (!editando) return
    aoEditar?.(true)
    return () => aoEditar?.(false)
  }, [editando, aoEditar])
  const montou = useMontou()
  const conteudo = editando ? (
      <div className="mt-3">
        <textarea
          autoFocus
          maxLength={300}
          rows={3}
          value={rascunho}
          onChange={(ev) => setRascunho(ev.target.value)}
          placeholder="Ex.: banco na posição 3, aparelho Life"
          aria-label={`Anotação de ${nome}`}
          className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100 outline-none transition-[border-color,box-shadow] focus:border-marca-500 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-marca-500)_30%,transparent)]"
        />
        <div className="mt-1 flex gap-2">
          <Botao
            tipo="primario"
            onClick={() => {
              // sem mudança não regrava (a data continua a de quando foi escrita)
              if (rascunho.trim() !== texto) {
                salvarNota(uid, nome, rascunho, outras)
                if (rascunho.trim()) avisarCoach('comentou', sessao)
              }
              setEditando(false)
            }}
          >
            Salvar
          </Botao>
          <Botao tipo="fantasma" onClick={() => setEditando(false)}>Cancelar</Botao>
        </div>
      </div>
    ) : null
  const abrir = () => {
    setRascunho(texto)
    setEditando(true)
  }
  const data = dataDaNota(em)
  const fechado = texto ? (
    // Lápis e lixeira na mesma altura, centrados no bloco da anotação (texto + data), mesmo com texto de várias linhas.
    <div className="mt-3 flex items-center gap-1 border-l-2 border-marca-500/50 pl-3">
      <button onClick={abrir} aria-label={`Editar anotação de ${nome}`} className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 py-1 text-left text-sm text-slate-300">
        <span className="min-w-0">
          <span className="block break-words">{texto}</span>
          <span className="mt-0.5 block text-[11px] text-slate-500">{data}</span>
        </span>
        <IcLapis className="size-4 shrink-0 text-slate-500" />
      </button>
      <button
        onClick={() => confirmarExclusao(nome, texto, data, 'o coach') && salvarNota(uid, nome, '', outras)}
        aria-label={`Excluir anotação de ${nome}`}
        className="-m-1 grid size-11 shrink-0 place-items-center rounded text-slate-500 hover:text-red-400"
      >
        <IcLixeira className="size-4" />
      </button>
    </div>
  ) : atalho ? (
    <Botao onClick={abrir} className="inline-flex w-full items-center justify-center gap-1.5 !px-2">
      <IcLapis className="size-4" /> Anotar
    </Botao>
  ) : (
    <Botao tipo="fantasma" onClick={abrir} className="mt-2 inline-flex items-center gap-1.5 !px-2">
      <IcMais className="size-4" /> Anotação
    </Botao>
  )
  return (
    <m.div
      key={editando ? 'e' : 'v'}
      data-atalho={atalho && !editando && !texto ? true : undefined}
      className={atalho && !editando && !texto ? 'mt-2' : undefined}
      // sem animar altura (travava no iPhone) e troca na hora: só opacidade + deslize ao entrar, como o Painel
      initial={montou ? { opacity: 0, ...mexe('translateY(-8px)') } : false}
      animate={sobe}
      transition={suave}
    >
      {conteudo ?? fechado}
    </m.div>
  )
}

const hms = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(t / 3600)
  const r = `${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
  return h ? `${h}:${r}` : r
}

// `iso`: no cartão isométrico os botões da série também têm tempo; a palavra separa o descanso da isometria (#362).
function BotaoDescanso({ contagem, rodando, pausaS, alternar, iso, calmo, escondido }: {
  contagem?: ContagemDescanso; rodando: boolean; pausaS: number; alternar: () => void; iso?: boolean; calmo?: boolean
  escondido?: boolean // o "Série feita · descansar" já promete: guarda o lugar (o cartão não muda de altura)
}) {
  const tempo = mmss(useContagemDescanso(contagem))
  return (
    <Botao
      tipo={contagem && !calmo ? 'primario' : undefined}
      aria-label={contagem ? `${rodando ? 'Pausar' : 'Continuar'} ${tempo}` : `Descansar ${pausaS} s`}
      className={`inline-flex items-center justify-center gap-1${escondido ? ' [[data-descanso-parado]_&]:invisible' : ''}`}
      onClick={alternar}
    >
      {contagem && rodando ? <IcPausa className="entra-icone size-4" /> : <IcPlay className={contagem ? 'entra-icone size-4' : 'size-4'} />} {iso && (contagem || !calmo) && 'Descanso '}{contagem ? tempo : `${calmo != null ? 'Descansar ' : ''}${pausaS} s`}
    </Botao>
  )
}

// Cronômetro grande da isometria no cartão em destaque (sem aria-live: não é anunciado a cada segundo).
function ContagemGrande({ contagem }: { contagem: ContagemDescanso }) {
  return <span className="font-display text-5xl font-bold tabular-nums">{mmss(useContagemDescanso(contagem))}</span>
}

function NumeroDescanso({ contagem }: { contagem: ContagemDescanso }) {
  return <div className="font-display text-2xl font-bold tabular-nums">{mmss(useContagemDescanso(contagem))}</div>
}

// Tempo corrido do treino: conta de inicioEm até "Concluir treino"; concluído mostra a duração final parada.
// Rolou a linha do relógio para fora da tela: uma pílula pequena e esmaecida fica no canto com o mesmo tempo.
// Treino em foco: no lugar da pílula solta (cobria o cartão), uma faixa fina e opaca no topo, que só entra quando o
// relógio do cabeçalho sai da vista; a rolagem pelo foco para abaixo dela (scroll-padding-top).
function RelogioTreino({ inicio, fim, realizado, quieto, previsto, coach, onIniciar, onCancelar, anamnese, abreEm, noTopo, acima }: { noTopo?: HTMLElement | null; acima?: boolean; abreEm?: string | null; anamnese: boolean; inicio: number | null; fim: number | null; realizado: boolean; quieto: boolean | null; previsto: string; coach?: boolean; onIniciar: () => void; onCancelar: () => void }) {
  const [agora, setAgora] = useState(Date.now)
  const linha = useRef<HTMLDivElement>(null)
  const foco = noTopo !== undefined // treino em foco: o tempo vai no alto, à direita do "Treino N"
  const [topo, setTopo] = useState<number | null>(null) // px de onde a pílula começa (barra/teclado); null = relógio à vista
  const [faixa, setFaixa] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!faixa) return
    const raiz = document.documentElement
    raiz.style.scrollPaddingTop = `${faixa.offsetHeight}px`
    return () => { raiz.style.removeProperty('scroll-padding-top') }
  }, [faixa])
  // Parado: concluído, ou "Desfazer" (mantém a hora do fim desta sessão): o relógio não volta a contar de um início antigo.
  const parado = realizado || fim != null
  const rodando = inicio != null && !parado
  // A marca de treino em andamento só sai no "Concluir treino" (abrir um treino antigo já concluído não pode
  // apagar a de outro treino que está rodando neste aparelho).
  useEffect(() => {
    if (!rodando) return
    setAgora(Date.now())
    const id = setInterval(() => setAgora(Date.now()), 1000)
    return () => clearInterval(id)
  }, [rodando])
  // Só um booleano em estado (o React ignora valor igual): rolar não re-renderiza o treino nem esta linha (#237).
  // Também confere a cada segundo: no presencial, trocar de aluno não rola a página.
  useEffect(() => {
    if (!rodando) { setTopo(null); return }
    let quadro = 0
    const conferir = () => {
      quadro = 0
      const el = foco ? noTopo : linha.current // foco: o relógio está no cabeçalho, acima desta linha
      // Seção escondida (outro aluno no presencial) não tem offsetParent: sem pílula.
      if (!el || el.offsetParent == null) return setTopo(null)
      // Coach: a barra fixa do presencial (altura muda com a área segura) fica em cima; a pílula vai logo abaixo dela.
      const barra = coach ? document.querySelector('[role="region"][aria-label="Presencial"]')?.getBoundingClientRect().bottom ?? 0 : 0
      // Teclado aberto no iPhone: a parte visível desce (visualViewport.offsetTop); a pílula vai junto, como a FestaRecorde.
      const visivel = window.visualViewport?.offsetTop ?? 0
      setTopo(el.getBoundingClientRect().bottom < (foco ? visivel : barra + 8) ? Math.round(Math.max(barra, visivel)) : null)
    }
    const aoRolar = () => { if (!quadro) quadro = requestAnimationFrame(conferir) }
    conferir()
    const vv = window.visualViewport
    window.addEventListener('scroll', aoRolar, { passive: true })
    vv?.addEventListener('resize', aoRolar)
    vv?.addEventListener('scroll', aoRolar)
    const id = setInterval(conferir, 1000)
    return () => {
      window.removeEventListener('scroll', aoRolar)
      vv?.removeEventListener('resize', aoRolar)
      vv?.removeEventListener('scroll', aoRolar)
      clearInterval(id)
      cancelAnimationFrame(quadro)
    }
  }, [rodando, coach, noTopo, foco])
  if (parado) {
    const d = duracaoTreino(inicio, fim) // acima de 3 h é treino esquecido aberto: sem duração falsa
    return d != null ? <p className="mb-3 text-sm text-slate-400">Duração do treino · <span className="font-semibold tabular-nums text-slate-100">{hms(d)}</span> · previsto {previsto}</p> : null
  }
  if (inicio == null && abreEm) return <p role="status" className="mb-3 flex items-center gap-2 rounded-2xl bg-white/5 px-3.5 py-3 text-[15px] text-slate-300"><IcCadeado className="size-5 shrink-0 text-slate-400" /> Esta semana abre {diaCurto(abreEm)}, {Number(abreEm.slice(8))}.</p>
  if (inicio == null && anamnese) return <a href="#/anamnese" className={classesBotao('primario', 'lg', 'borda-brilho mb-3 flex w-full items-center justify-center gap-2')}><BrilhoBorda />Responda a anamnese (3 min)</a>
  if (inicio == null) return <Botao tipo="primario" aria-label="Iniciar treino" tamanho="lg" className="borda-brilho mb-3 flex w-full items-center justify-center gap-2 shadow-lg shadow-marca-500/40" onClick={onIniciar}><BrilhoBorda /><IcPlay className="size-5" /> Iniciar treino</Botao>
  const tempo = agora - inicio > TETO_TREINO_MS ? 'mais de 3 h' : hms(agora - inicio)
  return (
    <div ref={linha} className="mb-3 flex flex-wrap items-center justify-between gap-2">
      {foco ? (
        <>
          {noTopo && createPortal(
            <p role="timer" className="entra-conteudo flex items-center gap-1.5 rounded-full bg-slate-800 px-3 py-1 font-display text-lg font-bold text-slate-100">
              <IcRelogio className="size-5 shrink-0 text-slate-400" />
              <span className="sr-only">Treino em andamento · </span>
              <span data-testid="relogio-treino" className="tabular-nums">{tempo}</span>
            </p>,
            noTopo,
          )}
          <p className={`min-w-0 text-sm ${acima ? 'text-red-400' : 'text-slate-400'}`}>previsto {previsto}</p>
        </>
      ) : (
        <p role="timer" className="entra-conteudo flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-400">
          <span aria-hidden className={`h-2 w-2 rounded-full bg-emerald-400 ${quieto ? '' : 'animate-pulse'}`} />
          Treino em andamento · <span data-testid="relogio-treino" className="font-semibold tabular-nums text-slate-100">{tempo}</span>
          <span className="text-slate-500">· previsto {previsto}</span>
        </p>
      )}
      <Botao tipo="alerta" className="whitespace-nowrap" onClick={onCancelar}>Cancelar treino</Botao>
      {topo != null && foco && (
        <Fixo>
          <m.div ref={setFaixa} data-faixa-relogio initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={suave} style={{ top: topo }} className="fixed inset-x-0 z-30 flex justify-end border-b border-slate-800 bg-slate-950 px-3 pt-[env(safe-area-inset-top)]">
            <button
              type="button"
              data-testid="relogio-flutuante"
              aria-label={`Tempo de treino ${tempo}, previsto ${previsto}. Voltar ao relógio`}
              onClick={() => window.scrollTo({ top: 0, behavior: quieto ? 'auto' : 'smooth' })}
              className="flex min-h-11 min-w-11 items-center gap-1.5 text-sm"
            >
              <IcRelogio className="size-4 shrink-0 text-slate-400" />
              <span className="font-semibold tabular-nums text-slate-100">{tempo}</span>
              <span className="text-xs text-slate-400">/ {previsto}</span>
            </button>
          </m.div>
        </Fixo>
      )}
      {topo != null && !foco && (
        // Entra esmaecendo e some na hora (sem exit/AnimatePresence: nada fantasma recebendo toque).
        // Sem filter/backdrop-filter (fluidez do treino).
        <m.button
          type="button"
          data-testid="relogio-flutuante"
          aria-label={`Tempo de treino ${tempo}, previsto ${previsto}. Voltar ao relógio`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.8 }}
          transition={suave}
          onClick={() => linha.current?.scrollIntoView({ block: 'center', behavior: quieto ? 'auto' : 'smooth' })}
          style={{ top: coach ? topo + 8 : `calc(env(safe-area-inset-top) + 0.75rem + ${topo}px)` }}
          className="fixed right-3 z-30 flex min-h-11 items-center gap-1.5 rounded-full bg-slate-900/90 px-3 text-sm text-slate-400 shadow-lg ring-1 ring-white/10 active:opacity-100"
        >
          <span aria-hidden className="h-2 w-2 rounded-full bg-emerald-400" />
          <span className="font-semibold tabular-nums text-slate-100">{tempo}</span>
          <span className="text-xs text-slate-500">/ {previsto}</span>
        </m.button>
      )}
    </div>
  )
}

type Festa = { n: number; exercicio: string; kg: number; ganho: number; unidade: Unidade; emNiveis: boolean; soma: boolean } // kg e ganho em kg, ganho sem arredondar; a tela converte e só então arredonda (#473)

// Aviso de recorde sem caixa: "Recorde!" + o ganho contando de 0 até "+3 kg". Some sozinho em 4 s (o pai troca a `key` a cada recorde).
// Fica a 30% da área visível: no iPhone o app passa por baixo da barra de status (black-translucent) e,
// com o teclado aberto, `fixed top` sai da tela; o visualViewport diz onde está a parte que se vê.
// Sem engasgo (13/11/2026): `transform` em string (GPU/WAAPI; `y`/`scale` soltos engasgavam no Android),
// posição certa já no 1º quadro (antes pulava no meio da mola), sem confete, e a contagem escreve
// direto no DOM (MotionValue, sem re-render do React).
const topoVisivel = () => {
  const vv = window.visualViewport
  return vv ? vv.offsetTop + vv.height * 0.3 : null
}
function FestaRecorde({ festa, quieto, fechar }: { festa: Festa; quieto: boolean | null; fechar: () => void }) {
  const [topo, setTopo] = useState(topoVisivel)
  const u = festa.unidade
  // #528: em máquina de nível o número é do pino; em 2 lados o recorde é a soma deles.
  const em = (n: number, ganhou = false) => festa.emNiveis ? `${ganhou ? '' : 'nível '}${fmt(n)}${ganhou ? (n === 1 ? ' nível' : ' níveis') : festa.soma ? ' (soma dos lados)' : ''}` : `${fmt(n)} ${u}`
  const alvo = u === 'lb' ? kgParaLb(festa.ganho) : Math.round(festa.ganho * 10) / 10 // converte antes de arredondar: 50→55 lb dá +5 lb, não +5,1 (#473)
  const total = paraUnidade(festa.kg, u)
  const inteiro = Number.isInteger(alvo)
  const ganho = useMotionValue(quieto ? alvo : 0)
  const texto = useTransform(ganho, (v) => `+${em(inteiro ? Math.round(v) : Math.round(v * 10) / 10, true)}`)
  useEffect(() => {
    const t = setTimeout(fechar, 4000)
    return () => clearTimeout(t)
  }, [fechar])
  useEffect(() => {
    if (quieto) return
    const c = animate(ganho, alvo, { ...contagem, delay: 0.2 })
    return () => c.stop()
  }, [ganho, alvo, quieto])
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const pos = () => setTopo(topoVisivel())
    vv.addEventListener('resize', pos)
    vv.addEventListener('scroll', pos)
    return () => {
      vv.removeEventListener('resize', pos)
      vv.removeEventListener('scroll', pos)
    }
  }, [])
  return (
    <m.div
      role="status"
      style={topo == null ? undefined : { top: topo }}
      initial={{ opacity: 0, ...mexe('translateY(24px) scale(0.92)') }}
      animate={{ opacity: 1, transform: 'translateY(0px) scale(1)' }}
      // `custom` = n do aviso em cena: se já é outro (recorde seguido), o antigo some na hora, sem sobrepor o novo.
      variants={{ sai: (n?: number) => (n != null && n !== festa.n ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, ...mexe('translateY(-32px) scale(1)'), transition: suave }) }}
      exit="sai"
      transition={elastico}
      className="pointer-events-none fixed inset-x-4 top-[calc(env(safe-area-inset-top)+25vh)] z-40 mx-auto max-w-sm text-center [text-shadow:0_2px_16px_rgb(2_6_23/0.9)]"
    >
      <span className="sr-only">Novo recorde! {festa.exercicio}: {em(total)}, mais {em(alvo, true)}</span>
      {/* Halo, não caixa: escurece o que está atrás e some nas pontas, para o texto ler sobre qualquer tela. */}
      <span aria-hidden className="absolute -inset-x-6 -inset-y-14 -z-10 bg-[radial-gradient(closest-side,rgb(2_6_23/0.92)_50%,transparent)]" />
      <span aria-hidden className="block">
        <span className="block text-sm font-bold uppercase tracking-[0.3em] text-amber-300">Recorde!</span>
        <m.span className="block text-6xl font-black tabular-nums leading-tight text-amber-200">{texto}</m.span>
        <span className="block text-base font-bold text-slate-100">pra conta</span>
        <span className="mt-0.5 block text-xs text-slate-300">{festa.exercicio} · {em(total)}</span>
      </span>
    </m.div>
  )
}

// Dedo que bate duas vezes no mesmo lugar depois de "Série feita": o layout muda embaixo dele (a próxima série, a base),
// então o 2º toque ali não vale para ninguém por 700 ms. Teclado (`detail` 0) não entra aqui.
function engolirRepique(x: number, y: number) {
  const engole = (e: MouseEvent) => {
    if (!e.detail || Math.hypot(e.clientX - x, e.clientY - y) > 30) return
    e.preventDefault()
    e.stopPropagation()
  }
  document.addEventListener('click', engole, true)
  setTimeout(() => document.removeEventListener('click', engole, true), 700)
}

const SEM: (number | null)[] = []
const SEM_OK: boolean[] = []
const SEM_VIDEOS: Resumo = {}
const SEM_FISIO: PropsCartao['fisio'] = []

// Igualdade de dados simples (listas, objetos literais, números, textos). Função, ref, Map e classes: só a mesma referência.
function iguais(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a == null || b == null) return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((x, i) => iguais(x, b[i]))
  }
  if (Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype) return false
  const ka = Object.keys(a)
  if (ka.length !== Object.keys(b).length) return false
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && iguais((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

// Mesma lista (mesmos objetos, na mesma ordem) que a do render anterior: devolve a anterior, para o useMemo não refazer.
function useMesmaLista<T>(lista: T[]): T[] {
  const r = useRef(lista)
  if (r.current !== lista && (r.current.length !== lista.length || lista.some((x, i) => x !== r.current[i]))) r.current = lista
  return r.current
}

// O que define o plano do dia num registro (agenda, cópia da prescrição). Cargas e reps não entram; os exercícios
// anotados só contam onde comPrescricoesRegistradas os usa (sessão com cópias anteriores guardadas no meso).
const msOu = (t: unknown) => (t === undefined ? 'u' : ((t as { toMillis?: () => number } | null)?.toMillis?.() ?? 'n'))
const assinaturaPlano = (r: RegistroFlag & { id: string }, anteriores?: Record<string, unknown>) =>
  [r.id, r.semana, r.treino, r.realizado ? 1 : 0, msOu(r.realizadoEm), msOu(r.inicioEm), r.prescricaoRegistrada ?? '',
    anteriores?.[`${r.semana}-${r.treino}`] ? `${Object.keys(r.cargas ?? {}).sort()}/${Object.keys(r.reps ?? {}).sort()}` : ''].join('|')

// O que o cartão lê só na hora do toque (sempre o valor atual): não faz o cartão redesenhar.
type Vivo = {
  descanso: ReturnType<typeof useDescanso>
  cargasCruas: Cargas
  aparelho: AparelhoNaGravacao
  aoGravar: (nome: string, total: number | null, slotId: string) => void // recorde e festa (slotId: a máquina daquele exercício, #262)
  setPcLocal: Dispatch<SetStateAction<Record<string, number>>>
  setEdAberto: Dispatch<SetStateAction<Record<string, boolean>>>
  setDropsAbertos: Dispatch<SetStateAction<Record<string, boolean>>>
  setExplicar: (m: Metodo, texto?: string) => void
  setFisioId: (id: string) => void
  porSerie: Record<string, Record<number, LeSerie>> // o que o OK de cada série gravaria agora (cartões montados)
  alternarOk: (slot: string, n: number, ok: boolean[], coluna: number, destaque?: boolean, valores?: ValoresSerie) => void // OK da série (#370): confirma ou desfaz
  ultimaFeita: RefObject<number> // hora do último "Série feita" da etapa
  setReaberto: (slot: string, aberto: boolean) => void // reabrir/recolher o cartão do exercício concluído
  escolher: (serie: SerieDaVez) => void // treino em foco: tocar numa série a põe em destaque
}

// null = pergunta aberta num campo. `consumir` solta o que estava pendente (vai na mesma gravação).
type LeSerie = () => { valores: ValoresSerie; consumir: () => void; aposGravar: (total: number | null) => void } | null // aposGravar: os efeitos da carga gravada

type PropsCartao = {
  semRecolher?: boolean // treino em foco (EtapasTreino): o concluído fica aberto
  foco?: boolean // treino em foco (EtapasTreino): mesmo cartão, outra disposição (#171)
  leitura: boolean // chave ligada e aluno: os campos são lidos na hora do toque, no foco ou na lista
  ativa: number | null // foco: coluna da série em destaque neste cartão
  agora?: { slot: string; texto: string } // foco, grupo: quem vem agora
  descansoCta?: number // foco: "Série feita" deste cartão começa este descanso (segundos)
  semManual?: boolean // foco: a etapa já promete o descanso no "Série feita" (ver `descansoManualDaRodada`)
  isoFeita?: boolean // foco: a isometria deste exercício acabou de zerar e marcar a série
  isoContagem?: ContagemDescanso // foco: contagem da isometria deste exercício
  versaoAjustes: number // ajustesCatalogo mudou (carga por lado): o memo precisa ver a diferença
  e: ExercicioPrescrito
  maquinaOculta: boolean // treino antigo sem cópia: máquina do dia desconhecida (#261)
  grupo: { metodo: Metodo; letra: string; ordem: number; total: number } | null
  mecanicas: { metodo: Metodo; texto: string }[] // o que fazer em cada método ativo deste exercício
  reducoesDrop: (number | undefined)[] // redução (%) de cada etapa do drop, alinhada a e.drops
  mecanicasSelos: string[] // mecânica de cada selo, na ordem de e.rotulo (uma linha de método por selo)
  partesMetodo: PartesSerie[] // blocos do Clusterset e mini-séries do Rest-pause de cada série (só leitura, #369)
  colunasCargas: (number | null)[]
  colunasKg: (number | null)[] // base de sugestão: sem máquina desconhecida ou nível de outra máquina (#533)
  colunasReps: (number | null)[]
  colunasLados: (number | null)[]
  ok: boolean[] // séries confirmadas (#370), por coluna
  reaberto: boolean // exercício concluído que a pessoa reabriu
  anterior: ReturnType<typeof cargaAnterior>
  semReferenciaMaquina: boolean // #262: há carga anterior, mas em outra máquina ou escala; nesta não há referência
  dicaAlgoritmo: string
  dicaCoach: string // "Coach sugeriu X kg" (#425); '' = sem dica. Só texto: o campo de carga continua em branco
  unidade: Unidade // #450: kg ou lb da tela neste exercício (aluno: a escolha dele; coach: a chave "Ver cargas em lb")
  corpo: number
  auto: boolean
  pol: string[] | null
  discretoPol: boolean
  edAberto: boolean
  trocandoPc: boolean
  travado: boolean
  volta: boolean
  coach: boolean
  meso: Meso
  mesoId: string
  uid: string
  semana: number
  treino: number
  som: boolean
  contagem?: ContagemDescanso // só no cartão do descanso que está correndo
  rodando: boolean
  isoAtivo: number | null // série da isometria cronometrando neste exercício
  isoRodando: boolean // a isometria ativa está correndo (false = pausada)
  notaTexto: string
  notaEm?: number
  notaOutras: string[]
  fisio: Pick<OrientacaoFisio, 'id' | 'sinalRelatado' | 'metodoId'>[]
  rir: number | null // da última série
  dropsAbertos: Record<string, boolean>
  pesoKg?: number
  demo?: FonteDemo // demonstração "No ar" deste exercício (#253)
  videos?: Resumo | null // vídeos privados deste exercício (null = desligado)
  vivo: RefObject<Vivo>
}

// Interruptor "Peso do corpo" antes das séries; o (i) explica. Quando ligado, o app soma o corpo ao extra digitado.
function LinhaPesoCorpo({ ligado, corpo, pesoKg, frac, vemLigado, desabilitada, alternar }: { ligado: boolean; corpo: number; pesoKg?: number; frac: number; vemLigado: boolean; desabilitada: boolean; alternar: () => void }) {
  const [info, setInfo] = useState(false)
  return (
    <div className="mb-2 flex min-h-11 items-center gap-1 text-sm text-slate-300">
      <span className="min-w-0">Peso do corpo{ligado && corpo > 0 ? ` · ${fmt(corpo)} kg` : ''}</span>
      <button type="button" aria-label="O que é peso do corpo" onClick={() => setInfo(true)} className="grid min-h-11 min-w-11 place-items-center text-slate-400"><IcInfo className="size-4" /></button>
      <span className="ml-auto"><Chave ligada={ligado} rotulo="Peso do corpo" desabilitada={desabilitada} onChange={alternar} /></span>
      {info && (
        <Modal rotulo="Peso do corpo" aoFechar={() => setInfo(false)}>
          <h2 className="text-lg font-bold">Peso do corpo</h2>
          <p className="mt-2 text-sm text-slate-300">Ligue em barra, flexão, paralela…: o app soma seu peso.</p>
          <p className="mt-1 text-sm text-slate-300">Anote só o extra (anilha, colete, cinto).</p>
          <p className="mt-1 text-sm text-slate-300">Série em branco = só o corpo.</p>
          {vemLigado && <p className="mt-1 text-sm text-slate-300">Já vem ligado neste exercício.</p>}
          {corpo > 0 && pesoKg && <p className="mt-2 text-xs text-slate-400">Contado: {fmt(corpo)} kg ({Math.round(frac * 100)}% de {fmt(pesoKg)} kg)</p>}
          <div className="mt-5"><Botao autoFocus onClick={() => setInfo(false)}>Entendi</Botao></div>
        </Modal>
      )}
    </div>
  )
}

// Blocos do Clusterset ou mini-séries do Rest-pause de uma série: mesma chavinha do drop, fechada. Os blocos são só para
// ler; cada mini do Rest-pause com coluna (#381) vira uma linha de carga e reps (`linha`), depois dos drops no registro.
// O alvo aberto pelo coach fica "—" (ou "máx."), nunca um número inventado.
type LinhaMini = (k: number, mini: { rotulo: string; alvo: string; serie: number }) => ReactNode
// Alvo da mini-série no campo de reps, em cinza (#443): "6 reps" → 6; "máx." fica como texto; alvo aberto ("—") fica vazio.
const alvoMini = (alvo: string): number | string | null => {
  if (alvo === ALVO_ABERTO) return null
  const n = Number(alvo.split(' ')[0])
  return Number.isFinite(n) && n > 0 ? n : alvo
}
function PartesDaSerie({ partes: p, aberto, alternar, linha }: { partes: PartesSerie; aberto: boolean; alternar: () => void; linha: LinhaMini }) {
  const cor = COR_METODO[p.metodo]
  const esforcos = p.passos.filter((x) => x.tipo === 'esforco').length
  const minis = esforcos - 1
  const titulo = p.metodo === 'Clusterset' ? `S${p.serie} em ${esforcos} blocos` : `S${p.serie} + ${minis} ${minis === 1 ? 'mini-série' : 'mini-séries'}`
  return (
    <>
      <button type="button" aria-expanded={aberto} onClick={alternar} className={`ml-6 flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-bold ring-1 ${cor.selo}`}>
        <IconeMetodo metodo={p.metodo} tamanho={16} />
        {titulo}
        <IcVoltar className={`size-4 transition-transform ${aberto ? 'rotate-90' : '-rotate-90'}`} />
      </button>
      <Painel aberto={aberto} className="relative ml-6 pl-3">
        <span aria-hidden className={`absolute inset-y-0 left-0 w-1 rounded-full ${cor.faixa}`} />
        <ol aria-label={`${p.metodo} da S${p.serie}`} className="space-y-1">
          {aberto && p.passos.map((x, i) =>
            x.tipo === 'pausa' ? (
              <li key={i} className="flex items-center gap-1.5 text-xs text-slate-400">
                <IcRelogio className="size-3.5 shrink-0" />
                {x.segundos > 0 ? `${x.segundos} s de pausa` : 'sem pausa'}
              </li>
            ) : x.coluna != null ? (
              <li key={i}>{linha(x.coluna, { rotulo: x.rotulo, alvo: x.alvo, serie: p.serie })}</li>
            ) : (
              <li key={i} className="flex items-baseline gap-2 text-sm">
                <span className={`w-14 shrink-0 text-xs font-bold ${cor.texto}`}>{x.rotulo}</span>
                {x.alvo === ALVO_ABERTO ? <><span aria-hidden className="text-slate-400">—</span><span className="sr-only">sem alvo definido</span></> : <span className="text-slate-200">{x.alvo}</span>}
              </li>
            ),
          )}
        </ol>
      </Painel>
    </>
  )
}

// Cartão de um exercício. Só redesenha quando os dados DELE mudam (#237): anotar a carga de um exercício não refaz os
// outros nove. Tudo que aparece na tela vem por prop (comparada por valor); o que só vale no toque vem de `vivo`.
const CartaoExercicio = memo(function CartaoExercicio({
  e, maquinaOculta, grupo, mecanicas, reducoesDrop, mecanicasSelos, partesMetodo, colunasCargas, colunasKg, colunasReps, colunasLados, ok, reaberto, anterior, semReferenciaMaquina, dicaCoach, dicaAlgoritmo, unidade, corpo, auto, pol, discretoPol, edAberto, trocandoPc, travado, volta, coach,
  meso, mesoId, uid, semana, treino, som, contagem, rodando, isoAtivo, isoRodando, notaTexto, notaEm, notaOutras, fisio, rir, dropsAbertos, pesoKg, demo, videos, vivo, semRecolher,
  foco, leitura, ativa, agora, isoContagem, descansoCta, semManual, isoFeita,
}: PropsCartao) {
  const t = useTextosVoz()
  // Chavinha dos blocos/mini-séries (`${metodo}-${serie}`): estado do próprio cartão, abrir não redesenha os outros.
  const [partesAbertas, setPartesAbertas] = useState<Record<string, boolean>>({})
  // Foco: séries que já estiveram em destaque; o drop e os blocos delas não se fecham sozinhos depois do OK.
  const jaAtivas = useRef(new Set<number>())
  // Campos de cada série, para o OK ler o que está na tela na hora do toque (antes de qualquer novo desenho).
  const coletas = useRef<Record<number, Record<'kg' | 'dir' | 'reps', { current: Coletor | null }>>>({})
  const coletasDe = (k: number) => (coletas.current[k] ??= { kg: { current: null }, dir: { current: null }, reps: { current: null } })
  const porSerie = useRef<Record<number, LeSerie>>({})
  porSerie.current = {} // refeito a cada desenho: nada de leitura de um desenho antigo (outro modo, outra série)
  // Publica a leitura deste desenho (recolhido: nenhuma) e apaga ao sair da tela.
  useLayoutEffect(() => {
    if (!leitura) return
    const serie = porSerie.current, todos = vivo.current.porSerie
    todos[slot] = serie
    return () => { delete todos[slot] }
  })
  const feitaAgora = useRef<{ k: number; em: number } | null>(null)
  if (foco && ativa != null) jaAtivas.current.add(ativa)
  const slot = e.slot.slotId
  const iso = isometrico(e.slot)
  const partes = e.rotulo ? e.rotulo.split('; ').map((p) => ({ p, mt: metodoDoRotulo(p) })) : []
  const gc = grupo ? COR_METODO[grupo.metodo] : undefined
  const frac = fracaoPC(e.slot.nome)
  const dois = doisLados(e.slot)
  const passo = degrauDasSetas(e.slot, dois) // setinhas ▲▼ da carga (#423); em 2 lados, o degrau de um lado
  const celula = (k: number) => lerCelula(colunasCargas[k], colunasLados[k], corpo)
  const ed = dois && (edAberto || ladosDiferentes(colunasCargas.map((_, k) => celula(k))))
  // Colunas das séries (#443): Série | Carga | Reps; na isometria, o cronômetro da série entra entre Série e Carga.
  const colunasSerie = iso ? 'grid-cols-[2.75rem_4.5rem_minmax(0,1fr)_4.5rem]' : 'grid-cols-[2.75rem_minmax(0,1fr)_4.5rem]'
  const gravaPc = (kg: number) => {
    const v = vivo.current
    v.setPcLocal((p) => ({ ...p, [slot]: kg }))
    // Cargas já digitadas mantêm o extra: c - corpo antigo + corpo novo (valores normalizados), tudo numa gravação.
    // Desmarcar: série que estava vazia no banco (só a leitura contava o corpo) volta a vazia, não vira 0.
    const muda = rebasear(colunasCargas, corpo, kg).filter((g) => kg > 0 || v.cargasCruas[slot]?.[g.coluna] != null)
    registrarPc(mesoId, uid, semana, treino, slot, kg, muda, v.aparelho).catch(() =>
      v.setPcLocal(({ [slot]: _, ...resto }) => resto), // recusada: volta ao que está gravado
    )
  }
  const alternarPc = () => {
    if (trocandoPc) return
    if (corpo) return gravaPc(0)
    let peso = pesoKg
    if (!peso) {
      const n = Number((window.prompt(t.pesoPergunta) ?? '').replace(',', '.'))
      if (!(n >= 20 && n <= 300)) return
      salvarPeso(uid, n)
      peso = n
    }
    gravaPc(Math.round(peso * frac * 10) / 10)
  }
  const descanso = () => vivo.current.descanso
  const chaveIso = (k: number) => chaveIsometria({ mesoId, semana, treino }, slot, k)
  // Séries confirmadas (#370): concluído recolhe o cartão (nome e status ficam); "Abrir" mostra tudo de novo.
  const prog = progressoExercicio(e.n, ok)
  // Carga esperando "Confere?" vive só no campo (não gravada): o cartão não recolhe enquanto houver uma, senão ela se perde.
  const [conferindo, setConferindo] = useState(0)
  const aoConferir = useCallback((p: boolean) => setConferindo((c) => Math.max(0, c + (p ? 1 : -1))), [])
  // Anotação aberta e não salva também segura o cartão aberto.
  const [anotando, setAnotando] = useState(false)
  const recolhido = !semRecolher && cartaoRecolhido(prog, reaberto) && conferindo === 0 && !anotando
  const botaoAbrir = useRef<HTMLButtonElement>(null)
  const recolhidoAntes = useRef(recolhido)
  useEffect(() => {
    // O OK que recolheu sumiu com o foco: ele vai para o "Abrir" (teclado e leitor de tela não se perdem).
    if (recolhido && !recolhidoAntes.current && (document.activeElement == null || document.activeElement === document.body)) botaoAbrir.current?.focus({ preventScroll: true })
    recolhidoAntes.current = recolhido
  }, [recolhido])
  const cabecaGrupo = grupo && (
    <div className={`mb-2 text-xs font-semibold ${gc?.texto}`}>
      {grupo.metodo} {Array.from({ length: grupo.total }, (_, k) => <span key={k}>{k > 0 && ' / '}<span className={k === grupo.ordem ? 'text-slate-100' : ''}>{grupo.letra}{k + 1}</span></span>)}
    </div>
  )
  const botoesDescanso = (!grupo || grupo.ordem === grupo.total - 1) && (
    <>
      <BotaoDescanso contagem={contagem} rodando={rodando} pausaS={e.pausaS} iso={iso} calmo={foco ? ativa != null : undefined} escondido={foco && semManual} alternar={() => descanso().alternar(e.pausaS, slot)} />
      {contagem && (
        <Botao aria-label="Reiniciar" className="min-w-11" onClick={() => descanso().iniciar(e.pausaS, slot)}>
          <IcReiniciar className="size-4" />
        </Botao>
      )}
    </>
  )
  if (recolhido)
    return (
      <m.div variants={item} className={`relative rounded-xl border p-4 ${gc ? gc.borda : 'border-slate-700/70'}`} data-treino-cartao data-recolhido>
        {grupo && grupo.ordem > 0 && <span aria-hidden className={`absolute -top-4 left-6 h-4 w-0.5 ${gc?.faixa}`} />}
        {cabecaGrupo}
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            <div className="break-words text-base font-semibold leading-snug tracking-tight" data-treino-nome>{e.slot.nome}</div>
            <p role="status" className="entra-conteudo mt-0.5 flex items-center gap-1 text-sm font-semibold text-emerald-300"><IcCheck className="entra-icone size-4 shrink-0" />Exercício concluído · {prog.feitas}/{prog.total}</p>
          </div>
          <div className="ml-auto flex shrink-0 flex-wrap justify-end gap-1.5" data-treino-controles>
            {botoesDescanso}
            <button ref={botaoAbrir} type="button" aria-expanded={false} aria-label={`Abrir ${e.slot.nome}`} className={classesBotao('secundario', 'md')} onClick={() => vivo.current.setReaberto(slot, true)}>Abrir</button>
          </div>
        </div>
      </m.div>
    )
  return (
    <m.div variants={item} className={`relative rounded-xl border p-4 ${gc ? gc.borda : pol && !discretoPol ? 'border-teal-400/50' : 'border-slate-700/70'}${foco ? ' flex flex-wrap content-start gap-x-1.5 [&>:not([data-atalho])]:basis-full [&>[data-atalho]]:flex-1' : ''}`} data-treino-cartao data-slot={foco ? slot : undefined}>
      {grupo && grupo.ordem > 0 && <span aria-hidden className={`absolute -top-4 left-6 h-4 w-0.5 ${gc?.faixa}`} />}
      {cabecaGrupo}
      <div className={`mb-3 space-y-2.5 ${reaberto ? 'entra-conteudo' : ''}`}>
        <div>
          {/* #444: músculo principal antes do nome; fora do catálogo, só o nome. */}
          <div className="flex items-center gap-3">
            <IconeMusculo nome={e.slot.nome.trim()} />
            <div className="min-w-0 break-words text-base font-semibold leading-snug tracking-tight" data-treino-nome>{e.slot.nome}</div>
          </div>
          <PilulasExercicio nome={e.slot.nome} resumo={e.slot.resumo} className="mt-1.5" />
          {!maquinaOculta && !foco && <LinhaMaquina maquina={e.slot.maquina} className="mt-1.5" />}
          {demo && !foco && <Demonstracao nome={e.slot.nome.trim()} fonte={demo} />}
          {prog.concluido ? (
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <p role="status" className="flex items-center gap-1 text-sm font-semibold text-emerald-300"><IcCheck className="entra-icone size-4 shrink-0" />Exercício concluído</p>
              {!semRecolher && <Botao tipo="fantasma" aria-expanded aria-label={`Recolher ${e.slot.nome}`} onClick={() => vivo.current.setReaberto(slot, false)}>Recolher</Botao>}
            </div>
          ) : prog.feitas > 0 && (
            <p role="status" className="mt-1.5 flex items-center gap-1 text-xs text-slate-400"><IcCheck className="size-3.5 shrink-0" />{prog.feitas} de {prog.total} séries feitas</p>
          )}
        </div>
        {(e.rotulo || mecanicas.length > 0) && <div className="flex flex-wrap items-center gap-2">
          {e.rotulo && (
            <div className="flex min-w-0 flex-wrap gap-2">
              {partes.map(({ p: parte, mt }, ip) => (
                <button
                  key={`${ip}-${parte}`}
                  disabled={!mt}
                  onClick={() => mt && vivo.current.setExplicar(mt, mecanicasSelos[ip] ?? mecanicas.find((x) => x.metodo === mt)?.texto)}
                  className={`inline-flex min-h-11 max-w-full shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${mt ? COR_METODO[mt].selo : 'bg-slate-700 text-slate-100 ring-slate-500'}`}
                >
                  {mt && <IconeMetodo metodo={mt} tamanho={20} />}
                  <span>{parte}</span> <IcInfo className="size-3.5 shrink-0" />
                </button>
              ))}
            </div>
          )}
          {!foco && <MecanicaMetodos itens={mecanicas} />}
        </div>}
        {/* Linha de ações (#443): descanso à esquerda, em destaque; à direita, só ícones: dor (âmbar), calcular carga só no presencial
            (cor da marca), som do cronômetro e, no presencial, editar. Quebra a linha em tela estreita, sem sobrepor. */}
        {!foco && <div className="flex flex-wrap items-center gap-1.5" data-treino-controles>
          {botoesDescanso}
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <RelatarDor icone uid={uid} exercicio={e.slot.nome.trim()} sessao={{ mesoId, semana, treino }} slots={{ [e.slot.nome.trim()]: e.slot.slotId }} />
            {/* Calculadora de carga (#426, v2 #445): abre com a carga já anotada hoje. "Usar essa carga" preenche a
                próxima série sem carga e sem OK, pelo mesmo caminho do campo; sem série livre (ou travado), não aparece. */}
            {coach && calculadoraCabe(e.slot, { isometrico: iso, corpo }) && (() => {
              const cargasEsq = dois ? colunasKg.map((v, k) => (v == null ? null : celula(k).esq ?? null)) : colunasKg
              const ref = referenciaInicial(cargasEsq, colunasReps, e.reps, e.n)
              const livre = travado ? undefined : Array.from({ length: e.n }, (_, k) => k).find((k) => colunasCargas[k] == null && ok[k] !== true) // pelo total: série antiga sem divisão de lados já tem carga
              const aoUsar = livre == null ? undefined : (v: number) => {
                const max = maximoPorCampo(e.slot, dois) ?? null
                // A calculadora conta na unidade da tela; grava em kg. No máximo da máquina, grava o kg exato dela (sem reconverter lb).
                const kg = kgDoCampo(v, unidade, paraUnidadeOuNulo(max, unidade), max)!
                if (dois) registrarCargaLados(mesoId, uid, semana, treino, e.slot.slotId, livre, kg, kg, corpo, vivo.current.aparelho)
                else registrarCarga(mesoId, uid, semana, treino, e.slot.slotId, livre, Math.round((kg + corpo) * 100) / 100, vivo.current.aparelho)
                vivo.current.aoGravar(e.slot.nome, Math.round(((dois ? 2 * kg : kg) + corpo) * 100) / 100, e.slot.slotId)
              }
              return <BotaoCalculadora slot={e.slot} doisLados={dois} unidade={unidade} kgInicial={paraUnidadeOuNulo(ref.kg, unidade)} repsInicial={ref.reps} repsAlvo={e.reps[livre ?? 0] ?? null} aoUsar={aoUsar} />
            })()}
            <Botao aria-label="Som do cronômetro" className="min-w-11" onClick={() => descanso().alternarSom()}>
              {som ? <IcSino className="size-5" /> : <IcSinoMudo className="size-5" />}
            </Botao>
            {coach && <EditarExercicio meso={meso} mesoId={mesoId} semana={semana} treino={treino} pos={e.pos} nome={e.slot.nome} n={e.n} temCarga={colunasCargas.some((v) => v != null)} />}
          </div>
        </div>}
      </div>
      {pol && <SeloPolimento mudancas={pol} discreto={discretoPol} />}
      {videos !== null && videos !== undefined && <VideosDoCartao alunoId={uid} nome={e.slot.nome.trim()} exercicioId={chaveExercicio(e.slot.nome)} sessao={{ mesoId, semana, treino }} coach={coach} resumo={videos.orientacao || videos.execucao ? videos : undefined} />}
      {isoFeita && <p role="status" className="entra-conteudo mb-2 flex items-center gap-1 text-sm font-semibold text-emerald-300"><IcCheck className="size-4 shrink-0" />Série feita</p>}
      {iso && <p className="mb-2 text-xs text-slate-400">Tempo em segundos. Cronometre cada série e anote os segundos feitos. Carga opcional.</p>}
      {dois && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-400">Anote a carga de cada lado (o app soma os dois).</span>
          {!foco && !ladosDiferentes(colunasCargas.map((_, k) => celula(k))) && <BotaoLadosDiferentes aberto={edAberto} onAlternar={() => vivo.current.setEdAberto((p) => ({ ...p, [slot]: !p[slot] }))} />}
        </div>
      )}
      {fisio.map((o) => (
        <button key={o.id} type="button" onClick={() => vivo.current.setFisioId(o.id)} className="mb-2 mr-2 min-h-11 rounded-full bg-teal-900 px-3 text-sm font-bold text-teal-100 ring-1 ring-teal-500">
          {o.sinalRelatado ? t.fisioPausado : `Físio · ${o.metodoId}`}
        </button>
      ))}
      {/* Dica do coach (#425): só texto. A carga é do aluno: nada preenche o campo nem grava por ele. */}
      {!dicaCoach && dicaAlgoritmo && <p data-dica-algoritmo className="mb-2 text-sm font-semibold text-marca-300">Algoritmo sugeriu {dicaAlgoritmo}</p>}
      {dicaCoach && <p data-dica-coach className="mb-2 text-sm font-semibold text-marca-300">{dicaCoach}</p>}
      {semReferenciaMaquina && <p data-sem-referencia className="mb-2 text-xs text-slate-400">Sem referência nesta máquina</p>}
      {anterior && (anterior.estimada || anterior.origem.anterior || anterior.origem.treino !== treino) && <p className="mb-2 text-xs text-slate-400">Cargas em cinza: {anterior.estimada ? 'ajustadas às repetições de hoje, a partir do' : 'última vez no'} Treino {anterior.origem.treino} · {anterior.origem.anterior ? `ciclo anterior (semana ${anterior.origem.semana})` : anterior.origem.semana === semana ? 'esta semana' : `semana ${anterior.origem.semana}`}</p>}
      {!foco ? <LinhaPesoCorpo ligado={corpo > 0} corpo={corpo} pesoKg={pesoKg} frac={frac} vemLigado={auto || (corpo > 0 && corpoEhCarga(e.slot.nome))} desabilitada={trocandoPc || travado} alternar={alternarPc} />
        : corpo > 0 && <p className="mb-2 text-xs text-slate-400">Inclui o peso do corpo · {fmt(corpo)} kg</p>}
      {/* Títulos das colunas uma vez só (#443), no lugar do "9 reps", "kg" e "feitas" em cada série. As reps planejadas
          ficam em cinza dentro do campo. Os campos têm nome acessível próprio: os títulos são só para o olho. */}
      {/* kg | lb (#450): o aluno troca a unidade do exercício aqui (a máquina dele pode ser em lb). A carga continua
          gravada em kg; a escolha fica no registro do dia e se repete na próxima vez. No presencial vale a chave do coach.
          Máquina de "Nível (pino)" não tem kg | lb: o número é o do pino (#473). */}
      <div className={`mb-1 grid ${colunasSerie} items-end gap-1.5 text-xs font-semibold text-slate-400 ${e.rotulo ? 'pl-3' : ''}`} data-titulos-series>
        <span aria-hidden className="text-center">Série</span>
        {iso && <span aria-hidden className="text-center">Tempo</span>}
        <span className="flex min-w-0 items-end gap-1.5">
          <span aria-hidden className="truncate">{corpo > 0 ? 'Extra' : 'Carga'}{dois && !ed ? ' por lado' : ''}</span>
          {!emNivelDoPino(e.slot) && (
            <>
              {!coach ? (
                <button
                  type="button"
                  disabled={travado}
                  data-unidade-carga={unidade}
                  aria-label={`Carga em ${unidade}. Trocar para ${unidade === 'kg' ? 'lb' : 'kg'}: ${e.slot.nome}`}
                  onClick={() => registrarUnidade(mesoId, uid, semana, treino, slot, unidade === 'kg' ? 'lb' : 'kg')}
                  className="-my-3 flex min-h-11 shrink-0 items-center rounded-lg px-1 disabled:opacity-50"
                >
                  <span className="relative grid grid-cols-2 gap-1 rounded-md bg-slate-950 p-0.5 ring-1 ring-slate-700">
                    <PilulaSeletora indice={unidade === 'kg' ? 0 : 1} raio="rounded" />
                    {(['kg', 'lb'] as const).map((x) => (
                      <span key={x} className={`relative px-1 py-0.5 text-center ${unidade === x ? 'text-white' : 'text-slate-400'}`}>{x}</span>
                    ))}
                  </span>
                </button>
              ) : (
                <span aria-hidden data-unidade-carga={unidade}>({unidade})</span>
              )}
            </>
          )}
        </span>
        <span aria-hidden className="text-center">{iso ? 'Seg.' : 'Reps'}</span>
      </div>
      {/* data-campos-serie: o "Próximo" do teclado anda só entre os campos deste exercício. */}
      <div className="space-y-2" data-campos-serie>
        {(() => {
        // Colunas do drop pendurado na série s (1-based); drop sem série (exercício sem séries) vai para o fim.
        const dropsDa = (s: number) => e.drops.flatMap((d, j) => (d.serie === s ? [e.n + j] : []))
        const soltos = e.drops.flatMap((d, j) => (d.serie >= 1 && d.serie <= e.n ? [] : [e.n + j]))
        const linha = (k: number, mini?: { rotulo: string; alvo: string; serie: number }) => {
          const repAlvo = e.reps[k]
          const dropStage = !mini && k >= e.n
          const rotuloCol = mini ? `${mini.rotulo} da S${mini.serie}` : dropStage ? `D${e.drops[k - e.n]?.etapa ?? k - e.n + 1}` : `S${k + 1}`
          const chaveDrop = `${slot}-${k + 1}`
          const temDrop = !mini && !dropStage && dropsDa(k + 1).length > 0
          const pv = (n: number) => fmt(paraUnidade(volta ? cargaVolta(n) : n, unidade))
          const fu = (n: number) => fmt(paraUnidade(n, unidade)) // número cinza na unidade da tela (#450)
          const antE = mini ? null : dropStage ? anterior?.drops[k - e.n] : anterior?.series[k]
          const antD = mini ? null : dropStage ? anterior?.dir?.drops[k - e.n] : anterior?.dir?.series[k]
          // Carga do drop: carga anotada na série × (1 − redução)^etapa, no aparelho do exercício (cada lado, se por lado).
          // Cópia antiga com carga do drop congelada (cargaSugerida) mantém a carga prescrita naquele dia.
          const drop = dropStage && e.cargaSugerida[k] == null ? e.drops[k - e.n] : undefined
          const doDrop = (v: number | null | undefined) => (drop && v != null ? cargaDoDrop(v, drop.etapa, reducoesDrop[k - e.n], e.slot.maquina) : null)
          const cargaSerie = drop && colunasKg[drop.serie - 1] != null ? colunasKg[drop.serie - 1]! : null
          const celSerie = drop && dois && cargaSerie != null ? celula(drop.serie - 1) : null
          const dropE = !drop ? null : dois ? doDrop(celSerie?.esq) : doDrop(cargaSerie != null ? Math.max(0, Math.round((cargaSerie - corpo) * 100) / 100) : null)
          const dropD = dois ? doDrop(celSerie?.dir) : null
          // Mini do Rest-pause: carga sugerida = a da série principal (sem o corpo); sem cálculo de drop nem "Confere?".
          const celPrincipal = mini && dois && colunasKg[mini.serie - 1] != null ? celula(mini.serie - 1) : null
          const cargaPrincipal = mini && colunasKg[mini.serie - 1] != null ? Math.max(0, Math.round((colunasKg[mini.serie - 1]! - corpo) * 100) / 100) : null
          const placeholderKg = mini
            ? dois ? (celPrincipal?.esq != null ? fu(celPrincipal.esq) : null) : cargaPrincipal != null ? fu(cargaPrincipal) : null
            : dropStage
            ? (dropE != null ? (dois && dropD != null && dropD !== dropE && !ed ? `${fu(dropE)}/${fu(dropD)}` : fu(dropE)) : (e.cargaSugerida[k] != null ? fu(e.cargaSugerida[k]!) : antE != null ? pv(antE) : null)) // cargaSugerida: só cópias antigas
            : antE != null
              ? dois && antD != null && antD !== antE && !ed ? `${pv(antE)}/${pv(antD)}` : pv(antE)
              : null
          const placeholderD = mini ? (celPrincipal?.dir != null ? fu(celPrincipal.dir) : null) : dropD != null ? fu(dropD) : antD != null ? pv(antD) : null
          // "Confere?": referência numérica do número cinza (a mesma que o aluno vê), para pedir confirmação de carga bem diferente.
          const refNum = (n: number | null | undefined) => (n == null ? null : volta ? cargaVolta(n) : n)
          const referenciaE = mini ? null : dropE ?? (dropStage && e.cargaSugerida[k] != null ? e.cargaSugerida[k] : refNum(antE))
          const referenciaD = mini ? null : dropD ?? refNum(antD)
          // Uma faixa colorida por método que cobre esta série (etapas do drop = Dropset).
          const cores = mini ? (['Rest-pause'] as Metodo[]) : [...new Set(partes.filter(({ p, mt }) => mt && (dropStage ? mt === 'Dropset' : seriesDoRotulo(p, e.n).includes(k + 1))).map(({ mt }) => mt!))]
          // Efeitos comuns a toda carga gravada (total já com o corpo).
          const aposGravar = (total: number | null) => {
            if (auto && total != null) gravaPc(corpo) // fixa a escolha antes da 1ª carga
            if (temDrop && total != null && dropsAbertos[chaveDrop] === undefined) vivo.current.setDropsAbertos((p) => ({ ...p, [chaveDrop]: true })) // série feita: o drop vem logo depois
            vivo.current.aoGravar(e.slot.nome, total, e.slot.slotId)
          }
          const nomeCampo = `${e.slot.nome}, ${rotuloCol}` // nome acessível dos campos da linha (#528)
          const travada = !!foco && !mini && !dropStage && ok[k] === true // com OK no foco: bloqueada até desfazer
          // OK da série (#370): o rótulo S1, S2… é o botão (checkbox de alvo ≥ 44 px). Drop não tem OK: vale o da série.
          const feita = !dropStage && ok[k] === true
          const destaque = !!foco && !mini && !dropStage && ativa === k
          const textoFeita = descansoCta ? `Série feita · descansar ${descansoCta} s` : 'Série feita'
          const ladosSeparados = destaque && dois && ed
          // −/+ só na série em destaque: carga com o degrau das setas (sem degrau, sem −/+); reps de 1 em 1.
          const botoesCarga = destaque && passo ? { nome: 'carga', rotulo: `${e.slot.nome}, ${rotuloCol}` } : undefined
          const botoesReps = destaque && !iso ? { nome: 'repetições', rotulo: `${e.slot.nome}, ${rotuloCol}`, passo: { tipo: 'fixo' as const, kg: 1 }, min: 1 } : undefined
          if (leitura && !mini && !dropStage) porSerie.current[k] = () => {
            const c = celula(k)
            const lido = (r: { current: Coletor | null }, gravado: number | null) =>
              r.current ? r.current() : { kg: gravado, mudou: false, consumir: () => {} }
            const extra = dois ? c.esq : colunasCargas[k] == null ? null : Math.max(0, Math.round((colunasCargas[k]! - corpo) * 100) / 100)
            const refs = coletasDe(k)
            const carga = lido(refs.kg, extra)
            const dir = dois && ed ? lido(refs.dir, c.dir) : undefined
            const reps = lido(refs.reps, colunasReps[k] ?? null)
            if (!carga || dir === null || !reps) return null
            return {
              valores: valoresAoConfirmar({ dois, ed: !!ed, corpo, antigo: dois ? c.antigo : null, passo, carga, dir, reps, sugE: referenciaE, sugD: referenciaD, meta: repAlvo ?? null }),
              consumir: () => { carga.consumir(); dir?.consumir(); reps.consumir() },
              aposGravar,
            }
          }
          const legendaCarga = destaque ? `${corpo > 0 ? 'extra ' : ''}${rotuloUnidade(unidade, emNivelDoPino(e.slot))}${dois && !ed ? ' por lado' : ''}` : undefined
          const rotulo = mini ? (
            <span className={`text-xs font-bold ${COR_METODO['Rest-pause'].texto}`}>{mini.rotulo}<span className="sr-only"> da S{mini.serie}</span></span>
          ) : dropStage ? (
            <span className={`text-xs ${cores[0] ? `font-bold ${COR_METODO[cores[0]].texto}` : 'text-slate-400'}`}>{rotuloCol}</span>
          ) : (
            // O mesmo botão é o OK compacto e, na série em destaque, o "Série feita" (não remonta nem perde o foco).
            <button
              type="button"
              disabled={travado}
              aria-pressed={feita}
              aria-label={`${rotuloCol} de ${e.n} feita: ${e.slot.nome}${destaque ? ` · ${textoFeita}` : ''}`}
              data-ok={foco ? true : undefined}
              data-treino-controles={destaque && descansoCta ? true : undefined}
              data-feita={foco && !mini && !dropStage ? true : undefined}
              // O toque não tira o foco do campo antes da hora: quem grava é o clique, tudo junto.
              onMouseDown={foco && !mini && !dropStage ? (ev) => ev.preventDefault() : undefined}
              className={destaque ? classesBotao(isoAtivo === k ? 'secundario' : 'primario', 'lg', `order-6 col-span-2 flex w-full items-center justify-center gap-2${isoAtivo === k ? '' : ' hover:!bg-marca-600'}`) : `flex min-h-11 items-center justify-center gap-0.5 rounded-lg text-xs font-bold ring-1 disabled:opacity-50 ${feita ? 'bg-emerald-500/20 text-emerald-200 ring-emerald-400/60' : `ring-slate-600 ${cores[0] ? COR_METODO[cores[0]].texto : 'text-slate-300'}`}`}
              // Tecla segurada não age de novo (o navegador repete o "click" do Enter).
              onKeyDown={foco ? (ev) => { if (ev.repeat && (ev.key === 'Enter' || ev.key === ' ')) ev.preventDefault() } : undefined}
              onBlur={() => { if (feitaAgora.current?.k === k) feitaAgora.current = null }} // foi a outro lugar: o próximo toque é de propósito
              onClick={(ev) => {
                // Depois de "Série feita", o mesmo botão vira o OK compacto, ainda com o foco: um segundo acionamento
                // logo em seguida (toque ou Enter/Espaço duplo) não grava de novo nem desfaz.
                const u = feitaAgora.current
                if (u?.k === k && Date.now() - u.em < 700) return
                // Desfazer (ou drop, minissérie, chave desligada): só o OK, como hoje.
                const ler = ok[k] === true || !leitura ? undefined : porSerie.current[k]
                if (ok[k] === true) vivo.current.ultimaFeita.current = 0 // desfazer é de propósito: o próximo "Série feita" vale
                if (!foco && ler && !ler()) return // lista: pergunta ou texto inválido no campo não confirma
                if ((!ler || !foco) && !destaque) { // lista: válido grava só o OK
                  feitaAgora.current = null
                  if (foco) ev.currentTarget.focus({ preventScroll: true }) // sai do campo que estiver aberto (grava)
                  return vivo.current.alternarOk(slot, e.n, ok, k)
                }
                // Vale para qualquer "Série feita" da etapa (no grupo, o próximo membro aparece sob o dedo).
                if (destaque && Date.now() - vivo.current.ultimaFeita.current! < 700) return
                const lida = ler ? ler() : { valores: {} as ValoresSerie, consumir: () => {} }
                if (!lida) { // "Confere?" ou texto inválido à vista: não confirma nem descansa
                  if (iso && isoAtivo === k) { const d = descanso(); if (d.rodando) d.alternar(d.total, d.slot!) }
                  return
                }
                let valores = lida.valores
                // Isometria contando ou pausada nesta série: "Série feita" é o "Registrar" (segundos feitos, nunca a meta).
                if (ler && iso && isoAtivo === k) {
                  const r = descanso().registrar()
                  if (!r || r.segundos < 1) return
                  valores = { ...valores, reps: r.segundos }
                }
                if (destaque) {
                  vivo.current.ultimaFeita.current = Date.now()
                  if (ev.detail) engolirRepique(ev.clientX, ev.clientY)
                }
                feitaAgora.current = destaque ? { k, em: Date.now() } : null
                lida.consumir()
                ev.currentTarget.focus({ preventScroll: true }) // o teclado fecha e o foco fica no botão, que vira o ✓
                vivo.current.alternarOk(slot, e.n, ok, k, destaque, valores)
                if (ler && valores.total !== undefined) aposGravar(valores.total)
              }}
            >
              <IcCheck className={`marca-serie shrink-0 ${destaque ? 'size-5' : `size-3.5 ${feita ? '' : 'opacity-40'}`}`} />
              <span>{destaque ? textoFeita : rotuloCol}</span>
            </button>
          )
          return (
            <div
              key={k}
              className={destaque ? 'relative grid grid-cols-2 items-start gap-2 rounded-2xl border-2 border-marca-300 bg-slate-900 p-3' : `relative grid ${colunasSerie} items-center gap-1.5 ${mini ? '' : dropStage ? 'pl-6' : e.rotulo ? 'pl-3' : ''}`}
              data-serie-linha={foco ? true : undefined}
              data-serie-ativa={destaque ? true : undefined}
              // Tocar em outra série sem OK a põe em destaque (o OK dela não conta como escolha).
              onClickCapture={foco && !mini && !dropStage && !feita && !destaque ? (ev) => { if (!(ev.target as Element).closest('[data-ok]')) vivo.current.escolher({ slot, serie: k }) } : undefined}
            >
              {destaque && (
                <p className="entra-conteudo order-1 col-span-2 flex items-baseline justify-between gap-2 pl-1 tabular-nums">
                  <span className="text-base font-bold text-slate-100">Série {k + 1} de {e.n}</span>
                  <span className="text-xs text-slate-400">meta: {repAlvo} {iso ? 's' : 'reps'}</span>
                </p>
              )}
              {!destaque && !mini && cores.length > 0 && (
                <span aria-hidden className="absolute inset-y-0 left-0 flex gap-0.5">
                  {cores.map((c) => (
                    <span key={c} className={`w-1 rounded-full ${COR_METODO[c].faixa}`} />
                  ))}
                </span>
              )}
              {rotulo}
              {iso && !mini ? (
                // Isometria: o cronômetro da série (alvo · ícone) fica na 2ª coluna, ao lado do OK (alvo de toque ≥ 44 px).
                // Ícone de relógio = iniciar a série (o mesmo do selo "isométrico"); pausa/play = série ativa. Descanso fica no botão "Descanso".
                <button
                  type="button"
                  disabled={travado || travada}
                  aria-label={`${isoAtivo === k ? (isoRodando ? 'Pausar' : 'Continuar') : 'Iniciar'} isometria: ${e.slot.nome}, ${dropStage ? rotuloCol : `${rotuloCol} de ${e.n}`}, alvo ${repAlvo} s`}
                  aria-pressed={isoAtivo === k}
                  className={`flex items-center justify-center rounded-lg px-1 font-bold ring-1 ${travada ? '' : 'disabled:opacity-50'} ${destaque ? 'order-2 col-span-2 min-h-28 flex-col gap-1 text-sm' : 'min-h-11 gap-0.5 text-xs'} ${isoAtivo === k && !destaque ? 'bg-slate-100 text-slate-900 ring-slate-100' : 'text-slate-100 ring-slate-600'}`}
                  onClick={() => descanso().alternar(repAlvo, chaveIso(k))}
                >
                  {destaque && isoAtivo === k && isoContagem
                    ? <ContagemGrande contagem={isoContagem} />
                    : <span className={`whitespace-nowrap ${destaque ? 'font-display text-5xl tabular-nums' : `font-normal ${isoAtivo === k ? '' : 'text-slate-400'}`}`}>{repAlvo} s</span>}
                  <span className="flex items-center gap-1">
                    {isoAtivo === k ? (isoRodando ? <IcPausa className="entra-icone size-4 shrink-0" /> : <IcPlay className="entra-icone size-4 shrink-0" />) : <IcRelogio className="size-4 shrink-0" />}
                    {destaque && (isoAtivo === k ? (isoRodando ? 'Pausar' : 'Continuar') : 'Iniciar')}
                  </span>
                </button>
              ) : iso ? <span aria-hidden /> : null}
              {dois ? (
                <CampoLados
                  rotulo={nomeCampo}
                  className={destaque ? `order-3 min-w-0 [&_input]:!min-h-14 [&_input]:!text-3xl${ladosSeparados ? ' col-span-2' : ''}` : 'min-w-0'}
                  botoes={botoesCarga}
                  legenda={legendaCarga}
                  feita={travada}
                  semSetas={!!foco && !mini && !dropStage}
                  coleta={leitura && !mini && !dropStage ? coletasDe(k).kg : undefined}
                  coletaDir={leitura && !mini && !dropStage ? coletasDe(k).dir : undefined}
                  unidade={unidade}
                  passo={passo}
                  proximo
                  disabled={travado}
                  cel={celula(k)}
                  ed={!!ed}
                  placeholder={placeholderKg}
                  placeholderD={placeholderD}
                  baseSetas={mini ? celPrincipal?.esq ?? null : null}
                  baseSetasD={mini ? celPrincipal?.dir ?? null : null}
                  referencia={referenciaE}
                  referenciaD={referenciaD}
                  aoConferir={aoConferir}
                  onGravar={(esq, dir) => {
                    registrarCargaLados(mesoId, uid, semana, treino, e.slot.slotId, k, esq, dir, corpo, vivo.current.aparelho)
                    aposGravar(esq == null || dir == null ? null : Math.round((esq + dir + corpo) * 100) / 100)
                  }}
                />
              ) : (
                <LoadInput
                  className={destaque ? 'order-3 w-full min-w-0 [&_input]:!min-h-14 [&_input]:!text-3xl' : 'w-full min-w-0 max-w-28'}
                  botoes={botoesCarga}
                  legenda={legendaCarga}
                  feita={travada}
                  semSetas={!!foco && !mini && !dropStage}
                  coleta={leitura && !mini && !dropStage ? coletasDe(k).kg : undefined}
                  unidade={unidade}
                  passo={passo}
                  proximo
                  disabled={travado}
                  ariaLabel={mini ? `Carga da ${rotuloCol}: ${e.slot.nome}` : `${nomeCampo}, carga${corpo > 0 ? ' extra' : ''} em ${rotuloUnidade(unidade, emNivelDoPino(e.slot))}`}
                  valor={colunasCargas[k] != null ? Math.max(0, Math.round((colunasCargas[k]! - corpo) * 100) / 100) : null}
                  placeholder={placeholderKg}
                  baseSetas={mini ? cargaPrincipal : null}
                  referencia={referenciaE}
                  aoConferir={aoConferir}
                  onSalvar={(v) => {
                    const total = v == null ? null : Math.round((v + corpo) * 100) / 100
                    registrarCarga(mesoId, uid, semana, treino, e.slot.slotId, k, total, vivo.current.aparelho)
                    aposGravar(total)
                  }}
                />
              )}
              <LoadInput
                className={destaque ? `order-4 w-full min-w-0 [&_input]:!min-h-14 [&_input]:!text-3xl${ladosSeparados ? ' col-span-2' : ''}` : 'w-full min-w-0'}
                botoes={botoesReps}
                feita={travada}
                coleta={leitura && !mini && !dropStage ? coletasDe(k).reps : undefined}
                legenda={destaque ? (iso ? 'segundos' : 'reps') : undefined}
                proximo
                disabled={travado}
                ariaLabel={`${e.slot.nome}, ${rotuloCol}, ${iso ? 'segundos feitos' : 'repetições feitas'}`}
                valor={colunasReps[k] ?? null}
                placeholder={mini ? alvoMini(mini.alvo) : repAlvo}
                onSalvar={(v) => { registrarReps(mesoId, uid, semana, treino, e.slot.slotId, k, v) }}
              />
            </div>
          )
        }
        return (
          <>
            {Array.from({ length: e.n }, (_, k) => {
              const cols = dropsDa(k + 1)
              const chave = `${slot}-${k + 1}`
              const aberto = dropsAbertos[chave] ?? (jaAtivas.current.has(k) || cols.some((c) => colunasCargas[c] != null || colunasReps[c] != null))
              return (
                <Fragment key={k}>
                  {linha(k)}
                  {!iso && k === e.n - 1 && colunasCargas[k] != null && (
                    <PerguntaRir mesoId={mesoId} uid={uid} semana={semana} treino={treino} slotId={slot} coluna={k} valor={rir} disabled={travado} />
                  )}
                  {cols.length > 0 && (
                    <button
                      type="button"
                      aria-expanded={aberto}
                      onClick={() => vivo.current.setDropsAbertos((p) => ({ ...p, [chave]: !aberto }))}
                      className={`ml-6 flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-bold ring-1 ${COR_METODO.Dropset.selo}`}
                    >
                      <IconeMetodo metodo="Dropset" tamanho={16} />
                      Drop da S{k + 1} · {cols.length} {cols.length === 1 ? 'etapa' : 'etapas'}
                      <IcVoltar className={`size-4 transition-transform ${aberto ? 'rotate-90' : '-rotate-90'}`} />
                    </button>
                  )}
                  {cols.length > 0 && <Painel aberto={aberto} className="space-y-2">{aberto && cols.map((c) => linha(c))}</Painel>}
                  {partesMetodo.filter((p) => p.serie === k + 1).map((p) => {
                    const chaveP = `${p.metodo}-${p.serie}`
                    const aberta = partesAbertas[chaveP] ?? (jaAtivas.current.has(k) || p.passos.some((x) => x.tipo === 'esforco' && x.coluna != null && (colunasCargas[x.coluna] != null || colunasReps[x.coluna] != null)))
                    return <PartesDaSerie key={chaveP} partes={p} linha={linha} aberto={aberta} alternar={() => setPartesAbertas((a) => ({ ...a, [chaveP]: !aberta }))} />
                  })}
                </Fragment>
              )
            })}
            {soltos.map((c) => linha(c))}
          </>
        )
        })()}
      </div>
      {foco && (botoesDescanso || agora) && (
        <div className="mt-3 flex flex-wrap gap-1.5 [&>button]:flex-1 [&>button[aria-label=Reiniciar]]:flex-none" data-treino-controles={botoesDescanso && !descansoCta ? true : undefined}>
          {botoesDescanso}
          {agora && (
            <Botao onClick={(ev) => {
              const alvo = ev.currentTarget.closest('main')?.querySelector<HTMLElement>(`[data-slot="${CSS.escape(agora.slot)}"] [data-treino-nome]`)
              alvo?.setAttribute('tabindex', '-1')
              alvo?.scrollIntoView({ block: 'center', behavior: 'instant' })
              alvo?.focus({ preventScroll: true })
            }}>{agora.texto}</Botao>
          )}
        </div>
      )}
      {/* Anotação no fim do cartão (#443): é o que menos se usa durante a série. */}
      <Nota key={notaTexto} uid={uid} nome={e.slot.nome.trim()} texto={notaTexto} em={notaEm} outras={notaOutras} sessao={{ treino, semana, mesoId }} aoEditar={setAnotando} atalho={foco} />
      {foco && (
        <div data-atalho className="mt-2 [&>button]:w-full [&>button]:justify-center [&>button]:whitespace-nowrap [&>button]:!px-2">
          <RelatarDor uid={uid} exercicio={e.slot.nome.trim()} sessao={{ mesoId, semana, treino }} slots={{ [e.slot.nome.trim()]: e.slot.slotId }} />
        </div>
      )}
      {foco && (
        <div data-atalho className="mt-2 [&>button]:w-full">
          <FolhaMais nome={e.slot.nome.trim()}>
            {!maquinaOculta && <LinhaMaquina maquina={e.slot.maquina} />}
            <MecanicaMetodos itens={mecanicas} />
            {demo && <Demonstracao nome={e.slot.nome.trim()} fonte={demo} />}
            <LinhaPesoCorpo ligado={corpo > 0} corpo={corpo} pesoKg={pesoKg} frac={frac} vemLigado={auto || (corpo > 0 && corpoEhCarga(e.slot.nome))} desabilitada={trocandoPc || travado} alternar={alternarPc} />
            {dois && !ladosDiferentes(colunasCargas.map((_, k) => celula(k))) && (
              <div><BotaoLadosDiferentes aberto={edAberto} onAlternar={() => vivo.current.setEdAberto((p) => ({ ...p, [slot]: !p[slot] }))} /></div>
            )}
            <Botao className="flex w-full items-center justify-center gap-2" onClick={() => descanso().alternarSom()}>
              {som ? <IcSino className="size-5" /> : <IcSinoMudo className="size-5" />} Som do cronômetro: {som ? 'ligado' : 'desligado'}
            </Botao>
          </FolhaMais>
        </div>
      )}
    </m.div>
  )
}, iguais)

// Séries com algo anotado (carga, reps ou lado) que "Cancelar treino" apaga.
const seriesAnotadas = (r: RegistroDoc | undefined) =>
  new Set((['cargas', 'reps', 'lados'] as const).flatMap((mapa) =>
    Object.entries(r?.[mapa] ?? {}).flatMap(([slot, cols]) => Object.keys(cols ?? {}).map((k) => `${slot}.${k}`)),
  )).size

function ConfirmarCancelar({ series, cancelar, fechar }: { series: number; cancelar: () => void; fechar: () => void }) {
  return (
    <Modal rotulo="Cancelar treino?" aoFechar={fechar}>
      <h2 className="text-lg font-bold">Cancelar treino?</h2>
      <p className="mt-2 text-sm text-slate-300">
        {series ? `O tempo zera e ${series === 1 ? '1 série anotada é apagada' : `${series} séries anotadas são apagadas`}.` : 'O tempo zera.'}
      </p>
      <p className="mt-1 text-xs text-slate-400">Não dá para desfazer.</p>
      <div className="mt-5 flex flex-col gap-2">
        <Botao autoFocus onClick={fechar}>Continuar treino</Botao>
        <Botao tipo="perigo" onClick={cancelar}>Sim, cancelar treino</Botao>
      </div>
    </Modal>
  )
}

// Registra o treino iniciado (e não concluído) para a bolha flutuante; remove ao concluir, cancelar ou desmontar.
function RegistroAndamento({ ativo, uid, nome, rota, fimEm, pausadoRestante, total, iso, exata }: Andamento & { ativo: boolean }) {
  useEffect(() => {
    if (ativo) registrarAndamento({ uid, nome, rota, fimEm, pausadoRestante, total, iso, exata })
  }, [ativo, uid, nome, rota, fimEm, pausadoRestante, total, iso, exata])
  useEffect(() => (ativo ? () => removerAndamento(uid) : undefined), [ativo, uid])
  return null
}

export default function Treino({ uid, mesoId, semana, treino, base = '', coach }: { uid: string; mesoId: string; semana: number; treino: number; base?: string; coach?: boolean }) {
  const { dados: dadosBrutos, carregando } = useDoc<MesoSalvo>(doc(db, 'mesos', mesoId))
  const dados = useMemo(() => (dadosBrutos && mesoDocUsavel(dadosBrutos) ? dadosBrutos : null), [dadosBrutos]) // doc malformado = treino não encontrado
  const { dados: docsRegistros, pendente, carregando: carregandoReg, cache: cacheReg } = useLista<RegistroFlag>(
    query(collection(db, 'registros'), where('alunoId', '==', uid), where('mesoId', '==', mesoId)),
  )
  const { dados: notas } = useDoc<NotasDoc>(doc(db, 'notas', uid))
  const demos = useDemos() // demonstrações dos exercícios (uma leitura por abertura do app)
  // Vídeos privados deste aluno (#253): uma consulta só para o treino inteiro; cada cartão recebe o resumo do seu exercício.
  const midias = useLista<DocMidia>(useMemo(() => (VIDEOS_PRIVADOS ? query(collection(db, 'midias'), where('alunoId', '==', uid)) : null), [uid]))
  const videosPorEx = useMemo(() => (VIDEOS_PRIVADOS ? (ORIENTACAO_POR_CICLO ? resumoPorCiclo(midias.dados, mesoId) : resumoPorExercicio(midias.dados)) : null), ORIENTACAO_POR_CICLO ? [midias.dados, mesoId] : [midias.dados])
  // Presencial: sempre à lista do aluno (a pilha mistura alunos do grupo). Aluno: à tela de onde veio (Início ou Treino).
  // A lista volta na semana deste treino, não na padrão (semanaVista.ts).
  // Grava ao abrir (cobre o voltar do sistema/gesto) e de novo no Voltar (treino longo não deixa a lembrança vencer).
  const sair = () => {
    lembrarSemana(uid, mesoId, semana)
    if (coach) ir(base)
    else voltar('/treino')
  }
  useEffect(() => { lembrarSemana(uid, mesoId, semana) }, [uid, mesoId, semana])
  const [pcLocal, setPcLocal] = useState<Record<string, number>>({}) // vale até o Firestore confirmar
  const { dados: perfil } = useDoc<Usuario>(doc(db, 'usuarios', uid))
  // Tela compartilhada com o presencial (ver voz.ts). A calculadora fica só com o coach.
  const nomeAluno = perfil?.nome ?? ''
  const voz = useMemo<Voz>(() => ({ coach: !!coach, nome: nomeAluno }), [coach, nomeAluno])
  const t = textosVoz(voz)
  // Carga sugerida pelas repetições (RM): escolha de quem está usando (aluno, ou o coach no presencial). Sem escolha = pergunta 1x.
  const eu = useUsuarioAtual()
  // Envio de vídeo largado no meio por quem está usando (aluno ou coach): volta como "parado" para retomar.
  const euUid = eu.user?.uid
  useEffect(() => {
    if (VIDEOS_PRIVADOS && euUid) void envioPendentes(euUid)
  }, [euUid])
  const estimarRm = eu.perfil?.estimativaRm === true
  // kg ou lb da tela por exercício (#450). Coach: a chave "Ver cargas em lb" (vale para todos). Aluno: a escolha de hoje
  // no exercício; sem ela, a última que ele escolheu neste meso; sem nenhuma, kg.
  const unidadeCoach: Unidade = eu.perfil?.cargasEmLb === true ? 'lb' : 'kg'
  // Máquina de "Nível (pino)": sempre o número do pino, sem converter (#473).
  const unidadeDe = (s: Slot): Unidade => unidadeNoExercicio(coach ? unidadeCoach : unidadeDoExercicio(docsRegistros, s.slotId, semana, treino), s)
  const perguntarRm = !!eu.user && !!eu.perfil && eu.perfil.estimativaRm === undefined && !navigator.webdriver // e2e não abre pop-up
  const an = useAnamnese(uid)
  const orient = useOrientacoes(uid) // presencial também: o coach vê e usa a Físio do aluno
  const orientacoes = orient.dados
  const [fisioId, setFisioId] = useState<string | null>(null) // só o id: a orientação é lida da lista a cada render (recolher/sinal chegam sem recarregar)
  const pedirAnamnese = !coach && an.travar // coach/presencial nunca trava
  const rotaTreino = `${base}/treino/${mesoId}/${semana}/${treino}`
  const emFoco = TREINO_2027 && !coach // redesenho 2027: só o layout do aluno; o presencial continua na lista
  // +15/+30 (#594): só o aluno, com a chave ligada; a sessão impede agir no descanso de outra semana com o mesmo slot.
  const sessaoExtra = TREINO_2027 && !coach ? `${mesoId}|${semana}|${treino}` : undefined
  const cumpriu = useRef<(chave: string, segundos: number) => void>(undefined)
  const descanso = useDescanso({ alunoId: uid, nome: perfil?.nome?.trim().split(/\s+/)[0], rota: rotaTreino, sessao: sessaoExtra, aoCumprirIsometria: emFoco ? (c, s) => cumpriu.current?.(c, s) : undefined })
  const ultimaFeita = useRef(0)
  const aposSair = useRef(false) // Pular: trazer a próxima série quando a barra do descanso terminar de sair
  const porSerie = useRef<Record<string, Record<number, LeSerie>>>({})
  const descansoDaSerie = useRef<DescansoDaSerie | null>(null) // o "Série feita" que começou o descanso em curso
  const avancar = useRef(false) // a próxima série entrou em destaque: trazer para a vista, se preciso
  const [isoFeita, setIsoFeita] = useState<{ slot: string } | null>(null) // retorno curto da isometria cumprida
  useEffect(() => {
    if (!isoFeita) return
    const id = setTimeout(() => setIsoFeita(null), 4000)
    return () => clearTimeout(id)
  }, [isoFeita])
  const [relogioNoTopo, setRelogioNoTopo] = useState<HTMLElement | null>(null)
  const semInternet = useSemInternet()
  const [explicar, setExplicar] = useState<{ metodo: Metodo; texto?: string } | null>(null)
  // Chavinha do drop de cada série (`${slotId}-${serie}`). Sem escolha: aberto se o drop já tem algo anotado.
  const [edAberto, setEdAberto] = useState<Record<string, boolean>>({}) // "lados diferentes" aberto, por exercício
  const [dropsAbertos, setDropsAbertos] = useState<Record<string, boolean>>({})
  // Exercícios concluídos que a pessoa reabriu (#370), por `${mesoId}|${semana}-${treino}|${slotId}`: só neste aparelho
  // e neste aluno (o presencial em grupo tem um Treino por aluno).
  const [reabertos, setReabertos] = useState<Record<string, boolean>>({})
  const [escolha, setEscolha] = useState<SerieDaVez | null>(null) // treino em foco: série tocada
  const [inicioLocal, setInicioLocal] = useState<number | null>(null) // hora do toque, até o servidor confirmar
  const jaIniciou = useRef(false)
  // Festa no recorde: só leitura do histórico inteiro do aluno.
  const quieto = useReducedMotion()
  // Histórico inteiro só depois que a tela entrou: carregar e calcular tudo durante o deslize travava a abertura no iPhone.
  const depois = useDepoisDaEntrada()
  const qTodos = useMemo(() => (depois ? query(collection(db, 'registros'), where('alunoId', '==', uid)) : null), [uid, depois])
  const qMesos = useMemo(() => (depois ? query(collection(db, 'mesos'), where('alunoId', '==', uid)) : null), [uid, depois])
  const { dados: todosRegistros } = useLista<RegistroEvolucao>(qTodos)
  const { dados: todosMesos } = useLista<MesoSalvo>(qMesos)
  // Histórico e fonte anterior dependem só das OUTRAS sessões: anotar carga hoje não os refaz (#237: recalcular o
  // histórico inteiro a cada carga custava ~30 ms por anotação em CPU lenta e crescia com cada treino salvo).
  // useLista mantém o mesmo objeto dos documentos que não mudaram; mesmaLista devolve a lista anterior se nada mudou.
  const outrosRegistros = useMesmaLista(todosRegistros.filter((r) => !(r.mesoId === mesoId && r.semana === semana && r.treino === treino)))
  const historico = useMemo(
    () => historicoExercicios(todosMesos.flatMap((x) => { const meso = docParaMesoSeguro(x); return meso ? [{ id: x.id, meso, nome: x.nome }] : [] }), outrosRegistros),
    [todosMesos, outrosRegistros],
  )
  // Meso anterior do aluno (maior início antes do atual), já convertido, para a sugestão da 1ª semana de um ciclo novo.
  const fonteAnterior = useMemo((): Fonte | null => (dados ? mesoAnterior(mesoId, dados.inicio, todosMesos, outrosRegistros)?.fonte ?? null : null), [dados, todosMesos, outrosRegistros, mesoId])
  // Modelo pessoal de RM por exercício (curva do próprio aluno; só com a chave ligada). Fica em memória: roda por mudança de dados, não por toque.
  const modelosRm = useMemo(() => {
    if (!dados || !estimarRm) return null
    return modelosPorExercicio(fonteDe(docParaMeso(dados), docsRegistros), { semana, treino }, fonteAnterior)
  }, [dados, docsRegistros, estimarRm, fonteAnterior, semana, treino])
  const festejados = useRef(new Set<string>())
  const [festa, setFesta] = useState<Festa | null>(null)
  const fecharFesta = useCallback(() => setFesta(null), [])
  const [verResumo, setVerResumo] = useState(false)
  // A tela do treino fica montada (escondida) sob o resumo: vídeo ou áudio que estava tocando nela para ao abrir o resumo.
  const paginaTreino = useRef<HTMLDivElement>(null)
  // Depois de "Série feita": dois quadros, para a base já ter sido medida (scroll-padding). `nearest` não rola se já
  // está à vista, e não mexe no foco nem abre o teclado.
  const trazerSerie = () => requestAnimationFrame(() => requestAnimationFrame(() =>
    paginaTreino.current?.querySelector('[data-etapa]:not([hidden]) [data-serie-ativa]')?.scrollIntoView({ block: 'nearest', behavior: quieto ? 'auto' : 'smooth' })))
  useEffect(() => {
    if (!avancar.current) return
    avancar.current = false
    trazerSerie()
  }, [docsRegistros]) // eslint-disable-line react-hooks/exhaustive-deps
  // Registrar bloqueado: a série com o aviso vem para a vista, mesmo estando noutra etapa (EtapasTreino `mostrar`).
  const [aMostrar, setAMostrar] = useState<{ slot: string }>()
  useEffect(() => {
    if (aMostrar) requestAnimationFrame(() => requestAnimationFrame(() =>
      paginaTreino.current?.querySelector(`[data-slot="${CSS.escape(aMostrar.slot)}"] [data-serie-ativa]`)?.scrollIntoView({ block: 'nearest' })))
  }, [aMostrar])
  useEffect(() => {
    if (verResumo) paginaTreino.current?.querySelectorAll<HTMLMediaElement>('video, audio').forEach((v) => v.pause())
  }, [verResumo])
  // Toque no aviso do check-in ('?checkin=1'): abre o resumo (onde está o check-in) e limpa o endereço.
  const checkinAviso = useConsulta().get('checkin') === '1'
  const [forcarCheckin, setForcarCheckin] = useState(0) // nº de toques no aviso: cada um remonta o check-in (desfaz um "Pular" na tela aberta)
  useEffect(() => {
    if (!checkinAviso || carregandoReg) return
    const concluido = docsRegistros.some((r) => r.semana === semana && r.treino === treino && r.realizado)
    // Só do cache (ex.: concluiu em outro aparelho): espera o servidor antes de desistir do link.
    if (!concluido && cacheReg) return
    if (concluido) {
      setForcarCheckin((n) => n + 1)
      setVerResumo(true)
    }
    trocarRota(location.hash.slice(1).split('?')[0])
  }, [checkinAviso, carregandoReg, cacheReg, docsRegistros, semana, treino])
  const [fimLocal, setFimLocal] = useState<number | null>(null) // hora do "Concluir", até o servidor confirmar
  const [confirmarCancelar, setConfirmarCancelar] = useState(false) // confirmação do próprio app (não o confirm() do navegador)
  const [confirmarFim, setConfirmarFim] = useState(false) // 2º toque no "Concluir": aluno pediu, concluía sem querer
  const historicoResumo = useMemo(
    () => (verResumo ? historicoExercicios(todosMesos.flatMap((x) => { const meso = docParaMesoSeguro(x); return meso ? [{ id: x.id, meso, nome: x.nome }] : [] }), todosRegistros) : null),
    [verResumo, todosMesos, todosRegistros],
  )
  // Plano do dia: só refaz quando muda o que o define (agenda, cópia da prescrição), não a cada carga anotada.
  // Assim a sessão e cada exercício mantêm o mesmo objeto e os cartões que não mudaram não redesenham (#237).
  const diaHoje = diaSP(Date.now())
  const anteriores = (dados as { prescricoesAnteriores?: Record<string, unknown> } | null)?.prescricoesAnteriores
  const chavePlano = docsRegistros.map((r) => assinaturaPlano(r, anteriores)).join('\n')
  const valido = Number.isInteger(semana) && semana >= 1 && Number.isInteger(treino) && treino >= 1 // NaN faria prescreverSessao lançar
  const dia = useMemo(() => {
    if (!dados) return null
    const hoje = new Date()
    const plano = comVolta(docParaMeso(dados), docsRegistros, hoje) // sem as cópias registradas
    const meso = comPrescricoesRegistradas(plano, docsRegistros)
    const sessao = valido ? prescreverSessao(meso, semana, treino) : null
    const escopoPol = sessao && escopoPolimento(sessao)
    const normal = sessao && escopoPol ? prescricaoNormal(plano, semana, treino) : null
    return { plano, meso, sessao, escopoPol, normal, volta: semanaDeVolta(meso, docsRegistros, hoje, semana) }
  }, [dados, chavePlano, diaHoje, valido, semana, treino]) // eslint-disable-line react-hooks/exhaustive-deps
  const vivo = useRef<Vivo>(null!)

  const naoEncontrado = (
    <Centro>
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-lg font-semibold">{semInternet ? TEXTO_SEM_INTERNET : 'Treino não encontrado.'}</p>
        <Botao tipo="fantasma" onClick={sair}>Voltar</Botao>
      </div>
    </Centro>
  )
  if (carregando || carregandoReg || (!coach && an.carregando)) return <Centro>Carregando…</Centro> // registros também: senão treino já iniciado aparece como "Iniciar treino"
  if (!dados || !(Number.isInteger(semana) && semana >= 1 && Number.isInteger(treino) && treino >= 1)) return naoEncontrado // NaN faria prescreverSessao lançar

  const hoje = new Date()
  if (!coach && semanaAtual(docParaMeso(dados), hoje).estado === 'antes')
    return (
      <Centro>
        <p className="text-slate-300">Este ciclo ainda não começou.</p>
        <Botao tipo="fantasma" onClick={sair}>Voltar</Botao>
      </Centro>
    )
  if (!dia?.sessao) return naoEncontrado
  const { meso, sessao, escopoPol, normal, volta } = dia // volta: e a carga anterior (número cinza) também
  // Polimento: aviso no topo quando é o dia (ou a semana) inteiro; o card de cada exercício diz o que muda.
  const resumoPol = escopoPol === 'dia' ? resumoPolimento(sessao, normal) : ''

  const cargas = docsParaRegistros(docsRegistros, meso) // totais normalizados (ver normalizarCargas)
  const series = seriesDe(docsRegistros) // registro bruto: máquina por série (#533)
  const dicas = lerDicasCarga(dados.dicasCarga) // dicas de carga do coach (#425), só texto
  const repsFeitas = docsParaRegistrosReps(docsRegistros)
  const rirFeito = docsParaRegistrosRir(docsRegistros) // repetições que sobraram (0..3) por série
  const ladosFeitos = docsParaLados(docsRegistros) // lado esquerdo (formato novo de 2 lados)
  const chave = `${semana}-${treino}`
  const cs = cargas[chave] ?? {}
  const csKg = soKg(series[chave], cs) // o que pode virar sugestão (#533); o campo continua mostrando `cs`
  const rs = repsFeitas[chave] ?? {}
  const docAtual = docsRegistros.find((r) => r.semana === semana && r.treino === treino)
  const maquinaOculta = maquinaDesconhecida(meso, semana, treino, docAtual)
  const ciclo = semanaAtual(meso, hoje)
  const foco = volta || maquinaOculta || docAtual?.realizado || ciclo.estado === 'depois' || semana < ciclo.semana
    ? null : lerFoco(dados.focosCarga, semana)
  const pcs = lerPc(docAtual?.pc)
  const cargasCruas = docParaCargas(docAtual?.cargas) // o que está gravado de fato (para decidir o que gravar)
  const okDia = docParaOk(docAtual?.ok) // séries confirmadas hoje (#370)
  const chaveReaberto = (slot: string) => `${mesoId}|${chave}|${slot}`
  // Confirmar a última série recolhe o cartão, mesmo que ele tenha sido reaberto antes.
  const recolherAoConcluir = (slot: string) => setReabertos(({ [chaveReaberto(slot)]: _, ...resto }) => resto)
  const pcsPorRegistro = Object.fromEntries(docsRegistros.map((r) => [`${r.semana}-${r.treino}`, lerPc(r.pc)]))
  // Pop-up da carga sugerida por RM: só na 1ª vez em que ela traria algo (ajustada às reps de hoje, corrigida ou do ciclo anterior).
  const sugereRm = perguntarRm && sessao.exercicios.some((e) => {
    if (e.polimento != null) return false
    const r = cargaAnterior(meso, cargas, semana, treino, e.pos, pcsPorRegistro, ladosFeitos, repsFeitas, { anterior: fonteAnterior, series })
    return !!r && (r.estimada || !!r.origem.anterior)
  })
  const aparelho = acompanharMaquinas(meso, semana, treino, docAtual) // aluno e presencial, mesma gravação
  const abreEm = coach ? null : semanaAbreEm(meso, hoje, semana) // semana futura: o aluno só vê o treino
  const iniciou = () => {
    if (abreEm || inicioMs != null || jaIniciou.current) return // início pendente offline lê null: não conta, senão o botão fica morto depois de recarregar
    jaIniciou.current = true
    const t = Date.now()
    setInicioLocal(t)
    marcarTreino(t) // treino em andamento neste aparelho conta como uso (inatividade)
    avisarCoach('iniciou', { treino, semana, mesoId }) // o Worker ignora quando quem inicia é o coach (presencial)
    esquecerConvite() // a Início pergunta de novo e o Worker responde "treinando"
    // Reaproveita a cópia gravada só se for válida; a defeituosa (sem séries) é refeita, e nunca se grava uma vazia.
    const copiaGravada = lerPrescricaoRegistrada(docAtual?.prescricaoRegistrada) ? docAtual?.prescricaoRegistrada : undefined
    marcarInicio(mesoId, uid, semana, treino, copiaGravada ?? (copiaVazia({ sessao }) ? undefined : JSON.stringify({ versao: 1, sessao, metodos: metodosDaSessao(meso, semana, treino) })))
  }
  // Sem "Desfazer": as regras só aceitam inicioEm com a hora do servidor, então o início apagado não pode voltar.
  const cancelar = () => {
    setConfirmarCancelar(false)
    cancelarTreino(mesoId, semana, treino, docAtual)
    if (emFoco) esquecerEtapa(`${uid}|${mesoId}|${chave}`)
    limparTreino()
    setInicioLocal(null)
    setFimLocal(null)
    setPcLocal({})
    jaIniciou.current = false
    descanso.parar()
  }
  const vermelho = acimaDoLimite(sessao.tempoMin, meso.tempoLimiteMin)
  const realizado = docsRegistros.some((r) => r.semana === semana && r.treino === treino && r.realizado)
  const ms = (t: unknown) => (t as { toMillis?: () => number } | null | undefined)?.toMillis?.() ?? null
  const inicioMs = ms(docAtual?.inicioEm) ?? inicioLocal
  const fimMs = fimDaSessao(inicioMs, ms(docAtual?.realizadoEm)) ?? fimLocal
  // Check-in do treino (01/12/2026): no começo e, se ainda faltar, lembrete quando 80% das séries já estão anotadas.
  const dadosCheckin = { uid, sessao: { mesoId, semana, treino }, exercicios: [...new Set(sessao.exercicios.map((e) => e.slot.nome.trim()))], slots: Object.fromEntries(sessao.exercicios.map((e) => [e.slot.nome.trim(), e.slot.slotId])) }
  const totalSeries = sessao.exercicios.reduce((t, e) => t + e.n, 0)
  const quaseFim = totalSeries > 0 && seriesAnotadas(docAtual) >= Math.ceil(totalSeries * 0.8)
  const comecou = inicioMs != null || docAtual?.inicioEm !== undefined || fimMs != null // início pendente offline (null) também conta; fimMs é só o fim desta sessão (fim sem início, da planilha, não conta)
  const travado = !coach && !comecou && !realizado // aluno só anota depois de "Iniciar treino" (treino concluído continua editável)
  if (!coach && !comecou && !realizado && travadoAgenda(meso, docsRegistros, hoje, semana, treino) && ms(docAtual?.realizadoEm) == null) { // já tem fim salvo ("Desfazer" numa semana antiga): não tranca
    return (
      <Centro>
        <div className="flex flex-col items-center gap-3 text-center">
          <IcCadeado className="size-10 text-slate-400" />
          <p className="text-lg font-semibold">Semana {semana} já passou.</p>
          <Botao tipo="fantasma" onClick={sair}>Voltar</Botao>
        </div>
      </Centro>
    )
  }
  const abrirResumo = () => {
    setVerResumo(true)
    window.scrollTo(0, 0)
  }

  // Peso do corpo de um exercício (render e "Concluir"). Automático só em slot sem carga e sem escolha explícita: o histórico nunca muda.
  const estadoCorpo = (e: (typeof sessao.exercicios)[number]) => {
    const slot = e.slot.slotId
    const explicito = slot in pcLocal || slot in pcs
    const auto = !explicito && !(cs[slot] ?? []).some((c) => c != null) && corpoEhCarga(e.slot.nome) && !!perfil?.pesoKg
    const corpo = explicito ? (pcLocal[slot] ?? (pcs[slot] || 0)) : auto ? Math.round(perfil!.pesoKg! * fracaoPC(e.slot.nome) * 10) / 10 : 0
    return { auto, corpo }
  }
  const concluir = () => {
    for (const e of sessao.exercicios) {
      const { corpo } = estadoCorpo(e)
      if (!(corpo > 0)) continue
      const slot = e.slot.slotId
      if (!(slot in pcs)) registrarPc(mesoId, uid, semana, treino, slot, corpo)
      // Crua: série vazia só com reps feitas (que a leitura já conta como corpo) também é gravada.
      for (const { coluna, kg } of preencherCorpo(cargasCruas[slot] ?? [], e.n, corpo))
        if (doisLados(e.slot)) registrarCargaLados(mesoId, uid, semana, treino, slot, coluna, 0, 0, corpo, aparelho) // 0 | 0 + corpo: ganha `lados`, não vira "anotado antes"
        else registrarCarga(mesoId, uid, semana, treino, slot, coluna, kg, aparelho)
    }
    limparTreino()
    avisarCoach('concluiu', { treino, semana, mesoId }) // o Worker ignora quando quem conclui é o coach (presencial)
    marcarRealizado(mesoId, uid, semana, treino, true, fimMs != null) // fim real desta sessão (inclusive offline, pendente) é mantido; fim de fora (planilha/antigo) é trocado por agora
    setFimLocal(Date.now())
    setConfirmarFim(false)
    abrirResumo()
  }
  // Desfazer logo depois de concluir (até 3 h do início): o treino volta a correr do início original, sem perder o tempo.
  // Treino antigo ou sem início (planilha) segue como antes: mantém a hora do fim e o relógio parado.
  const desfazer = () => {
    if (inicioMs != null && Date.now() - inicioMs < TETO_TREINO_MS) {
      reabrirTreino(mesoId, uid, semana, treino)
      marcarTreino(inicioMs)
      setFimLocal(null)
    } else marcarRealizado(mesoId, uid, semana, treino, false)
  }

  // Exercícios do mesmo grupo de método ficam juntos (só a ordem de exibição muda).
  const grupoDe = (pos: number) => {
    const l = metodosDaSessao(meso, semana, treino).find((x) => x.ativo && x.exercicio === pos && x.grupo != null && METODOS_SEQUENCIA.test(x.metodo))
    return l ? `${l.metodo}|${l.grupo}` : null
  }
  const metodosDia = metodosDaSessao(meso, semana, treino)
  const chavesBrutas = sessao.exercicios.map((e) => grupoDe(e.pos))
  const chaves = chavesBrutas.map((c) => (chavesBrutas.filter((x) => x === c).length >= 2 ? c : null)) // grupo de 1 só exercício não é grupo
  const ordemGrupos = [...new Set(chaves.filter(Boolean))]
  const visitado = new Set<number>()
  const exibicao = sessao.exercicios.flatMap((e, i) => {
    if (visitado.has(i)) return []
    const membros = chaves[i] ? sessao.exercicios.filter((_, j) => chaves[j] === chaves[i]) : [e]
    membros.forEach((x) => visitado.add(sessao.exercicios.indexOf(x)))
    return membros
  })
  const notaInicial = [...new Set(sessao.exercicios.flatMap((e) => (e.rotulo ? e.rotulo.split('; ') : []).map(metodoDoRotulo)))].filter((x): x is Metodo => x != null && !notaDispensada(x))
  const adaptadoEm = (dados as { adaptadoEm?: { toMillis(): number } }).adaptadoEm?.toMillis() // docParaMeso não traz adaptadoEm

  const fisioAberto = orientacoes.find((o) => o.id === fisioId)
  const sessaoCrono = { mesoId, semana, treino }
  const crono = descreverCronometro(descanso.slot, sessaoCrono, sessao.exercicios.map((x) => ({ slotId: x.slot.slotId, nome: x.slot.nome.trim(), n: x.n, reps: x.reps, drops: x.drops })))
  const mostrarSerie = (slot: string, serie: number) => {
    setEscolha({ slot, serie })
    setAMostrar({ slot })
  }
  // Foco: campo com "Confere?" ou texto que não é número. Pausa a contagem (os segundos param no toque e o zero não
  // grava a meta enquanto a pessoa corrige).
  const pausarIsometria = (d = descanso) => { if (d.rodando) d.alternar(d.total, d.slot!) }
  // Segundos, OK e o que os campos mostram numa gravação, com os mesmos efeitos do toque (corpo, drop, recorde).
  const gravarSerieLida = (slot: string, coluna: number, lida: NonNullable<ReturnType<LeSerie>>, segundos: number) => {
    lida.consumir()
    registrarSerieFeita(mesoId, uid, semana, treino, slot, coluna, { ...lida.valores, reps: segundos }).catch(() => {}) // erro já registrado
    if (lida.valores.total !== undefined) lida.aposGravar(lida.valores.total)
  }
  // Grava os segundos feitos na série da chave do cronômetro (exercício e coluna dela, aluno deste Treino), pelo mesmo
  // caminho da digitação; nunca no cartão que estiver na tela. 0 s (tocou logo ao iniciar) só para, sem gravar.
  const registrarIsometria = () => {
    // Foco ou lista: os campos passam pela mesma validação do "Série feita" antes de parar a contagem.
    const antes = emFoco ? lerChaveIsometria(descanso.slot, sessaoCrono) : null
    // Série que o Registrar vai confirmar só passa com a leitura dos campos; sem ela, mostra a série.
    const exige = !!antes && confirmarAoRegistrar(sessao.exercicios.find((x) => x.slot.slotId === antes.slotId)?.n ?? 0, okDia[antes.slotId] ?? SEM_OK, antes.coluna).confirmar
    const lida = exige ? vivo.current.porSerie[antes.slotId]?.[antes.coluna]?.() : undefined
    if (exige && !lida) {
      pausarIsometria()
      return mostrarSerie(antes.slotId, antes.coluna)
    }
    const r = descanso.registrar()
    const alvo = r && lerChaveIsometria(r.chave, sessaoCrono)
    if (!r || !alvo || r.segundos < 1) return
    // Registrar é o OK da série (#370): segundos e OK numa gravação; série já confirmada não ganha outro OK.
    const n = sessao.exercicios.find((x) => x.slot.slotId === alvo.slotId)?.n ?? 0
    const c = confirmarAoRegistrar(n, okDia[alvo.slotId] ?? SEM_OK, alvo.coluna)
    if (c.concluiu) recolherAoConcluir(alvo.slotId)
    if (lida && c.confirmar) return gravarSerieLida(alvo.slotId, alvo.coluna, lida, r.segundos)
    registrarSerieIsometrica(mesoId, uid, semana, treino, alvo.slotId, alvo.coluna, r.segundos, c.confirmar).catch(() => {}) // erro já registrado
  }
  // Exercícios que fazem a etapa de `slot` (o grupo, ou só ele), com o que decide o descanso do "Série feita".
  const membrosDe = (slot: string): MembroDescanso[] => {
    const i = sessao.exercicios.findIndex((x) => x.slot.slotId === slot)
    const gk = chaves[i]
    return (gk ? exibicao.filter((x) => chaves[sessao.exercicios.indexOf(x)] === gk) : [sessao.exercicios[i]]).map((x) => ({
      slot: x.slot.slotId,
      n: x.n,
      ok: okDia[x.slot.slotId] ?? SEM_OK,
      pausaS: x.pausaS,
      isometrico: isometrico(x.slot),
      // Drop e minisséries de rest-pause emendam: ali o "Série feita" não começa descanso.
      semDescanso: [...x.drops.map((d) => d.serie - 1), ...partesDoExercicio(metodosDia, x.pos, x.n, isometrico(x.slot), x.reps, x.drops.length).filter((p) => p.metodo === 'Rest-pause').map((p) => p.serie - 1)],
    }))
  }
  const comecarDescanso = (slot: string, serie: number, emendar: boolean) => {
    const d = descansoAoConfirmar(membrosDe(slot), { slot, serie }, false)
    if (d) descansoDaSerie.current = { slot, serie, descanso: d.slot, ciclo: descanso.iniciar(d.pausaS, d.slot, emendar) }
  }
  // Isometria zerada na hora certa (useDescanso): segundos = meta e OK numa gravação, como o "Registrar".
  cumpriu.current = (chaveIso, segundos) => {
    const alvo = lerChaveIsometria(chaveIso, sessaoCrono)
    const e = alvo && sessao.exercicios.find((x) => x.slot.slotId === alvo.slotId)
    if (!alvo || !e || !comecou || travado || realizado || fimMs != null || !((e.reps[alvo.coluna] ?? 0) > 0)) return
    const c = confirmarAoRegistrar(e.n, okDia[alvo.slotId] ?? SEM_OK, alvo.coluna)
    if (c.concluiu) recolherAoConcluir(alvo.slotId)
    // Com OK: leva a carga na mesma gravação. "Confere?" aberto: grava os segundos e deixa a série aberta.
    const lida = c.confirmar ? vivo.current.porSerie[alvo.slotId]?.[alvo.coluna]?.() : null
    if (!lida) {
      registrarSerieIsometrica(mesoId, uid, semana, treino, alvo.slotId, alvo.coluna, segundos, false).catch(() => {}) // erro já registrado
      return
    }
    gravarSerieLida(alvo.slotId, alvo.coluna, lida, segundos)
    ultimaFeita.current = Date.now()
    setEscolha(null)
    setIsoFeita({ slot: alvo.slotId })
    avancar.current = true
    comecarDescanso(alvo.slotId, alvo.coluna, true) // `emendar`: o bipe do fim da isometria toca até o fim
  }
  vivo.current = {
    descanso,
    cargasCruas,
    aparelho,
    aoGravar: (nome, total, slotId) => {
      const slot = sessao?.exercicios.find((x) => x.slot.slotId === slotId)?.slot
      // Recorde só contra a mesma máquina e escala de hoje (#262), pela série gravada (o mesmo exercício pode estar 2 vezes).
      const anterior = recordeAnterior(historico, nome, { mesoId, semana, treino }, slot ? aparelhoDeHoje(meso, semana, treino, slot) : undefined)
      const ganho = Math.round(((total ?? 0) - (anterior ?? 0)) * 10) / 10 // abaixo de 0,05 kg (peso do corpo) não festeja "+0 kg"
      if (comecou && !temMaquinaPorSerie(docAtual, slotId) && !festejados.current.has(nome) && ehRecorde(anterior, total) && ganho > 0) {
        festejados.current.add(nome)
        navigator.vibrate?.([80, 40, 120])
        setFesta({ n: festejados.current.size, exercicio: nome, kg: total!, ganho: (total ?? 0) - (anterior ?? 0), unidade: slot ? unidadeDe(slot) : 'kg', emNiveis: !!slot && emNivelDoPino(slot), soma: !!slot && doisLados(slot) })
      }
    },
    setPcLocal,
    setEdAberto,
    setDropsAbertos,
    setExplicar: (metodo, texto) => setExplicar({ metodo, texto }),
    setFisioId,
    ultimaFeita,
    porSerie: porSerie.current,
    alternarOk: (slot, n, ok, coluna, destaque, valores) => {
      const r = alternarSerie(n, ok, coluna)
      if (!r) return
      setEscolha(null)
      if (destaque && r.valor) {
        avancar.current = true
        // Isometria contando ou pausada: não troca pelo descanso (a desta série vale como "Registrar", que não descansa).
        if (!ehIsometria(descanso.slot)) comecarDescanso(slot, coluna, false)
      } else if (!r.valor) {
        const inicio = descansoDaSerie.current
        if (paraAoDesfazer(inicio, { slot, serie: coluna }, descanso)) descanso.parar()
        if (inicio?.slot === slot && inicio.serie === coluna) descansoDaSerie.current = null // refeita, começa do zero
      }
      if (r.concluiu) recolherAoConcluir(slot)
      if (r.valor && valores) registrarSerieFeita(mesoId, uid, semana, treino, slot, coluna, valores).catch(() => {}) // erro já registrado
      else confirmarSerie(mesoId, uid, semana, treino, slot, coluna, r.valor).catch(() => {})
    },
    setReaberto: (slot, aberto) => setReabertos((p) => ({ ...p, [chaveReaberto(slot)]: aberto })),
    escolher: setEscolha,
  }
  const rodandoRelogio = inicioMs != null && !realizado && fimMs == null
  const relogioEmCima = emFoco && rodandoRelogio // foco, treino rodando: o relógio toma o lugar do tempo previsto
  // Pular o descanso traz a próxima série para a vista (se estiver fora); no fim natural a página não se mexe.
  const pular = () => {
    descanso.parar()
    if (emFoco) aposSair.current = true // só depois que a barra sai: a base ainda alta deslocaria a série
  }
  if (descanso.visivel) aposSair.current = false // outro começou antes de a barra sair do Pular: o fim dele não rola
  // Uma barra só, em dois lugares: a base fixa (foco) ou o fim da página (chave desligada e presencial, como sempre).
  const barraDescanso = (
    <AnimatePresence onExitComplete={() => { if (aposSair.current) { aposSair.current = false; trazerSerie() } }}>
    {descanso.visivel && (
      <m.div
        data-barra-descanso
        initial={{ ...mexe('translateY(24px)'), opacity: 0 }}
        animate={sobe}
        exit={{ ...mexe('translateY(24px)'), opacity: 0, transition: saida }}
        transition={suave}
        // Foco: parte de baixo da base fixa (EtapasTreino), que já cuida da posição e da área segura.
        className={emFoco ? 'pointer-events-auto border-t border-slate-800 bg-slate-900 px-4 py-3' : 'fixed inset-x-0 bottom-0 z-20 border-t border-slate-800 bg-slate-900 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3'}
      >
        <div className="mx-auto mb-2 h-1.5 max-w-md overflow-hidden rounded bg-slate-800">
          <m.div
            key={`${descanso.ciclo}:${descanso.total}`} // +15/+30 muda o total: a barra recomeça da fração nova
            className={`h-full w-full origin-left rounded ${crono.tipo === 'isometria' ? 'bg-slate-200' : 'bg-marca-500'}`} // scaleX (GPU), não width: corre o descanso inteiro; cor do descanso só no descanso
            initial={{ transform: `scaleX(${descanso.contagem.ler() / descanso.total})` }}
            animate={{ transform: descanso.pausado ? `scaleX(${descanso.contagem.ler() / descanso.total})` : 'scaleX(0)' }}
            // Isometria em foco: o número arredonda para cima; a barra termina no prazo.
            transition={{ duration: descanso.pausado ? 0 : emFoco && crono.tipo === 'isometria' && descanso.fimEm ? Math.max(0, (descanso.fimEm - Date.now()) / 1000) : descanso.contagem.ler(), ease: 'linear' }}
          />
        </div>
        {crono.tipo === 'isometria' ? (
          // Isometria: qual série (S2 de 3) e exercício, a contagem (faltam) e o alvo prescrito.
          // "Registrar" para e grava os segundos feitos na série ativa (#362); "Pular" só para, sem gravar. No foco, chegar
          // a zero na hora certa grava a meta sozinho (cumpriu), e a barra ganha "Pausar/Continuar".
          // Registrar só aparece quando a chave é desta sessão (série conhecida) e a pessoa pode anotar.
          <div className="mx-auto flex max-w-md items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-1 text-xs text-slate-200">
                <IcRelogio className="size-4 shrink-0" />
                <span className="shrink-0 font-semibold">{crono.serie ? `Isometria · ${crono.serie}` : 'Isometria'}</span>
                {crono.nome && <span className="truncate text-slate-400">· {crono.nome}</span>}
              </div>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <NumeroDescanso contagem={descanso.contagem} />
                <span className="text-xs text-slate-400">{crono.alvoS != null ? `faltam · alvo ${crono.alvoS} s` : 'faltam'}</span>
              </div>
            </div>
            <div className={emFoco ? 'flex shrink-0 flex-col gap-2' : 'flex shrink-0 gap-2'}>
              {crono.serie && !travado && (
                <Botao tipo="primario" aria-label={`Registrar segundos feitos na isometria ${crono.serie}`} onMouseDown={emFoco ? (ev) => ev.preventDefault() : undefined} onClick={registrarIsometria}>Registrar</Botao>
              )}
              {emFoco ? (
                <div className="flex gap-2">
                  <Botao className="flex-1 !px-3" aria-label={`${descanso.pausado ? 'Continuar' : 'Pausar'} isometria${crono.serie ? ` ${crono.serie}` : ''}`} onClick={() => descanso.alternar(descanso.total, descanso.slot!)}>{descanso.pausado ? 'Continuar' : 'Pausar'}</Botao>
                  <Botao className="!px-3" aria-label={`Pular isometria${crono.serie ? ` ${crono.serie}` : ''}`} onClick={descanso.parar}>Pular</Botao>
                </div>
              ) : <Botao aria-label={`Pular isometria${crono.serie ? ` ${crono.serie}` : ''}`} onClick={descanso.parar}>Pular</Botao>}
            </div>
          </div>
        ) : (
          <div className="mx-auto flex max-w-md items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">Descanso</div>
              <NumeroDescanso contagem={descanso.contagem} />
            </div>
            {sessaoExtra && descanso.sessao === sessaoExtra ? (
              <div className="flex gap-2">
                <EstenderDescanso contagem={descanso.contagem} ciclo={descanso.ciclo} estender={(s) => descanso.estender(s, { slot: descanso.slot, ciclo: descanso.ciclo })} />
                <Botao onClick={pular}>Pular</Botao>
              </div>
            ) : (
              <Botao onClick={pular}>Pular</Botao>
            )}
          </div>
        )}
      </m.div>
    )}
    </AnimatePresence>
  )
  // O resumo entra por cima e a tela do treino fica montada e escondida (`hidden`): trocar a árvore inteira
  // (return antecipado) desmontava todos os cartões ao concluir e os remontava em "Ver treino".
  return (
    <VozTreino.Provider value={voz}>
    {verResumo && <FimTreino
        nome={perfil?.nome?.trim().split(/\s+/)[0]}
        duracaoMs={duracaoTreino(inicioMs, fimMs)}
        resumo={resumoTreino(historicoResumo ?? {}, { mesoId, semana, treino })}
        semana={semana}
        feitosSemana={new Set(docsRegistros.filter((r) => r.semana === semana && r.realizado).map((r) => r.treino)).size}
        frequencia={meso.frequencia}
        quieto={quieto}
        voltar={sair}
        verTreino={() => setVerResumo(false)}
        // Check-in só para treino concluído há pouco (até 12 h): resumo de treino antigo não pergunta (a hora gravada seria a de agora).
        checkin={fimMs == null || Date.now() - fimMs > 12 * 3600_000 ? undefined : { ...dadosCheckin, forcar: forcarCheckin }}
      />}
    <div ref={paginaTreino} data-descanso-parado={(emFoco && !descanso.visivel) || undefined} className="treino-pagina min-h-lvh" hidden={verResumo} inert={verResumo}>
    <main className={`mx-auto max-w-md px-4 ${emFoco ? 'pb-[calc(7rem+env(safe-area-inset-bottom)+var(--reserva-treino,0px))]' : 'pb-[calc(7rem+env(safe-area-inset-bottom)+var(--rodape-treino,0px))]'} pt-4`}>
      <AvisoNotificacoes />
      {meso.historicoIncerto?.includes(chave) && <p role="status" className="p-3 text-sm text-amber-200">Este registro antigo chegou sem versão da prescrição. A prescrição anterior é uma referência; confira as cargas e repetições registradas.</p>}
      <BotaoVoltar aoVoltar={sair} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-bold">Treino {treino}</h1>
          <p className="text-xs text-slate-400">
            Semana {semana} · pausa {meso.pausaPrincipaisS != null && meso.pausaPrincipaisS !== meso.pausaS ? `${meso.pausaPrincipaisS}s/${meso.pausaS}` : sessao.pausaS}s · início {fmtData(sessao.inicioSemana)}
          </p>
        </div>
        {relogioEmCima
          ? <span key="relogio" ref={setRelogioNoTopo} className="shrink-0" /> // key: sem ela o React reaproveita o span da pílula e apaga o portal
          : <span className={`shrink-0 rounded-full px-3 py-1 font-display text-lg font-bold ${vermelho ? 'bg-red-500/20 text-red-400' : 'bg-slate-800 text-slate-100'}`}>{fmtMin(sessao.tempoMin)}</span>}
      </div>

      {!verResumo && <RelogioTreino inicio={inicioMs} fim={fimMs} realizado={realizado} quieto={quieto} previsto={fmtMin(sessao.tempoMin)} coach={coach} onIniciar={iniciou} onCancelar={() => setConfirmarCancelar(true)} anamnese={pedirAnamnese} abreEm={!comecou && !realizado ? abreEm : null} noTopo={relogioEmCima ? relogioNoTopo : undefined} acima={vermelho} />}
      <GuiaTreino uid={uid} coach={coach} pode={!realizado && !pedirAnamnese && !an.pausado} comecou={comecou} anotou={seriesAnotadas(docAtual) > 0 || Object.keys(docAtual?.ok ?? {}).length > 0} />
      {!verResumo && comecou && !realizado && !quaseFim && <div className="mb-4"><CheckinFim momento="inicio" {...dadosCheckin} /></div>}
      <AnimatePresence>{confirmarCancelar && <ConfirmarCancelar series={seriesAnotadas(docAtual)} cancelar={cancelar} fechar={() => setConfirmarCancelar(false)} />}</AnimatePresence>
      {!comecou && !realizado && (coach
        ? <p className="mb-3 text-sm text-slate-400">Sem iniciar: as cargas ficam salvas, mas o treino não conta como feito.</p>
        : abreEm ? null
        : <p className="mb-3 text-sm text-amber-300">{pedirAnamnese ? 'Responda a anamnese para liberar o treino.' : 'Toque em Iniciar treino para anotar as cargas.'}</p>)}
      {coach && an.travar && <p role="status" className="mb-3 text-sm text-amber-300">{t.anamnesePendente} <a href={`#/aluno/${uid}/anamnese`} className="font-semibold underline">Ver anamnese</a></p>}
      <AnimatePresence custom={festa?.n}>{festa && <FestaRecorde key={festa.n} festa={festa} quieto={quieto} fechar={fecharFesta} />}</AnimatePresence>
      <NotaMetodos metodos={notaInicial} />
      <AnimatePresence>{explicar && <ExplicacaoMetodo metodo={explicar.metodo} texto={explicar.texto} fechar={() => setExplicar(null)} />}</AnimatePresence>
      <AnimatePresence>{fisioAberto && metodoFisio(fisioAberto.metodoId) && (
        <Modal rotulo={`Físio ${fisioAberto.metodoId}`} aoFechar={() => setFisioId(null)}>
          <BotaoSinal id={fisioAberto.id} sinalRelatado={fisioAberto.sinalRelatado} pendente={orient.pendente}>{(interrompida) => <>
            {!interrompida && fisioAberto.recado && <p className="mb-3 whitespace-pre-wrap rounded-xl bg-slate-800 p-3 text-sm">{t.recado} {fisioAberto.recado}</p>}
            <ConteudoMetodo metodo={metodoFisio(fisioAberto.metodoId)!} protocolo={!interrompida && !an.pausado && metodoLiberavel(fisioAberto.metodoId)} />
          </>}</BotaoSinal>
          <Botao tipo="primario" tamanho="lg" className="mt-4 w-full" onClick={() => setFisioId(null)}>Fechar</Botao>
        </Modal>
      )}</AnimatePresence>
      {adaptadoEm != null && <AvisoAdaptado chave={`forca-adaptado-${mesoId}-${adaptadoEm}`} />}
      <Novidades />
      <AnimatePresence>{sugereRm && eu.user && <AvisoEstimativaRm uid={eu.user.uid} onde={coach ? 'Minha conta' : 'Conta'} />}</AnimatePresence>
      {coach && meso.sessoes?.[chave] && <FaixaAjustado mesoId={mesoId} semana={semana} treino={treino} />}
      {resumoPol && <FaixaPolimento semana={semanaDePolimento(meso, semana)} resumo={resumoPol} />}
      <EtapasTreino
        chave={`${uid}|${mesoId}|${chave}`}
        envolver={emFoco}
        ativo={emFoco && comecou && !realizado && !travado}
        concluido={realizado}
        quieto={quieto}
        descansoVisivel={descanso.visivel}
        barra={emFoco && barraDescanso}
        oculto={verResumo}
        confirmando={comecou && !realizado && confirmarFim}
        pedirConclusao={() => setConfirmarFim(true)}
        mostrar={aMostrar}
        itens={exibicao.map((e) => {
          const gk = chaves[sessao.exercicios.indexOf(e)]
          const membros = gk ? exibicao.filter((x) => chaves[sessao.exercicios.indexOf(x)] === gk) : []
          const slot = e.slot.slotId
          const nome = e.slot.nome.trim()
          const { auto, corpo } = estadoCorpo(e)
          const manual = dicaDe(dicas, semana, treino, e.slot)
          const automatica = manual || corpo > 0 ? null : dicaAutomatica(foco, treino, e)
          const isoAqui = lerChaveIsometria(descanso.slot, sessaoCrono)
          const isoCol = isoAqui?.slotId === slot ? isoAqui.coluna : null
          const prog = progressoExercicio(e.n, okDia[slot] ?? SEM_OK)
          // Cartão da série: os membros da etapa (o grupo, ou só este) decidem o destaque e quem vem agora.
          const daEtapa = (gk ? membros : [e]).map((x) => ({ slot: x.slot.slotId, n: x.n, ok: okDia[x.slot.slotId] ?? SEM_OK }))
          const destaque = emFoco ? serieEmDestaque(daEtapa, escolha) : null
          const promessa = destaque && comecou && !realizado ? descansoAoConfirmar(membrosDe(destaque.slot), destaque, ehIsometria(descanso.slot)) : null
          const semManual = !!promessa && !descansoManualDaRodada(membrosDe(destaque!.slot), descansoDaSerie.current)
          const prox = emFoco && gk ? proximoDaRodada(daEtapa) : null
          const iProx = prox ? daEtapa.findIndex((x) => x.slot === prox.slot) : -1
          // "Agora: A2" aparece no membro anterior a ele na volta, depois que esse tem série feita.
          const agora = prox && prog.feitas > 0 && daEtapa[(iProx - 1 + daEtapa.length) % daEtapa.length].slot === slot
            ? { slot: prox.slot, texto: `Agora: ${String.fromCharCode(65 + ordemGrupos.indexOf(gk))}${iProx + 1} · ${membros[iProx].slot.nome.trim()}` }
            : undefined
          return {
            slot,
            nome,
            grupo: gk,
            feito: prog.concluido,
            feitas: prog.feitas,
            total: prog.total,
            rotulo: e.rotulo || null,
            cartao: <CartaoExercicio
              key={slot}
              versaoAjustes={versaoAjustes()}
              e={e}
              maquinaOculta={maquinaOculta}
              mecanicas={mecanicasDoExercicio(metodosDia, e.pos, isometrico(e.slot))}
              // Mesma lista e ordem que geraram e.rotulo: o selo "Dropset [S3]" explica a regra da S3, não a da S1.
              mecanicasSelos={((ls) => (ls.length === (e.rotulo ? e.rotulo.split('; ').length : 0) ? ls.map((m) => mecanicaMetodo(m, isometrico(e.slot))) : []))(metodosDia.filter((m) => m.ativo && m.exercicio === e.pos))}
              // Cópias anteriores a `drops[].reducao`: a redução vem da linha Dropset da série, gravada junto na cópia.
              partesMetodo={partesDoExercicio(metodosDia, e.pos, e.n, isometrico(e.slot), e.reps, e.drops.length)}
              reducoesDrop={e.drops.map((d) => d.reducao ?? metodosDia.find((m) => m.ativo && m.metodo === 'Dropset' && m.exercicio === e.pos && m.reducaoCarga != null && serieDoDrop(m, e.n) === d.serie)?.reducaoCarga)}
              grupo={gk ? { metodo: gk.split('|')[0] as Metodo, letra: String.fromCharCode(65 + ordemGrupos.indexOf(gk)), ordem: membros.indexOf(e), total: membros.length } : null}
              colunasCargas={cs[slot] ?? SEM}
              colunasKg={csKg[slot] ?? SEM}
              colunasReps={rs[slot] ?? SEM}
              colunasLados={ladosFeitos[chave]?.[slot] ?? SEM}
              ok={okDia[slot] ?? SEM_OK}
              reaberto={!!reabertos[chaveReaberto(slot)]}
              dicaCoach={manual ? textoDica(manual, doisLados(e.slot), unidadeDe(e.slot), emNivelDoPino(e.slot)) : ''}
              dicaAlgoritmo={automatica ? kgDaDica(automatica.kg, automatica.doisLados, unidadeDe(e.slot)) : ''}
              unidade={unidadeDe(e.slot)}
              anterior={cargaAnterior(meso, cargas, semana, treino, e.pos, pcsPorRegistro, ladosFeitos, estimarRm ? repsFeitas : undefined, { anterior: estimarRm ? fonteAnterior : null, modelos: estimarRm ? modelosRm : null, series })} // só o extra, com o corpo do registro de origem
              semReferenciaMaquina={!!aparelhoDeHoje(meso, semana, treino, e.slot) && !cargaAnterior(meso, cargas, semana, treino, e.pos, pcsPorRegistro, ladosFeitos, undefined, { anterior: estimarRm ? fonteAnterior : null, series }) && !!cargaAnterior(meso, cargas, semana, treino, e.pos, pcsPorRegistro, ladosFeitos, undefined, { anterior: estimarRm ? fonteAnterior : null, qualquerMaquina: true, series })}
              corpo={corpo}
              auto={auto}
              pol={mudancasPolimento(e, normal?.exercicios.find((x) => x.slot.slotId === slot))}
              discretoPol={!!resumoPol}
              edAberto={!!edAberto[slot]}
              // Troca do corpo ainda não confirmada pelo Firestore: um 2º toque rebasearia sobre cargas velhas.
              trocandoPc={slot in pcLocal && pcLocal[slot] !== (pcs[slot] ?? 0)}
              travado={travado}
              volta={volta}
              coach={!!coach}
              leitura={emFoco}
              meso={meso}
              mesoId={mesoId}
              uid={uid}
              semana={semana}
              treino={treino}
              som={descanso.som}
              contagem={descanso.slot === slot ? descanso.contagem : undefined}
              ativa={destaque?.slot === slot ? destaque.serie : null}
              agora={agora}
              descansoCta={destaque?.slot === slot ? promessa?.pausaS : undefined}
              semManual={semManual}
              isoFeita={isoFeita?.slot === slot}
              isoContagem={emFoco && isoCol != null ? descanso.contagem : undefined}
              rodando={descanso.slot === slot && descanso.rodando}
              isoAtivo={isoCol}
              isoRodando={isoCol != null && descanso.rodando}
              notaTexto={notaDoExercicio(notas, nome).texto}
              notaEm={notaDoExercicio(notas, nome).em}
              notaOutras={notaDoExercicio(notas, nome).outras}
              fisio={an.pausado ? SEM_FISIO : orientacoesDoExercicio(orientacoes, e.slot.nome).map((o) => ({ id: o.id, sinalRelatado: o.sinalRelatado, metodoId: o.metodoId }))}
              rir={rirFeito[chave]?.[slot]?.[e.n - 1] ?? null}
              dropsAbertos={dropsAbertos}
              pesoKg={perfil?.pesoKg}
              demo={demos?.get(idDoVideo(nome))}
              videos={videosPorEx ? (videosPorEx.get(chaveExercicio(nome)) ?? SEM_VIDEOS) : null}
              vivo={vivo}
            />,
          }
        })}
        entre={<>
      {coach && <div className="mt-4"><AdicionarExercicio meso={meso} mesoId={mesoId} semana={semana} treino={treino} /></div>}

      {!verResumo && comecou && !realizado && quaseFim && <div className="mt-6"><CheckinFim momento="lembrete" {...dadosCheckin} /></div>}
        </>}
        fim={(secundario) => <div className="mt-6">
        {realizado ? (
          <div className="space-y-2 text-center">
            <p className="font-semibold text-emerald-400">
              Treino concluído{' '}
              <m.span
                className="inline-block"
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={elastico}
              >
                <IcCheck className="size-5" />
              </m.span>
            </p>
            <div className="flex justify-center gap-2">
              <Botao tipo="primario" tamanho="lg" onClick={abrirResumo}>
                Ver resumo
              </Botao>
              <Botao tipo="fantasma" onClick={desfazer}>Desfazer</Botao>
            </div>
          </div>
        ) : (
          comecou && (confirmarFim ? (
            <div role="alertdialog" aria-label="Concluir o treino?" className="space-y-3 rounded-xl border border-slate-700 bg-slate-900 p-4 text-center">
              <p className="font-semibold">Concluir o treino?</p>
              <p className="text-sm text-slate-400">Confira se anotou todas as cargas.</p>
              <div className="flex gap-2">
                <Botao tipo="vidro" tamanho="lg" className="flex-1" onClick={() => setConfirmarFim(false)}>Continuar treinando</Botao>
                <Botao tipo="primario" tamanho="lg" className="flex-1" onClick={concluir}>Sim, concluir</Botao>
              </div>
            </div>
          ) : (
            <Botao tipo={secundario ? 'secundario' : 'primario'} tamanho="lg" className="w-full" onClick={() => setConfirmarFim(true)}>
              Concluir treino
            </Botao>
          ))
        )}
      </div>}
      />

      {sessao.exercicios.some(e => isometrico(e.slot)) && <p className="mb-4 rounded-xl bg-slate-900 p-3 text-sm" role="status">Tempo sob tensão: {metricasSessao(sessao, cs, rs).tempoSobTensaoS} s (feitos ou prescritos).</p>}
      {!emFoco && barraDescanso}
      <FaixaPendentes mesoId={mesoId} pendente={pendente} acimaDoDescanso={!emFoco && descanso.visivel} />
      <RegistroAndamento ativo={comecou && !realizado && fimMs == null} uid={uid} nome={nomeAluno} rota={rotaTreino} fimEm={descanso.fimEm} pausadoRestante={descanso.pausadoRestante} total={descanso.total} iso={ehIsometria(descanso.slot)} exata={emFoco} />
    </main>
    </div>
    </VozTreino.Provider>
  )
}
