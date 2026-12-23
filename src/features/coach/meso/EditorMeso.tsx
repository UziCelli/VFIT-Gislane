import { AnimatePresence, m } from 'motion/react'
import { agil, saida, suave } from '../../../movimento'
import { useEffect, useMemo, useRef, useState } from 'react'
import { collection, doc, query, where } from 'firebase/firestore'
import { conferirTrava, fixarReceita, migrarProgressao, validarReceita } from '../../../engine'
import type { Meso } from '../../../engine'
import { marcarAdaptado, salvarMeso } from '../../../lib/acoes'
import { registrarErro } from '../../../lib/log'
import { avisarTreinoPronto } from '../../../lib/push'
import type { Usuario } from '../../../lib/acesso'
import { docParaMeso, type MesoSalvo, type RegistroDoc, docsParaRegistros } from '../../../lib/conversores'
import { db } from '../../../lib/firebase'
import { TEXTO_SEM_INTERNET, useDoc, useLista, useSemInternet } from '../../../lib/hooks'
import { protegerSaida } from '../../../rota'
import { DIAS_AUTO } from '../../../lib/agenda'
import { fimISO } from '../../../lib/relatorio'
import { dataSP, diaCurto } from '../../aluno/mesoAtual'
import { fmtData } from '../semana/format'
import { IcCheck } from '../../../icones'
import { Aviso, Botao, Campo, CampoNumero, mexe, Msg, Pagina } from '../../../ui'
import { BotaoVoltar } from '../../../voltar'
import FichaRapida from './FichaRapida'
import Preview, { BarraTempo } from './Preview'
import { LinhaAcima, treinosAcima } from './SugestaoTempo'
import TabDivisao from './TabDivisao'
import TabMetodos from './TabMetodos'
import TabProgressao from './TabProgressao'
import { receberAjuste } from './filtrosVolume'
import { lerProposta } from '../../fisio/propostaEditor'
import { limitarPlanejamento, redimensionar } from './util'
import { contextoDoMeso, protegerPassado, registrosPendentes, treinoProtegido } from './protegerPassado'
import { comPrescricoesRegistradas } from '../../../lib/prescricaoRegistrada'
import { mesoSchema } from '../../../lib/prescricaoSchema'

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

const ABAS = ['config', 'divisao', 'progressao', 'metodos'] as const
type Aba = (typeof ABAS)[number]
const TITULO_ABA: Record<Aba, string> = { config: 'Config', divisao: 'Divisão', progressao: 'Progressão', metodos: 'Métodos' }

// JSON com chaves ordenadas: o servidor pode devolver os mapas em outra ordem.
const estavel = (v: unknown) =>
  JSON.stringify(v, (_, x) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  )

export default function EditorMeso({ id }: { id: string }) {
  const ref = useMemo(() => doc(db, 'mesos', id), [id])
  const mesoDoc = useDoc<MesoSalvo>(ref)
  const semInternet = useSemInternet()
  const alunoRef = useMemo(() => (mesoDoc.dados?.alunoId ? doc(db, 'usuarios', mesoDoc.dados.alunoId) : null), [mesoDoc.dados?.alunoId])
  const alunoDoc = useDoc<Usuario>(alunoRef).dados
  const nomeAluno = alunoDoc?.nome?.trim().split(/\s+/)[0] ?? 'aluno'
  const registrosQ = useMemo(() => query(collection(db, 'registros'), where('mesoId', '==', id)), [id])
  const registrosDocs = useLista<RegistroDoc>(registrosQ)
  const registros = useMemo(() => docsParaRegistros(registrosDocs.dados), [registrosDocs.dados])

  const base = useRef('') // versão remota que o editor carregou (sem carimbos de data)
  const [conflito, setConflito] = useState(false)
  const [meso, setMeso] = useState<Meso | null>(null)
  const salvo = useRef<Meso | null>(null) // versão salva: é contra ela que o passado é protegido (#549)
  const [notaPassado, setNotaPassado] = useState<string>()
  const atualRef = useRef<Meso | null>(null) // meso mais recente: a recusa precisa ser decidida na hora
  const [nome, setNome] = useState('')
  const [alunoId, setAlunoId] = useState('')
  const [dirty, setDirty] = useState(false)
  const [salvando, setSalvando] = useState(false)
  // Proposta Físio (A1): chega de Alertas/ficha pelo sessionStorage; abre a aba Progressão com o polimento montado.
  const [proposta] = useState(() => lerProposta(id))
  const [filtroVolume] = useState(() => receberAjuste(id))
  const [aba, setAba] = useState<Aba>(proposta || filtroVolume ? 'progressao' : 'config')
  const [semanaEscolhida, setSemana] = useState<{ id: string; w: number } | null>(null) // null = a semana atual
  const [treinoPrevia, setTreinoPrevia] = useState(1)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState('')
  const [fichaAberta, setFichaAberta] = useState(false)
  const [previaAberta, setPreviaAberta] = useState(() => localStorage.getItem('preview-aberta') === '1')

  // Acompanha o documento remoto: sem edições locais, recarrega; com edições, avisa do conflito
  // (evita que uma aba antiga sobrescreva mudanças feitas em outra aba/aparelho).
  useEffect(() => {
    const d = mesoDoc.dados
    if (!d) return
    // dicasCarga (#425): o editor nunca grava (mesoParaDoc não leva); uma dica salva na semana não é conflito.
    const { atualizadoEm: _a, criadoEm: _c, adaptadoEm: _d, dicasCarga: _dc, focosCarga: _fc, ...resto } = d as MesoSalvo & { atualizadoEm?: unknown; criadoEm?: unknown }
    const json = estavel(resto)
    if (json === base.current) {
      setConflito(false)
      return
    }
    if (dirty) return setConflito(true)
    base.current = json
    salvo.current = validarReceita(migrarProgressao(docParaMeso(d)))
    setMeso(salvo.current)
    setNotaPassado(undefined)
    setNome(d.nome)
    setAlunoId(d.alunoId)
    setConflito(false)
  }, [mesoDoc.dados, dirty])

  // Avisa ao sair da tela (menu, abas, voltar, fechar a aba) com mudanças não salvas.
  useEffect(() => {
    protegerSaida(dirty ? 'Sair sem salvar as mudanças?' : null)
    return () => protegerSaida(null)
  }, [dirty])

  if (!mesoDoc.carregando && !mesoDoc.dados && !meso)
    return (
      <Pagina titulo={semInternet ? TEXTO_SEM_INTERNET : 'Mesociclo não encontrado.'}>
        <a href="#/alunos" className="text-marca-500 underline">Voltar para os alunos</a>
      </Pagina>
    )
  if (mesoDoc.carregando || !meso) return <Pagina titulo="Carregando…">{null}</Pagina>

  const contexto = contextoDoMeso(meso, new Date())
  const semana = Math.min(meso.semanas, Math.max(1, semanaEscolhida?.id === id ? semanaEscolhida.w : contexto.semana))
  const protegido = treinoProtegido(salvo.current ?? meso, registrosDocs.dados, new Date())
  const mesoReal = comPrescricoesRegistradas(meso, registrosDocs.dados) // o que o aluno de fato recebe

  atualRef.current = meso

  // Devolve o meso a aplicar, ou null quando a mudança reescreveria o passado.
  // `agora` é lido no toque (mutação ou Salvar): a tela pode estar parada desde antes da virada da semana.
  function proteger(novo: Meso, agora: Date): Meso | null {
    const r = protegerPassado(salvo.current ?? novo, novo, registrosDocs.dados, agora)
    if ('bloqueio' in r) {
      setNotaPassado(r.bloqueio)
      return null
    }
    setNotaPassado(r.meso === novo ? undefined : 'Semanas encerradas e treinos iniciados não mudaram. A mudança vale só nos próximos.')
    return r.meso
  }

  function atualizar(patch: Partial<Meso>) {
    // Mexer na progressão à mão (ou na estrutura) fixa o que está na tela como novo normal: a receita sai.
    const estrutura = 'progressao' in patch || 'progressaoExercicio' in patch || 'divisao' in patch || 'semanas' in patch
    // Com a trava de tempo, mudar o descanso ou os métodos também fixa a progressão se refazer a receita daria outra.
    const m = atualRef.current
    if (!m) return false
    const r = proteger('receita' in patch ? { ...m, ...patch } : estrutura ? fixarReceita({ ...m, ...patch }) : conferirTrava({ ...m, ...patch }), new Date())
    if (!r) return false
    atualRef.current = r
    setMeso(r)
    setDirty(true)
    return true
  }

  function salvar(entrada = meso, adaptou = false) {
    if (!entrada || salvando) return
    let novo: Meso = entrada
    // Sem a lista confirmada pelo servidor, "nenhum registro" não quer dizer que ninguém iniciou o treino.
    const agora = new Date()
    if (registrosPendentes(salvo.current ?? entrada, registrosDocs, agora)) {
      setErro('Ainda não deu para conferir os treinos do aluno. Verifique a internet e toque em Salvar de novo.')
      return
    }
    if (novo.divisao.length > novo.frequencia) {
      if (temCargas((_, t) => t > entrada.frequencia) && !confirm(`Os treinos removidos ${AVISO_CORTE}`)) return
      novo = { ...novo, divisao: novo.divisao.slice(0, novo.frequencia) }
    }
    const protegida = proteger(novo, agora)
    if (!protegida) return
    novo = limitarPlanejamento(protegida)
    if (novo !== meso) setMeso(novo)
    const anterior = mesoDoc.dados?.polimentos ?? {}
    const proximo = novo.polimentos ?? {}
    const chavesPol = new Set([...Object.keys(anterior), ...Object.keys(proximo)])
    const novasPol = [...chavesPol].filter(k => estavel(anterior[k]) !== estavel(proximo[k]))
    if (novasPol.length && (registrosDocs.carregando || registrosDocs.erro || registrosDocs.cache ||
      registrosDocs.dados.some(r => novasPol.includes(`${r.semana}-${r.treino}`)))) {
      setErro('O histórico mudou ou não está atualizado. Atualize a página e confira o polimento antes de salvar.')
      return
    }
    const { sessoes: _s, prescricoesRegistradas: _p, prescricoesAnteriores: _a, historicoIncerto: _i, ...prescricao } = novo
    if (!mesoSchema.safeParse(prescricao).success) {
      setErro('Confira divisão, progressão, dias e métodos antes de salvar. A prescrição está incompleta ou inválida.')
      return
    }
    setSalvando(true)
    setDirty(false)
    setErro(null)
    const g = salvarMeso(id, alunoId, nome, novo).gravado
    if (adaptou) g.then(() => marcarAdaptado(id)).catch(() => {})
    g.then(() => setSalvando(false)).catch((e) => {
      setSalvando(false)
      registrarErro('gravacao', `salvar meso: ${e?.code ?? e}`, e)
      // Gravação recusada: o snapshot volta à versão do servidor; devolve a edição para tentar de novo.
      setMeso(novo)
      setDirty(true)
      setErro('Não foi possível salvar. Confira a internet e tente de novo.')
    })
  }

  // Há carga registrada em algum treino/semana que satisfaz o filtro?
  const temCargas = (filtro: (w: number, t: number) => boolean) =>
    Object.entries(registros).some(([k, c]) => {
      const [w, t] = k.split('-').map(Number)
      return filtro(w, t) && Object.values(c).some((a) => a.some((x) => x != null))
    })
  const AVISO_CORTE = 'já têm cargas registradas. Elas ficam guardadas, mas deixam de aparecer. Continuar?'

  // Dias marcados; meso antigo sem `dias` mostra o calendário automático da frequência.
  const diasAtuais = (x: Meso) => {
    if (x.dias?.length) return x.dias
    const [a, m, d] = x.inicio.slice(0, 10).split('-').map(Number)
    const dow = new Date(Date.UTC(a, m - 1, d)).getUTCDay() || 0 // sem início válido: a partir de domingo
    return DIAS_AUTO[x.frequencia - 1].map((o) => (dow + o) % 7).sort((p, q) => p - q)
  }
  const alternarDia = (d: number) => {
    const atual = diasAtuais(meso!)
    const novo = (atual.includes(d) ? atual.filter((x) => x !== d) : [...atual, d]).sort((p, q) => p - q)
    if (!novo.length) return
    atualizar({ dias: novo, frequencia: novo.length, divisao: redimensionar(meso!.divisao, Math.max(novo.length, meso!.divisao.length), () => []) })
  }

  const linhas = (l: (number | null)[][], n: number) => redimensionar(l, n, () => Array(6).fill(null))

  function setSemanas(n: number) {
    if (n < meso!.semanas && temCargas((w) => w > n) && !confirm(`As semanas removidas ${AVISO_CORTE}`)) return false
    return atualizar({
      semanas: n,
      progressao: {
        principais: linhas(meso!.progressao.principais, n),
        auxiliares: linhas(meso!.progressao.auxiliares, n),
        ...(meso!.progressao.padrao && { padrao: linhas(meso!.progressao.padrao, n) }),
      },
      ...(meso!.progressaoExercicio && {
        progressaoExercicio: Object.fromEntries(Object.entries(meso!.progressaoExercicio).map(([k, v]) => [k, linhas(v, n)])),
      }),
    })
  }

  const acima = treinosAcima(meso)
  const inicioFixo = !!salvo.current && contextoDoMeso(salvo.current, new Date()).estado !== 'antes'
    && (salvo.current.divisao.some((t) => t.length) || contextoDoMeso(salvo.current, new Date()).primeiraEditavel > 1)
  const treinoVisto = Math.min(treinoPrevia, meso.frequencia) // tirar dias de treino não deixa a prévia num treino que sumiu
  const alternarPrevia = () => {
    localStorage.setItem('preview-aberta', previaAberta ? '0' : '1')
    setPreviaAberta(!previaAberta)
  }
  // Pendente ≠ salvo: "Salvo" só com o servidor confirmando. Sem internet, a gravação fica no aparelho (cache) e sobe ao voltar.
  const status = dirty ? 'Alterações não salvas' : salvando || mesoDoc.pendente ? (semInternet ? 'Sem internet: guardado no aparelho, envia ao voltar' : 'Salvando…') : 'Salvo'

  return (
    // Ficha aberta no computador: a gaveta fica à direita e o editor inteiro (cabeçalho com Salvar incluído) abre espaço para ela.
    <div className={`transition-[padding] duration-300 motion-reduce:transition-none ${fichaAberta ? 'lg:pr-[26rem]' : ''}`}>
    <Pagina
      voltar={<BotaoVoltar para={alunoId ? `/aluno/${alunoId}` : '/alunos'} />}
      titulo={
        <input
          value={nome}
          onChange={(e) => {
            setNome(e.target.value)
            setDirty(true)
          }}
          className="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 text-2xl font-bold text-slate-100 outline-none focus:border-marca-500"
        />
      }
      acoes={
        <>
          <span role="status" className="self-center text-sm text-slate-400">
            <span key={status} className="entra-conteudo inline-flex items-center gap-1">
              {status === 'Salvo' && <IcCheck className="entra-icone size-4 text-emerald-300" />}{status}
            </span>
          </span>
          <Botao tipo="primario" carregando={salvando && !semInternet} disabled={salvando || !dirty || !nome.trim() || !meso.inicio} onClick={() => salvar()}>
            Salvar
          </Botao>
          {alunoId && <FichaRapida uid={alunoId} nome={nomeAluno} aberta={fichaAberta} aoMudar={setFichaAberta} />}
          <Botao
            carregando={aviso === 'Enviando…'}
            disabled={dirty || salvando || mesoDoc.pendente || !alunoId || aviso === 'Enviando…'}
            onClick={async () => {
              setAviso('Enviando…')
              const r = await avisarTreinoPronto(alunoId)
              setAviso(r === 'enviado' ? 'Aviso enviado' : r === 'sem-notificacoes' ? 'O aluno ainda não ativou as notificações' : 'Não foi possível enviar')
            }}
          >
            Avisar aluno: treino pronto
          </Botao>
        </>
      }
    >
      <Msg>{erro && <p role="alert" className="mb-3 text-sm text-red-400">{erro}</p>}</Msg>
      <Msg>{aviso && <p className="mb-3 text-sm text-slate-300" role="status">{aviso}</p>}</Msg>
      {meso.inicio.slice(0, 10) > dataSP(new Date()) && (
        <div className="mb-3"><Aviso>Próximo meso: o aluno ainda não vê. Começa em {fmtData(meso.inicio)}.</Aviso></div>
      )}
      <Msg>
      {conflito && (
        <div className="mb-3">
          <Aviso>
            Este mesociclo foi alterado em outra aba ou aparelho. Salvar agora substitui aquela versão.{' '}
            <Botao tipo="fantasma" className="mt-2 !text-amber-100 underline" onClick={() => setDirty(false)}>
              Descartar minhas mudanças e carregar a versão atual
            </Botao>
          </Aviso>
        </div>
      )}
      </Msg>
      <Msg>
        {acima.length > 0 && (
          <div className="mb-3">
            <Aviso>
              <p className="mb-2 font-semibold">Treinos acima do tempo</p>
              <div className="space-y-3">
                {acima.map((a) => (
                  <LinhaAcima key={a.treino} meso={meso} acima={a} onAplicar={(novo) => salvar(novo, true)} />
                ))}
              </div>
            </Aviso>
          </div>
        )}
      </Msg>
      <BarraTempo
        meso={mesoReal}
        contexto={contexto}
        nota={notaPassado}
        semana={semana}
        onSemana={(w) => setSemana({ id, w })}
        treino={treinoVisto}
        onTreino={(t) => {
          setTreinoPrevia(t)
          setPreviaAberta(true) // abre só agora; a preferência guardada (recolhida ou aberta) não muda
        }}
      />
      <div className="mb-4 flex gap-2 overflow-x-auto border-b border-slate-800 pb-2">
        {ABAS.map((a) => (
          <button
            key={a}
            onClick={() => setAba(a)}
            className={`relative min-h-11 shrink-0 rounded-lg px-3 text-sm font-semibold ${aba === a ? 'text-white' : 'text-slate-300 hover:bg-slate-800'}`}
          >
            {aba === a && (
              <m.span
                layoutId="aba-ativa"
                className="pointer-events-none absolute inset-0 rounded-lg bg-marca-500"
                transition={agil}
              />
            )}
            <span className="relative">{TITULO_ABA[a]}</span>
          </button>
        ))}
      </div>

      {/* Tela larga: editor à esquerda e prévia do aluno fixa à direita, para ver o resultado enquanto edita. */}
      <div className="flex flex-col gap-4 2xl:grid 2xl:grid-cols-[minmax(0,1fr)_25rem] 2xl:items-start 2xl:gap-6">
      <aside className="order-first 2xl:sticky 2xl:top-20 2xl:order-last">
        <Preview meso={mesoReal} semana={semana} treino={treinoVisto} aberta={previaAberta} onAlternar={alternarPrevia} />
      </aside>
      {/* @container: as abas se ajustam à largura que sobra ao lado da prévia, não à da tela. */}
      <div className="@container min-w-0">
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={aba}
          initial={{ opacity: 0, ...mexe('translateX(12px)') }}
          animate={{ opacity: 1, transform: 'translateX(0px)', transitionEnd: { transform: 'none' }, transition: suave }}
          exit={{ opacity: 0, transition: saida }}
        >
      {aba === 'config' && (
        <div className="grid max-w-md gap-3">
          <fieldset>
            <legend className="mb-1 text-sm text-slate-300">Dias de treino</legend>
            <div className="grid grid-cols-7 gap-1.5">
              {DIAS_SEMANA.map((n, d) => {
                const on = diasAtuais(meso).includes(d)
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => alternarDia(d)}
                    className={`h-11 rounded-lg border text-sm font-semibold ${on ? 'border-marca-400 bg-marca-500 text-white' : 'border-slate-600 bg-slate-800 text-slate-300'}`}
                  >
                    {n}
                  </button>
                )
              })}
            </div>
            <p className="mt-1 text-sm text-slate-400">{meso.frequencia} {meso.frequencia === 1 ? 'treino' : 'treinos'} por semana</p>
          </fieldset>
          <CampoNumero rotulo="Semanas" min={1} max={12} valor={meso.semanas} onConfirmar={setSemanas} />
          <div>
            <Campo rotulo="Início" type="date" value={meso.inicio} disabled={inicioFixo} onChange={(e) => atualizar({ inicio: e.target.value })} />
            {inicioFixo && <p className="mt-1 text-sm text-amber-300">Ciclo iniciado ou encerrado: o início não muda.</p>}
            {meso.inicio && <p className="mt-1 text-sm text-slate-400">{`Termina em ~${fmtData(fimISO(meso))} (${diaCurto(fimISO(meso))})`}</p>}
          </div>
          <CampoNumero
            rotulo="Pausa dos principais (exercícios 1 e 2), s"
            min={0}
            valor={meso.pausaPrincipaisS ?? meso.pausaS}
            onConfirmar={(n) => atualizar({ pausaPrincipaisS: n })}
          />
          <CampoNumero
            rotulo="Pausa dos auxiliares (exercício 3 em diante), s"
            min={0}
            valor={meso.pausaS}
            onConfirmar={(n) => atualizar({ pausaS: n, ...(meso.pausaPrincipaisS === undefined && { pausaPrincipaisS: meso.pausaS }) })}
          />
          <CampoNumero
            rotulo="Tempo limite do aluno (min) — vazio = sem aviso"
            min={1}
            vazio="undefined"
            valor={meso.tempoLimiteMin}
            onConfirmar={(n) => atualizar({ tempoLimiteMin: n })}
          />
        </div>
      )}

      {aba === 'divisao' && <TabDivisao meso={meso} semana={semana} contexto={contexto} protegido={protegido} registros={registros} onAtualizar={atualizar} academiaId={alunoDoc?.academiaId} />}
      {aba === 'progressao' && contexto.primeiraEditavel > 1 && <p className="mb-3 text-sm text-amber-300">Semanas encerradas são só leitura: o que você mudar vale da semana atual em diante.</p>}
      {aba === 'progressao' && <TabProgressao filtroInicial={filtroVolume} mesoId={id} alunoId={alunoId} meso={meso} onAtualizar={atualizar} proposta={proposta} registros={registrosDocs.dados} historicoPronto={!registrosDocs.carregando && !registrosDocs.erro && !registrosDocs.cache} />}
      {aba === 'metodos' && <TabMetodos meso={meso} semana={semana} protegido={protegido} registros={registrosDocs.dados} onAtualizar={atualizar} />}
        </m.div>
      </AnimatePresence>
      </div>
      </div>
    </Pagina>
    </div>
  )
}
