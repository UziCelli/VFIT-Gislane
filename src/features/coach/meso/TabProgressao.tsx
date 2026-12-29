import { useMemo, useState, type KeyboardEvent } from 'react'
import type { PropostaFisio } from '../../fisio/propostaEditor'
import { semanaAtual } from '../../../lib/treino'
import { acimaDoLimite, fmtMin } from '../../../lib/tempo'
import { alvoDosTreinos, isometrico, LIMITE_ISOMETRIA_S, linhaIsometrica, OPCOES_ISOMETRIA_S, progressaoIsometrica, analisarProgressao, personalizadosIgnorados, prescreverSessao, preencherSemanas, aplicarNaBase, mesosIguais, removerDaReceita, cortesDeTempo, linhasDaTrava } from '../../../engine'
import type { AlvoVolume, CortesDeTempo, Meso, OpReceita, TipoPolimento } from '../../../engine'
import { metasPolimento, planejarPolimento, reconciliarPolimento, removerPolimento } from '../../../engine/polimento'
import { personalizados, voltarAoPadrao, type AlcancePadrao } from '../../../engine/personalizacao'
import { comPrescricoesRegistradas } from '../../../lib/prescricaoRegistrada'
import { docsParaLados, docsParaRegistrosReps, type RegistroDoc } from '../../../lib/conversores'
import { docsParaRegistrosKg } from '../../../lib/maquinaSerie'
import { corpoEhCarga } from '../../../lib/pesoCorporal'
import { doisLados } from '../../../lib/lados'
import { dataSP } from '../../aluno/mesoAtual'
import { collection, query, where } from 'firebase/firestore'
import { db } from '../../../lib/firebase'
import { useLista } from '../../../lib/hooks'
import { docParaMesoSeguro, type MesoSalvo } from '../../../lib/conversores'
import type { RegistroEvolucao } from '../../../lib/evolucao'
import GraficoVolume from './GraficoVolume'
import AnaliseVolume from './AnaliseVolume'
import { alvosVolume, type FiltroVolume } from './filtrosVolume'
import { escopoAjuste, prepararHistoricoVolume, prepararPlanoVolume, mudancasPrevia, nomeTreinos, resumo, tambemMuda } from './resumoVolume'
import { Botao, campoBase, Cartao, CampoNumero } from '../../../ui'
import { gravarPropria, linhasDoPadrao } from './progressaoPropria'
import { Chave } from '../../conta/ChavesAvisos'

type Onde = 'todos' | 'treinos' | 'exercicio' | 'fisio' | 'filtro'
type Modo = 'prog' | 'red' | 'pol'

const fmt = (n: number) => n.toFixed(1).replace('.', ',')

const TIPOS_POL: Record<TipoPolimento, [string, string]> = {
  degrau: ['Degrau (step)', 'Corta tudo de uma vez e mantém até o fim.'],
  expRapida: ['Exponencial rápida', 'A maior parte da queda já na 1ª semana; depois cai pouco.'],
  expLenta: ['Exponencial lenta', 'Cai bem no começo, mas de forma mais suave que a rápida.'],
  linear: ['Linear', 'Cai o mesmo tanto a cada semana até chegar ao total.'],
}

export default function TabProgressao({ filtroInicial, mesoId, alunoId, meso, onAtualizar, proposta = null, registros, historicoPronto }: { filtroInicial?: FiltroVolume | null; mesoId: string; alunoId: string; meso: Meso; onAtualizar: (patch: Partial<Meso>) => void; proposta?: PropostaFisio | null; registros: RegistroDoc[]; historicoPronto: boolean }) {
  const [filtro, setFiltro] = useState(filtroInicial)
  const [onde, setOnde] = useState<Onde>(proposta ? 'fisio' : filtro ? 'filtro' : 'todos')
  const ajustar = (f: FiltroVolume) => {
    setFiltro(f)
    setOnde('filtro')
    document.getElementById('ajuste-volume')?.scrollIntoView({ block: 'start' })
  }
  const padrao = meso.progressao.padrao ?? meso.progressao.auxiliares
  const proprias = meso.progressaoExercicio ?? {}
  const setPadrao = (l: (number | null)[][]) => onAtualizar({ progressao: { ...meso.progressao, padrao: l } })
  // Só a edição grava (#368): abrir/fechar não cria linha; voltar a igualar o padrão apaga a linha própria.
  const editarProprio = (slotId: string, l: (number | null)[][], iso: boolean) => {
    const novas = gravarPropria(proprias, slotId, l, iso ? null : linhasDoPadrao(meso.semanas, padrao, false))
    if (novas) onAtualizar({ progressaoExercicio: novas })
  }
  const voltarPadrao = (slotId: string) => {
    const { [slotId]: _, ...resto } = proprias
    onAtualizar({ progressaoExercicio: resto })
  }
  const [aberto, setAberto] = useState<string | null>(null)
  // Treino e geral: uma confirmação só, com o escopo; o exercício aberto que voltar ao padrão fecha.
  const voltarVarios = (alcance: AlcancePadrao, onde: string) => {
    const n = personalizados(meso, alcance).length
    if (!n || !confirm(n === 1 ? `Voltar ao padrão o exercício personalizado ${onde}?` : `Voltar ao padrão os ${n} exercícios personalizados ${onde}?`)) return
    const novo = voltarAoPadrao(meso, alcance).progressaoExercicio ?? {}
    onAtualizar({ progressaoExercicio: novo })
    if (aberto && !(aberto in novo)) setAberto(null)
  }
  const nGeral = personalizados(meso, { tipo: 'todos' }).length
  const vazia = () => Array.from({ length: 6 }, () => null)

  return (
    <div className="space-y-4">
      <div id="ajuste-volume" className="scroll-mt-16">
        <AjustarVolume filtro={filtro} onde={onde} setOnde={setOnde} meso={meso} onAtualizar={onAtualizar} proposta={proposta} registros={registros} historicoPronto={historicoPronto} />
      </div>
      <HistoricoDoAluno filtroInicial={filtro} ajustar={ajustar} mesoId={mesoId} alunoId={alunoId} meso={meso} />
      <TabelaProgressao
        titulo="Progressão padrão"
        linhas={padrao}
        onLinhas={setPadrao}
        acao={{ rotulo: 'Aplicar semana 1 em todas', fazer: () => confirm('Isso apaga as diferenças entre as semanas da progressão padrão. Continuar?') && setPadrao(padrao.map(() => [...(padrao[0] ?? vazia())])) }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-400">{nGeral ? `${nGeral} ${nGeral === 1 ? 'exercício personalizado' : 'exercícios personalizados'}. Os outros seguem a padrão.` : 'Todo exercício segue a padrão, a menos que você personalize.'}</p>
        {nGeral > 0 && <Botao className="shrink-0" onClick={() => voltarVarios({ tipo: 'todos' }, 'de todos os treinos')}>Voltar ao padrão geral</Botao>}
      </div>
      {meso.divisao.slice(0, meso.frequencia).map((slots, t) => (
        <Cartao key={t} className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Treino {t + 1}</h3>
            {personalizados(meso, { tipo: 'treino', treino: t + 1 }).length > 0 && (
              <Botao className="shrink-0" onClick={() => voltarVarios({ tipo: 'treino', treino: t + 1 }, `do Treino ${t + 1}`)}>Voltar ao padrão neste treino</Botao>
            )}
          </div>
          {slots.length === 0 && <p className="text-sm text-slate-500">Sem exercícios.</p>}
          {slots.map((slot) => {
            const iso = isometrico(slot)
            const propria = proprias[slot.slotId]
            if (!propria && aberto !== slot.slotId)
              return (
                <div key={slot.slotId} className="flex items-center justify-between gap-2 border-t border-slate-800 pt-2 first:border-0 first:pt-0">
                  <span className="min-w-0 break-words text-sm">{slot.nome}</span>
                  <Botao className="shrink-0" onClick={() => setAberto(slot.slotId)}>
                    Personalizar
                  </Botao>
                </div>
              )
            if (aberto !== slot.slotId)
              return (
                <div key={slot.slotId} className="flex items-center justify-between gap-2 border-t border-slate-800 pt-2 first:border-0 first:pt-0">
                  <span className="min-w-0 break-words text-sm">
                    {slot.nome}{' '}
                    <span className="ml-1 rounded-full border border-marca-500 px-2 py-0.5 text-xs text-marca-300">Personalizado</span>
                  </span>
                  <Botao className="shrink-0" aria-expanded={false} onClick={() => setAberto(slot.slotId)}>
                    Abrir
                  </Botao>
                </div>
              )
            return (
              <TabelaProgressao
                key={slot.slotId}
                onFechar={() => setAberto(null)}
                titulo={slot.nome}
                unidade={iso ? 's' : 'reps'}
                linhas={Array.from({ length: meso.semanas }, (_, w) => propria?.[w] ?? (iso ? linhaIsometrica() : [...(padrao[w] ?? vazia())]))}
                onLinhas={(l) => editarProprio(slot.slotId, l, iso)}
                acao={{ rotulo: iso ? 'Restaurar 3 × 30 s' : 'Voltar ao padrão', fazer: () => !propria ? setAberto(null) : confirm('Isso apaga a personalização deste exercício. Continuar?') && (iso ? editarProprio(slot.slotId, progressaoIsometrica(meso.semanas), true) : (voltarPadrao(slot.slotId), setAberto(null))) }}
              />
            )
          })}
        </Cartao>
      ))}
    </div>
  )
}

function AjustarVolume({ filtro, onde, setOnde, meso, onAtualizar, proposta, registros, historicoPronto }: { filtro?: FiltroVolume | null; onde: Onde; setOnde: (v: Onde) => void; meso: Meso; onAtualizar: (patch: Partial<Meso>) => void; proposta: PropostaFisio | null; registros: RegistroDoc[]; historicoPronto: boolean }) {
  const [modo, setModo] = useState<Modo>(proposta ? 'pol' : 'prog')
  const [reducao, setReducao] = useState('5')
  const [reducaoPol, setReducaoPol] = useState('40')
  const [pausas, setPausas] = useState<number[]>([])
  const [semPol, setSemPol] = useState<number[]>(proposta?.semanas ?? [meso.semanas])
  const [folga, setFolga] = useState(0)
  const [degraus, setDegraus] = useState<0 | 1 | 2>(0)
  const [minSeries, setMinSeries] = useState(1)
  const [minReps, setMinReps] = useState<number | undefined>(undefined)
  const [pctManual, setPctManual] = useState<Record<number, number>>({})
  const [tipoPol, setTipoPol] = useState<TipoPolimento>('degrau')
  const [de, setDe] = useState(() => {
    const atual = semanaAtual(meso, new Date())
    return onde === 'filtro' && atual.estado === 'durante' ? String(Math.max(2, Math.min(meso.semanas, atual.semana + 1))) : '2'
  })
  const [ate, setAte] = useState(String(meso.semanas))
  const [retorno, setRetorno] = useState('2')
  const selecionados = useMemo(() => filtro ? alvosVolume(meso, filtro) : [], [meso, filtro])
  const rotuloFiltro = filtro?.exercicio || filtro?.grupo
  const semAlvo = onde === 'filtro' && !selecionados.length
  const [treinosSel, setTreinosSel] = useState<number[]>([1])
  const [treino, setTreino] = useState('1')
  const [slotSel, setSlotSel] = useState('')

  const slots = meso.divisao[+treino - 1] ?? []
  const slotId = slots.some((x) => x.slotId === slotSel) ? slotSel : (slots[0]?.slotId ?? '')
  const pctSemana = meso.progressaoPct ?? 5
  // Treinos marcados que existem (a frequência pode ter caído depois de marcar).
  const treinosMarcados = useMemo(() => treinosSel.filter((t) => t <= meso.frequencia), [treinosSel, meso.frequencia])
  const semTreino = onde === 'treinos' && treinosMarcados.length === 0
  // Limite de tempo como trava (#383): só na progressão, com limite definido e a chave ligada. Desligada = só aviso.
  const limiteTrava = modo === 'prog' && meso.tempoTrava && meso.tempoLimiteMin != null ? meso.tempoLimiteMin : undefined

  const historico = useMemo(() => {
    const congelado = comPrescricoesRegistradas(meso, registros)
    const chave = (r: RegistroDoc) => `${r.semana}-${r.treino}`
    const porDia = new Map(registros.map(r => [chave(r), r]))
    return {
      meso: congelado,
      completos: new Set(registros.filter(r => r.realizado).map(chave)),
      // Até registro apenas iniciado protege a semana/treino contra uma mudança na prescrição.
      protegidos: new Set(registros.map(chave)),
      cargas: docsParaRegistrosKg(registros, congelado),
      reps: docsParaRegistrosReps(registros),
      lados: docsParaLados(registros),
      doisLados: (e: NonNullable<ReturnType<typeof prescreverSessao>>['exercicios'][number]) => doisLados(e.slot),
      semKgNoPlano: (e: NonNullable<ReturnType<typeof prescreverSessao>>['exercicios'][number]) => corpoEhCarga(e.slot.nome),
      semKg: (k: string, e: NonNullable<ReturnType<typeof prescreverSessao>>['exercicios'][number]) =>
        corpoEhCarga(e.slot.nome) || (porDia.get(k)?.pc?.[e.slot.slotId] ?? 0) > 0,
    }
  }, [meso, registros])
  const hoje = dataSP(new Date())

  // Prévia sempre atual: recalcula quando o meso ou algum parâmetro muda.
  const previa = useMemo(() => {
    const alvo: AlvoVolume | null = onde === 'filtro'
      ? selecionados.length ? { tipo: 'exercicios', slotIds: selecionados.map(s => s.slotId) } : null
      : onde === 'fisio' && proposta ? { tipo: 'exercicios', slotIds: proposta.slotIds } : onde === 'todos' ? { tipo: 'todos' } : onde === 'treinos' ? alvoDosTreinos(treinosMarcados) : { tipo: 'exercicio', slotId }
    if (!alvo) {
      // Seleção de treinos vazia: nada a aplicar (a prévia mostra o meso como está).
      const atual = resumo(meso)
      return { antes: atual, depois: atual, novo: meso, ignorados: 0, pol: [], igual: true, polSai: 0, analise: analisarProgressao(atual.map((x) => x.mov)), mudam: { semanas: [], treinos: [], exercicios: [] }, cortes: null }
    }
    const pol = modo === 'pol' && historicoPronto ? planejarPolimento(meso, { pct: Number(reducaoPol) || 0, semanas: semPol, alvo, tipo: tipoPol, degraus, folga, historico, hoje, pctPorSemana: pctManual, minSeries, minReps }) : null
    // Mudou a progressão: o polimento que partiu da versão antiga sai das semanas ainda não treinadas; reaplique-o a partir da nova base.
    const reconciliar = (m: Meso) => (historicoPronto ? reconciliarPolimento(meso, m, historico, hoje) : m)
    // Trava de tempo ligada: a operação guarda o limite e a prévia compara com a mesma ação sem a trava.
    const opProg: Extract<OpReceita, { tipo: 'prog' }> = { tipo: 'prog', pct: pctSemana, de: Math.max(+de, 2), ate: +ate, pausas, alvo, limite: meso.limiteReps ?? 15, ...(meso.tetoSeries != null && { teto: meso.tetoSeries }) }
    const comTrava = modo === 'prog' && limiteTrava != null ? aplicarNaBase(meso, { ...opProg, tempo: limiteTrava }) : null
    const cortes: CortesDeTempo | null = comTrava && limiteTrava != null ? cortesDeTempo(aplicarNaBase(meso, opProg), comTrava, limiteTrava) : null
    const novo =
      modo === 'prog'
        ? reconciliar(comTrava ?? aplicarNaBase(meso, opProg))
        : modo === 'red'
          ? reconciliar(aplicarNaBase(meso, { tipo: 'red', pct: Number(reducao) || 0, de: Math.max(+de, 2), ate: +ate, retorno: +retorno, alvo, limite: meso.limiteReps ?? 15, prog: pctSemana, ...(meso.tetoSeries != null && { teto: meso.tetoSeries }) }))
          : pol?.meso ?? meso
    const fonte = modo === 'pol' && historicoPronto ? historico.meso : undefined
    const depois = resumo(novo, fonte)
    return { antes: resumo(meso, fonte), depois, novo, ignorados: modo === 'pol' ? 0 : personalizadosIgnorados(meso, alvo, linhasDaTrava(meso)), pol: pol?.linhas ?? [], igual: mesosIguais(novo, meso), polSai: modo === 'pol' ? 0 : Object.keys(meso.polimentos ?? {}).length - Object.keys(novo.polimentos ?? {}).length, analise: analisarProgressao(depois.map((x) => x.mov)), mudam: mudancasPrevia(meso, novo), cortes }
  }, [meso, selecionados, modo, limiteTrava, pctSemana, reducao, reducaoPol, pausas, semPol, tipoPol, de, ate, retorno, onde, treinosMarcados, slotId, proposta, degraus, folga, historico, historicoPronto, hoje, pctManual, minSeries, minReps])

  // Chips de semana (como o seletor de séries do drop set): um clique liga/desliga.
  const alternar = (lista: number[], w: number) => (lista.includes(w) ? lista.filter((x) => x !== w) : [...lista, w].sort((a, b) => a - b))
  const chipsSemana = (semanas: number[], marcadas: number[], onClick: (w: number) => void, prefixo = 'S') => (
    <div className="flex flex-wrap gap-1.5">
      {semanas.map((w) => (
        <Botao key={w} aria-pressed={marcadas.includes(w)} tipo={marcadas.includes(w) ? 'primario' : undefined} onClick={() => onClick(w)}>
          {prefixo}{w}
        </Botao>
      ))}
    </div>
  )
  const semanasProg = Array.from({ length: meso.semanas }, (_, i) => i + 1).filter((w) => w >= Math.max(+de, 2) && w <= +ate)

  // Os valores automáticos são taxas adicionais, derivadas das metas da curva.
  const divisaoPol = metasPolimento(semPol, +reducaoPol || 0, tipoPol, pctManual)

  function aplicar() {
    const limite = meso.tempoLimiteMin
    const pior = Math.max(...previa.depois.map((x) => x.tempo))
    // Com a trava, a prévia já mostra o que ficou de fora e o que continua acima: sem confirmação extra.
    if (limiteTrava == null && limite && pior > limite && !confirm(`Vai passar do tempo limite: treino previsto ${fmtMin(pior)} (limite ${limite}). Aplicar mesmo assim?`)) return
    onAtualizar({ ...previa.novo, receita: previa.novo.receita, progressaoExercicio: previa.novo.progressaoExercicio ?? {} }) // `receita` explícito: some do editor quando não há
  }

  // Uma linha antes de aplicar: quais semanas, onde e a partir de qual semana.
  const ondeAlvo = onde === 'filtro' ? `${rotuloFiltro} · ${selecionados.length} na divisão`
    : onde === 'fisio' && proposta
    ? `${proposta.slotIds.length} ${proposta.slotIds.length === 1 ? 'exercício' : 'exercícios'} da proposta Físio`
    : onde === 'todos' ? 'todos os treinos' : onde === 'treinos' ? `só ${treinosMarcados.length === 1 ? 'o ' : ''}${nomeTreinos(treinosMarcados)}` : `só ${slots.find((x) => x.slotId === slotId)?.nome ?? 'o exercício'} (T${treino})`
  // Substituir a receita pode devolver ao normal exercícios fora do alvo (polimento de outros): a linha diz quais.
  const tambem = onde === 'todos' ? '' : tambemMuda(previa.mudam.exercicios, (e) =>
    onde === 'filtro' ? selecionados.some(s => s.slotId === e.slotId)
    : onde === 'fisio' && proposta ? proposta.slotIds.includes(e.slotId) : onde === 'treinos' ? treinosMarcados.includes(e.treino) : e.slotId === slotId)
  const ondeTexto = tambem ? `${ondeAlvo} · ${tambem}` : ondeAlvo
  // Semanas da linha = as que a prévia de fato muda (inclui o ajuste anterior que sai ao substituir a receita).
  const escopo = escopoAjuste(
    modo === 'prog' ? { modo, de: +de, ate: +ate, pausas }
      : modo === 'red' ? { modo, de: +de, ate: +ate }
        : { modo, semanas: semPol, referencias: Object.fromEntries(previa.pol.map((p) => [p.semana, p.semanaReferencia])) },
    meso.semanas,
    ondeTexto,
    previa.mudam.semanas,
  )

  const sel = `${campoBase} w-full px-2 py-1.5`
  const rot = 'grid gap-1 text-sm text-slate-400'
  const totalMov = previa.depois.reduce((s, x) => s + x.mov, 0)
  const totalAntes = previa.antes.reduce((s, x) => s + x.mov, 0)

  return (
    <Cartao>
      <h3 className="mb-2 font-semibold">Ajustar volume</h3>
      {onde === 'filtro' && <p className="mb-3 text-sm text-marca-300" role="status">
        <strong>{rotuloFiltro}</strong> · {selecionados.length ? filtro?.exercicio ? `${selecionados.length} na divisão` : selecionados.map(s => s.nome).join(' · ') : 'Sem exercício na divisão.'}
      </p>}
      {proposta && onde === 'fisio' && <p className="mb-3 rounded-xl border border-violet-500 bg-violet-950 p-3 text-sm text-violet-100">Proposta Físio: {proposta.motivo} Exercícios: {proposta.nomes.join(', ')}. Revise a prévia e toque em Aplicar alterações. Nada muda sem você aplicar.</p>}
      <div className="grid grid-cols-2 gap-3">
        <label className={`${rot} col-span-2`}>
          Modo
          <select value={modo} onChange={(e) => setModo(e.target.value as Modo)} className={sel}>
            <option value="prog">Progressão</option>
            <option value="red">Reduzir com volta gradual</option>
            <option value="pol">Polimento (semanas finais)</option>
          </select>
        </label>
        {modo !== 'pol' && (
          <>
            <CampoNumero rotulo="% por semana" min={0} valor={pctSemana} onConfirmar={(n) => onAtualizar({ progressaoPct: n })} />
            <CampoNumero rotulo="Limite de reps por série" min={1} valor={meso.limiteReps ?? 15} onConfirmar={(n) => onAtualizar({ limiteReps: n })} />
            <CampoNumero rotulo="Teto de séries por exercício — vazio = sem teto" min={1} max={6} vazio="undefined" valor={meso.tetoSeries} onConfirmar={(n) => onAtualizar({ tetoSeries: n })} />
            <p className="col-span-2 text-xs text-slate-400">{meso.tetoSeries == null ? 'Sem teto definido: a progressão distribui como antes (até 6 séries). Escolha um valor para usar séries com reps iguais ou pares. ' : 'Ficha com mais séries que o teto é mantida: só não ganha série nova. '}Vale no próximo cálculo; o que já foi aplicado não muda.</p>
          </>
        )}
        {modo === 'prog' && meso.tempoLimiteMin != null && (
          <div className="col-span-2 flex min-h-11 items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-100">Limite de tempo trava a progressão</p>
              <p className="text-xs text-slate-400">{meso.tempoLimiteMin} min. Desligado: só avisa. Ligado: avanços que não cabem ficam de fora, sem cortar o que já existe.</p>
            </div>
            <Chave ligada={!!meso.tempoTrava} rotulo="Limite de tempo trava a progressão" onChange={(v) => onAtualizar({ tempoTrava: v ? true : undefined })} />
          </div>
        )}
        {modo === 'red' && (
          <>
            <CampoNumero rotulo="% de redução" min={0} valor={+reducao || 0} onConfirmar={(n) => setReducao(String(n))} />
            <CampoNumero rotulo="Semanas de volta" min={0} max={meso.semanas} valor={+retorno} onConfirmar={(n) => setRetorno(String(n))} />
          </>
        )}
        {modo === 'pol' && (
          <>
            <label className={`${rot} col-span-2`}>
              Tipo de polimento
              <select value={tipoPol} onChange={(e) => setTipoPol(e.target.value as TipoPolimento)} className={sel}>
                {Object.entries(TIPOS_POL).map(([v, [nome]]) => (
                  <option key={v} value={v}>{nome}</option>
                ))}
              </select>
              <span className="text-xs text-slate-500">{TIPOS_POL[tipoPol][1]}</span>
            </label>
            <CampoNumero rotulo="% de redução na última semana" min={0} max={90} valor={+reducaoPol || 0} onConfirmar={(n) => { setReducaoPol(String(n)); setPctManual({}) }} />
            <CampoNumero rotulo="Mínimo de séries" min={1} max={6} valor={minSeries} onConfirmar={setMinSeries} />
            <label className={rot}>Ajustar reps
              <select value={minReps === undefined ? 'nao' : 'sim'} onChange={e => setMinReps(e.target.value === 'sim' ? 1 : undefined)} className={sel}>
                <option value="nao">Preservar reps</option><option value="sim">Definir mínimo</option>
              </select>
            </label>
            {minReps !== undefined && <CampoNumero rotulo="Mínimo de reps por série" min={1} valor={minReps} onConfirmar={setMinReps} />}
            <label className={`${rot} col-span-2`}>
              Esforço (folga orientada pelo coach)
              <select value={folga} onChange={(e) => setFolga(Number(e.target.value))} className={sel}>
                <option value={0}>Sem orientação extra</option>
                {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>Encerrar com cerca de {n} {n === 1 ? 'repetição em reserva' : 'repetições em reserva'}</option>)}
              </select>
              <span className="text-xs">É uma orientação, não uma medição. Com folga ou carga menor, os exercícios elegíveis ficam sem dropset e rest-pause.</span>
            </label>
            <label className={`${rot} col-span-2`}>
              Carga sugerida
              <select value={degraus} onChange={(e) => setDegraus(Number(e.target.value) as 0 | 1 | 2)} className={sel}>
                <option value={0}>Manter a carga de referência</option>
                <option value={1}>Descer 1 degrau</option>
                <option value={2}>Descer 2 degraus</option>
              </select>
              <span className="text-xs">Não aumenta reps para compensar a carga menor. A carga menor é uma sugestão, se houver um degrau válido.</span>
            </label>
            <div className={`${rot} col-span-2`}>
              Semanas de polimento
              {chipsSemana(Array.from({ length: meso.semanas - 1 }, (_, i) => i + 2), semPol, (w) => { setSemPol(alternar(semPol, w)); setPctManual({}) })}
              <span className="text-xs text-slate-500">
                O polimento corta séries primeiro e depois ajusta as reps, sem mudar a progressão normal.
                {tipoPol !== 'degrau' && semPol.length < 2 && ' Marque 2 ou mais semanas seguidas para ver a diferença entre os tipos.'}
              </span>
            </div>
            {semPol.length > 0 && (
              <div className={`${rot} col-span-2`}>
                <span className="flex items-center justify-between gap-2">
                  Corte adicional por semana (%)
                  {Object.keys(pctManual).length > 0 && (
                    <button type="button" className="toque text-xs text-marca-300 underline" onClick={() => setPctManual({})}>voltar ao automático</button>
                  )}
                </span>
                <div className="grid grid-cols-3 gap-3">
                  {divisaoPol.map(({ semana: w, adicional, acumulado }) => (
                    <CampoNumero key={w} rotulo={`S${w} · meta acumulada ${fmt(acumulado)}%`} min={0} max={100} valor={Math.round(adicional * 10) / 10} onConfirmar={(n) => setPctManual({ ...pctManual, [w]: n })} />
                  ))}
                </div>
                <span className="text-xs text-slate-400">Cada corte incide sobre a meta restante. Com ajustes manuais, a meta final pode mudar.</span>
              </div>
            )}
          </>
        )}
        {modo !== 'pol' && (
          <>
            <CampoNumero rotulo="Da semana" min={1} max={meso.semanas} valor={+de} onConfirmar={(n) => setDe(String(n))} />
            <CampoNumero rotulo="Até a semana" min={1} max={meso.semanas} valor={+ate} onConfirmar={(n) => setAte(String(n))} />
          </>
        )}
        {modo === 'prog' && semanasProg.length > 0 && (
          <div className={`${rot} col-span-2`}>
            Pausar a progressão nas semanas
            {chipsSemana(semanasProg, pausas, (w) => setPausas(alternar(pausas, w)))}
            <span className="text-xs text-slate-500">A semana pausada repete o volume da anterior; depois a progressão continua dali.</span>
          </div>
        )}
        <label className={`${rot} col-span-2`}>
          Onde
          <select value={onde} onChange={(e) => setOnde(e.target.value as typeof onde)} className={sel}>
            <option value="todos">Todos os exercícios</option>
            <option value="treinos">Escolher treinos</option>
            <option value="exercicio">Um exercício</option>
            {filtro && <option value="filtro">Do gráfico · {rotuloFiltro}</option>}
            {proposta && <option value="fisio">Exercícios da proposta Físio</option>}
          </select>
        </label>
        {onde === 'treinos' && (
          <div className={`${rot} col-span-2`}>
            Treinos
            {chipsSemana(Array.from({ length: meso.frequencia }, (_, i) => i + 1), treinosMarcados, (t) => setTreinosSel(alternar(treinosMarcados, t)), 'T')}
            <span className="text-xs text-slate-500">{semTreino ? 'Nenhum treino marcado.' : 'Os treinos não marcados ficam iguais.'}</span>
          </div>
        )}
        {onde === 'exercicio' && (
          <label className={rot}>
            Treino
            <select value={treino} onChange={(e) => setTreino(e.target.value)} className={sel}>
              {Array.from({ length: meso.frequencia }, (_, i) => (
                <option key={i} value={i + 1}>T{i + 1}</option>
              ))}
            </select>
          </label>
        )}
        {onde === 'exercicio' && (
          <label className={rot}>
            Exercício
            <select value={slotId} onChange={(e) => setSlotSel(e.target.value)} className={sel}>
              {slots.map((x, i) => (
                <option key={x.slotId} value={x.slotId}>{i + 1}. {x.nome}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p className="mt-3 text-xs text-slate-400">Isometria progride em segundos: passando de 60 s abre outra série (até 6); se você já prescreveu mais de 60 s, só aumenta o tempo. O gráfico de movimentos inclui apenas exercícios com repetições.</p>
      {previa.polSai > 0 && <p className="mt-3 text-sm text-amber-200">A progressão mudou: o polimento de {previa.polSai} treino(s) ainda não treinado(s) sai e deve ser reaplicado a partir da nova base.</p>}
      {modo !== 'pol' && !historicoPronto && Object.keys(meso.polimentos ?? {}).length > 0 && <p className="mt-3 text-sm text-amber-200">Aguarde os registros para ajustar a progressão com polimento aplicado.</p>}
      {modo === 'pol' && !historicoPronto && <p className="mt-3 text-sm text-amber-200">Conecte-se e aguarde os registros para proteger treinos já iniciados.</p>}
      {modo === 'pol' && previa.pol.length > 0 && (
        <ul className="mt-3 space-y-2 text-sm">
          {previa.pol.map(p => <li key={p.semana}>
            <strong>S{p.semana}:</strong> meta de redução {fmt(p.metaPct)}% (não é a queda realizada) · {p.plano} → {p.aplicado} séries no alvo · semana estimada {fmtMin(p.tempoAntes)} → {fmtMin(p.tempoDepois)}.
            {' '}{p.metaKg == null ? 'Base: plano, sem histórico completo comparável em kg.' : `Base: ${p.base.map(w => `S${w}`).join(', ')} (registros completos). Meta ≈ ${fmt(p.metaKg)} kg; estimativa ≈ ${fmt(p.previstoKg!)} kg após o degrau (estimativa pela média e pelo tipo de aparelho), em ${p.medidos} exercício(s) com histórico em kg; os demais seguem a base do plano.`}
            {p.metaKg != null && ` Diferença prevista da meta: ${fmt(p.previstoKg! - p.metaKg)} kg.`}
            {p.unidades.map(u => <span key={u.nome}> {u.nome}: base {fmt(u.base)}, meta {fmt(u.meta)}, previsto {fmt(u.previsto)} · redução prevista {fmt(u.base ? (1 - u.previsto / u.base) * 100 : 0)}% · diferença {fmt(u.previsto - u.meta)} · cobertura {u.cobertura}/{u.total} exercícios selecionados.</span>)}
            {p.tempos.map(t => <span key={t.treino}> T{t.treino}: plano {fmtMin(t.plano)}, referência S{p.semanaReferencia} {fmtMin(t.referencia)}, previsto {fmtMin(t.previsto)}.{t.previsto >= t.plano && ' Não encurtou frente ao plano.'}{t.previsto >= t.referencia && ' Não encurtou frente à referência.'}</span>)}
            {p.aumentos.length > 0 && <span className="text-amber-200"> Previsão aumentou em relação à semana anterior ({p.aumentos.join(', ')}); os limites impediram evitar o aumento.</span>}
            {p.dropsProtegidos > 0 && ` ${p.dropsProtegidos} etapa(s) de dropset em itens preservados incluída(s) nos movimentos.`}
            {p.semIntensificadores > 0 && ` ${p.semIntensificadores} exercício(s) sem métodos individuais nesta sessão.`}
            {p.metaPct > 0 && p.tempoDepois >= p.tempoAntes && <span className="text-amber-200"> A semana não ficou mais curta que o plano futuro.</span>}
            {p.metaPct > 0 && p.tempoReferencia > 0 && p.tempoDepois >= p.tempoReferencia && <span className="text-amber-200"> Não ficou mais curta que a S{p.semanaReferencia} ({fmtMin(p.tempoReferencia)}).</span>}
            {p.semSeries.length > 0 && <span className="text-amber-200"> Sem séries na prescrição original da semana: {p.semSeries.join('; ')}.</span>}
            {p.ignorados > 0 && ` ${p.ignorados} item(ns) intacto(s), fora do polimento: histórico, sessão editada ou método não compatível. Sua redução não é transferida aos demais; isso pode limitar o resultado semanal.`}
          </li>)}
        </ul>
      )}
      <GraficoVolume antes={previa.antes.map((x) => x.mov)} depois={previa.depois.map((x) => x.mov)} analise={previa.analise} />
      <table className="mt-3 w-full text-sm">
        <thead>
          <tr className="text-left text-slate-400">
            <th className="font-normal">Sem</th>
            <th className="font-normal">Movimentos</th>
            <th className="font-normal">Variação</th>
            <th className="text-right font-normal">Tempo</th>
          </tr>
        </thead>
        <tbody>
          {previa.depois.map((d, i) => {
            const a = previa.antes[i]
            const var_ = i === 0 || !previa.depois[i - 1].mov ? null : (d.mov / previa.depois[i - 1].mov - 1) * 100
            return (
              <tr key={i} className={d.mov !== a.mov || d.tempo !== a.tempo ? 'text-amber-300' : ''}>
                <td className="text-slate-400">S{i + 1}</td>
                <td>{d.mov}</td>
                <td>{var_ === null ? '—' : `${var_ > 0 ? '+' : ''}${fmt(var_)}%`}</td>
                <td className={`text-right font-bold ${acimaDoLimite(d.tempo, meso.tempoLimiteMin) ? 'text-red-400' : ''}`}>{fmtMin(d.tempo)}</td>
              </tr>
            )
          })}
          <tr className={`border-t border-slate-800 font-semibold ${totalMov !== totalAntes ? 'text-amber-300' : ''}`}>
            <td>Total</td>
            <td>{totalMov}</td>
            <td />
            <td />
          </tr>
        </tbody>
      </table>
      {previa.cortes && limiteTrava != null && <CortesTempo cortes={previa.cortes} limite={limiteTrava} />}
      {previa.ignorados > 0 && <p className="mt-3 text-xs text-slate-400">{previa.ignorados} {previa.ignorados === 1 ? 'exercício personalizado não foi alterado' : 'exercícios personalizados não foram alterados'}.</p>}
      <p className={`mt-3 text-sm ${semTreino ? 'text-amber-200' : previa.igual ? 'text-slate-400' : ''}`} data-testid="escopo-ajuste" aria-live="polite">
        {semAlvo ? 'Selecione outro alvo no gráfico.' : semTreino ? 'Marque ao menos um treino para aplicar.' : previa.igual ? 'Nada muda com essas opções.' : escopo}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Botao tipo="primario" disabled={semAlvo || semTreino || previa.igual || (modo !== 'pol' && !historicoPronto && Object.keys(meso.polimentos ?? {}).length > 0)} onClick={aplicar}>
          Aplicar alterações
        </Botao>
        {modo !== 'pol' && (meso.receita?.ops.length ?? 0) > 0 && (
          <div className="basis-full text-xs text-slate-400">
            Semana base = S1. Cada aplicação recalcula a partir dela, sem acumular. Aplicado:
            <ul className="mt-1 space-y-1">
              {meso.receita!.ops.map((o, i) => (
                <li key={i} className="flex items-center justify-between gap-2">
                  <span>{o.tipo === 'prog' ? `Progressão ${o.pct}% · S${o.de}–S${o.ate}${o.pausas.length ? ` · pausa ${o.pausas.map((w) => `S${w}`).join(', ')}` : ''}${o.tempo != null ? ` · até ${o.tempo} min` : ''}` : `Redução ${o.pct}% · S${o.de}–S${o.ate} · volta ${o.retorno} sem.`}{o.alvo.tipo === 'treino' ? ` · T${o.alvo.treino}` : o.alvo.tipo === 'treinos' ? ` · ${nomeTreinos(o.alvo.treinos)}` : ''}</span>
                  <Botao disabled={!historicoPronto && Object.keys(meso.polimentos ?? {}).length > 0} onClick={() => { const n = historicoPronto ? reconciliarPolimento(meso, removerDaReceita(meso, i), historico, hoje) : removerDaReceita(meso, i); onAtualizar({ ...n, receita: n.receita, progressaoExercicio: n.progressaoExercicio ?? {} }) }}>Desfazer</Botao>
                </li>
              ))}
            </ul>
          </div>
        )}
        {modo === 'pol' && historicoPronto && Object.keys(meso.polimentos ?? {}).length > 0 && (
          <Botao onClick={() => confirm('Remover o polimento das semanas que ainda não foram treinadas?') && onAtualizar({ polimentos: removerPolimento(meso, historico, hoje).polimentos })}>
            Remover polimento
          </Botao>
        )}
      </div>
    </Cartao>
  )
}

// Prévia da trava de tempo: avanços que ficaram de fora (agrupados por semana e treino) e treinos que já passam do
// limite. Listas curtas: o resto vira "e mais N".
const MAX_LINHAS = 6
function CortesTempo({ cortes, limite }: { cortes: CortesDeTempo; limite: number }) {
  const grupos = new Map<string, { semana: number; treino: number; nomes: string[] }>()
  for (const s of cortes.segurados) {
    const k = `${s.semana}-${s.treino}`
    const g = grupos.get(k) ?? { semana: s.semana, treino: s.treino, nomes: [] }
    g.nomes.push(s.nome)
    grupos.set(k, g)
  }
  const segurados = [...grupos.values()]
  const mais = (n: number) => n > MAX_LINHAS && <li>e mais {n - MAX_LINHAS}</li>
  return (
    <div className="mt-3 space-y-2" data-testid="trava-tempo" aria-live="polite">
      <p className="text-sm font-semibold">Limite de {limite} min</p>
      {!segurados.length && !cortes.acima.length && <p className="text-xs text-slate-400">Todos os avanços cabem no limite.</p>}
      {segurados.length > 0 && (
        <div>
          <p className="text-sm">Avanços que ficaram de fora</p>
          <ul className="mt-1 space-y-1 text-xs text-slate-400">
            {segurados.slice(0, MAX_LINHAS).map((g) => (
              <li key={`${g.semana}-${g.treino}`}>Semana {g.semana} · Treino {g.treino}: {g.nomes.join(', ')} sem avanço para caber em {limite} min</li>
            ))}
            {mais(segurados.length)}
          </ul>
        </div>
      )}
      {cortes.acima.length > 0 && (
        <div>
          <p className="text-sm text-amber-200">Já passam do limite. Nada foi cortado.</p>
          <ul className="mt-1 space-y-1 text-xs text-slate-400">
            {cortes.acima.slice(0, MAX_LINHAS).map((a) => (
              <li key={`${a.semana}-${a.treino}`}>Semana {a.semana} · Treino {a.treino}: {fmtMin(a.tempo)}, {a.excesso} min acima do limite</li>
            ))}
            {mais(cortes.acima.length)}
          </ul>
        </div>
      )}
    </div>
  )
}

function TabelaProgressao({
  titulo,
  linhas,
  onLinhas,
  acao,
  unidade = 'reps',
  onFechar,
}: {
  onFechar?: () => void
  titulo: string
  unidade?: 'reps' | 's'
  linhas: (number | null)[][]
  onLinhas: (linhas: (number | null)[][]) => void
  acao: { rotulo: string; fazer: () => void }
}) {
  const setCelula = (w: number, s: number, val: number | null) => {
    const tab = linhas.map((r) => [...r])
    tab[w - 1][s - 1] = val == null ? null : Math.min(unidade === 's' ? LIMITE_ISOMETRIA_S : Infinity, Math.max(1, Math.round(val)))
    onLinhas(tab)
  }
  // Enter: vai para a próxima série da mesma semana; no fim da linha, para a 1ª série da semana seguinte.
  const proxima = (e: KeyboardEvent<HTMLInputElement>, w: number, s: number) => {
    e.preventDefault()
    const alvo = s < 6 ? [w, s + 1] : [w + 1, 1]
    const prox = e.currentTarget.closest('table')?.querySelector<HTMLInputElement>(`[data-celula="${alvo[0]}-${alvo[1]}"]`)
    if (prox) { prox.focus(); prox.select() } else e.currentTarget.blur()
  }
  const copiarAnterior = (w: number) => onLinhas(linhas.map((r, i) => (i === w - 1 ? [...linhas[w - 2]] : r)))
  return (
    <Cartao>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{titulo} · {unidade === 's' ? 'segundos por série' : 'reps'}</h3>
        <div className="flex items-center gap-2">
          <Botao onClick={acao.fazer}>{acao.rotulo}</Botao>
          {onFechar && <button type="button" aria-label="Fechar" onClick={onFechar} className="grid size-11 place-items-center rounded-xl text-slate-400 hover:text-slate-100">✕</button>}
        </div>
      </div>
      {onFechar && <PreencherRapido semanas={linhas.length} iso={unidade === 's'} onAplicar={(series, reps, sem) => onLinhas(preencherSemanas(linhas, series, unidade === 's' ? Math.min(LIMITE_ISOMETRIA_S, reps) : reps, sem))} />}
      <div className="overflow-x-auto">
      <table className="mx-auto border-separate border-spacing-x-0.5 border-spacing-y-1 text-sm @2xl:mx-0 @2xl:w-full @2xl:border-spacing-2">
        <thead>
          <tr>
            <th className="text-left text-slate-400">
              <span className="@2xl:hidden">Sem</span>
              <span className="hidden @2xl:inline">Semana</span>
            </th>
            {Array.from({ length: 6 }, (_, i) => i + 1).map((s) => (
              <th key={s} className="text-center font-normal text-slate-400 @2xl:text-left">
                <span className="@2xl:hidden">S{s}</span>
                <span className="hidden @2xl:inline">Série {s}</span>
              </th>
            ))}
            <th className="hidden @2xl:table-cell" />
          </tr>
        </thead>
        <tbody>
          {linhas.map((linha, i) => {
            const w = i + 1
            return (
              <tr key={w}>
                <td className="text-slate-400">
                  <span className="@2xl:hidden">S{w}</span>
                  <span className="hidden @2xl:inline">{w}</span>
                  {w > 1 && (
                    <button type="button" aria-label="Copiar anterior" onClick={() => copiarAnterior(w)} className="grid size-11 place-items-center text-marca-300 @2xl:hidden">
                      ↑
                    </button>
                  )}
                </td>
                {linha.map((v, j) => (
                  <td key={j}>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      data-celula={`${w}-${j + 1}`}
                      aria-label={`${titulo}, semana ${w}, série ${j + 1}, ${unidade}`}
                      value={v ?? ''}
                      onFocus={(e) => e.currentTarget.select()}
                      onKeyDown={(e) => e.key === 'Enter' && proxima(e, w, j + 1)}
                      onChange={(e) => {
                        const d = e.target.value.replace(/\D/g, '')
                        setCelula(w, j + 1, d === '' ? null : Number(d))
                      }}
                      className={`${campoBase} w-11 px-0 py-1 text-center @2xl:w-16 @2xl:px-2 @2xl:text-left outline-none focus:border-marca-500`}
                    />
                  </td>
                ))}
                <td className="hidden @2xl:table-cell">
                  {w > 1 && (
                    <Botao onClick={() => copiarAnterior(w)} className="text-xs">
                      Copiar anterior
                    </Botao>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      </div>
    </Cartao>
  )
}

// Preenche várias semanas de uma vez: séries × reps nas semanas marcadas.
// Isometria (`iso`): segundos, com atalhos de 15 em 15 s (15…180); o campo aceita outro valor até o teto técnico.
function PreencherRapido({ semanas, iso, onAplicar }: { semanas: number; iso?: boolean; onAplicar: (series: number, reps: number, semanas: number[]) => void }) {
  const todas = Array.from({ length: semanas }, (_, i) => i + 1)
  const [series, setSeries] = useState(3)
  const [reps, setReps] = useState(iso ? 30 : 10)
  const [marcadas, setMarcadas] = useState<number[]>(todas)
  return (
    <div className="mb-3 space-y-2 rounded-xl border border-slate-800 p-3">
      <p className="text-sm font-semibold">Preencher rápido</p>
      <div className="grid grid-cols-2 gap-3">
        <CampoNumero rotulo="Séries" min={1} max={6} valor={series} onConfirmar={setSeries} />
        <CampoNumero rotulo={iso ? 'Segundos' : 'Reps'} min={1} max={iso ? LIMITE_ISOMETRIA_S : undefined} valor={reps} onConfirmar={setReps} />
      </div>
      {iso && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Segundos por série">
          {OPCOES_ISOMETRIA_S.map((s) => (
            <Botao key={s} aria-pressed={reps === s} tipo={reps === s ? 'primario' : undefined} onClick={() => setReps(s)}>{s} s</Botao>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {todas.map((w) => (
          <Botao key={w} aria-pressed={marcadas.includes(w)} tipo={marcadas.includes(w) ? 'primario' : undefined} onClick={() => setMarcadas(marcadas.includes(w) ? marcadas.filter((x) => x !== w) : [...marcadas, w].sort((a, b) => a - b))}>
            S{w}
          </Botao>
        ))}
      </div>
      <Botao tipo="primario" disabled={!marcadas.length} onClick={() => onAplicar(series, reps, marcadas)}>Aplicar</Botao>
    </div>
  )
}

// Mesos anteriores do aluno + o rascunho deste (tracejado), para ver de onde a progressão parte.
function HistoricoDoAluno({ filtroInicial, ajustar, mesoId, alunoId, meso }: { filtroInicial?: FiltroVolume | null; ajustar: (f: FiltroVolume) => void; mesoId: string; alunoId: string; meso: Meso }) {
  const mesosL = useLista<MesoSalvo & { id: string }>(useMemo(() => query(collection(db, 'mesos'), where('alunoId', '==', alunoId || '-')), [alunoId]))
  const regsL = useLista<RegistroEvolucao>(useMemo(() => query(collection(db, 'registros'), where('alunoId', '==', alunoId || '-')), [alunoId]))
  const mesos = useMemo(() => mesosL.dados.flatMap((d) => { const m = docParaMesoSeguro(d); return m ? [{ id: d.id, meso: m, nome: d.nome }] : [] }), [mesosL.dados])
  const salvo = useMemo(() => prepararHistoricoVolume(mesos, regsL.dados), [mesos, regsL.dados])
  const regsMeso = useMemo(() => regsL.dados.filter(r => r.mesoId === mesoId), [regsL.dados, mesoId])
  // Agenda e receita não entram na leitura de exercícios e séries. Pausas/teto podem alterar métodos no polimento.
  const plano = useMemo(() => prepararPlanoVolume({ id: mesoId, meso }, regsMeso), [
    mesoId, regsMeso, meso.inicio, meso.semanas, meso.frequencia, meso.divisao, meso.trocas, meso.adicoes,
    meso.ordens, meso.sessoes, meso.prescricoesRegistradas, meso.prescricoesAnteriores, meso.progressao,
    meso.progressaoExercicio, meso.polimentos, meso.metodos, meso.pausaS, meso.pausaPrincipaisS, meso.tempoLimiteMin,
  ])
  const historico = useMemo(() => ({
    ...salvo,
    planos: salvo.planos.map(p => p.id === mesoId ? plano : p)
      .sort((a, b) => a.plano.inicio.localeCompare(b.plano.inicio)),
  }), [salvo, mesoId, plano])
  if (!alunoId) return null
  if (mesosL.erro || regsL.erro) return <p role="alert">Não foi possível carregar o histórico.</p>
  if (mesosL.carregando || regsL.carregando) return <p>Carregando histórico…</p>
  if (!historico.planos.length) return null
  return <AnaliseVolume uid={alunoId} historico={historico} registros={regsL.dados} alvo={{ id: mesoId, meso }}
    rascunho={mesoId} filtroInicial={filtroInicial} ajustar={ajustar} />
}
