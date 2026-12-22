import { useMemo, useState, type ReactNode } from 'react'
import { versaoProprios } from '../../../lib/catalogoProprio'
import { notaVolume, textoVolume, type MesoEvolucao, type RegistroEvolucao } from '../../../lib/evolucao'
import { Botao, campoBase, Cartao, classesOpcao } from '../../../ui'
import { alvosVolume, filtroDaSemana, inicial, opcoesVolume, periodosVolume, periodosPersonalizados, type FiltroVolume } from './filtrosVolume'
import GraficoVolumeHistorico from './GraficoVolumeHistorico'
import NotasVolume from './NotasVolume'
import { blocosHistorico, type HistoricoVolume } from './resumoVolume'

const kg = (v: number) => `${Math.round(v).toLocaleString('pt-BR')} kg`
const campo = `${campoBase} min-h-11 w-full min-w-0 px-2`
const apoio = 'text-xs text-slate-400'
const ordenado = (xs: string[]) => xs.sort((a, b) => a.localeCompare(b, 'pt-BR'))

export default function AnaliseVolume({ uid, historico, registros, alvo, rascunho, rotuloInicial = 1, filtroInicial, ajustar, carga }: {
  uid: string
  historico: HistoricoVolume
  registros: RegistroEvolucao[]
  alvo?: MesoEvolucao
  rascunho?: string
  rotuloInicial?: number
  filtroInicial?: FiltroVolume | null
  ajustar: (f: FiltroVolume) => void
  carga?: (f: FiltroVolume) => ReactNode
}) {
  const [f, setFiltro] = useState(filtroInicial ?? inicial)
  const [personalizado, setPersonalizado] = useState(!!filtroInicial?.personalizado)
  const [inicio, setInicio] = useState(filtroInicial?.personalizado?.inicio ?? '')
  const [dataFim, setDataFim] = useState(filtroInicial?.personalizado?.fim ?? '')
  const [notas, setNotas] = useState(false)
  const versao = versaoProprios()
  const { opcoes, gravados } = useMemo(() => opcoesVolume(historico.planos, registros), [historico.planos, registros, versao])
  const grupos = ordenado([...new Set([...opcoes.values()].map(o => o.grupo))])
  const nomes = ordenado([...opcoes.keys()].filter(n => !f.grupo || opcoes.get(n)?.grupo === f.grupo))
  const maquinas = [...(opcoes.get(f.exercicio)?.aparelhos ?? [])]
  const { grupo, exercicio, aparelho: ref } = f
  const blocos = useMemo(() => blocosHistorico(historico, undefined, rascunho)
    .map((b, i) => ({ ...b, rotulo: `M${i + rotuloInicial}` })), [historico, rascunho, rotuloInicial])
  const filtrados = useMemo(() => {
    const incluir = filtroDaSemana({ grupo, exercicio, aparelho: ref, semanas: 0 }, gravados)
    if (!incluir) return blocos
    return blocosHistorico(historico, incluir, rascunho).map((b, i) => ({ ...b, rotulo: blocos[i].rotulo }))
  }, [blocos, historico, rascunho, gravados, grupo, exercicio, ref, versao])
  const semanas = blocos.flatMap(b => b.feito)
  const fim = semanas.map(v => v != null).lastIndexOf(true) + 1
  const recorteDatas = useMemo(() => personalizado ? periodosPersonalizados(historico.planos, registros, rascunho, filtroDaSemana(f, gravados), inicio, dataFim) : null, [personalizado, historico.planos, registros, rascunho, gravados, f.grupo, f.exercicio, f.aparelho, inicio, dataFim])
  const { atual, anterior, pct, grafico: graficoOriginal } = recorteDatas ?? periodosVolume(filtrados, fim ? f.semanas : 0, fim)
  const grafico = recorteDatas ? graficoOriginal.map(b => ({ ...b, rotulo: blocos[Number(b.rotulo.slice(1)) - 1]?.rotulo ?? b.rotulo })) : graficoOriginal
  const filtroAtual = personalizado && recorteDatas ? { ...f, personalizado: { inicio, fim: dataFim } } : { ...f, personalizado: undefined }
  const nome = f.exercicio || f.grupo || 'Todos os grupos'
  const aparelho = opcoes.get(f.exercicio)?.aparelhos.get(f.aparelho)
  const total = (p: { total: number; estimado: number; sem: number }) => textoVolume({ volumeKg: p.total - p.estimado, volumeEstimadoKg: p.estimado, semEquivalencia: p.sem }, kg)
  const nota = notaVolume(atual.estimado, atual.sem, atual.total - atual.estimado)
  const recorte = [nome, aparelho, atual.periodo, atual.n || atual.sem ? total(atual) : 'Sem carga'].filter(Boolean).join(' · ')
  const selecionado = !!(f.exercicio || f.grupo)
  const podeAjustar = alvo && selecionado && alvosVolume(alvo.meso, f).length > 0
  return (
    <Cartao className="space-y-3">
      <div>
        <h2 className="text-base font-bold">Volume de carga</h2>
        <p className={apoio}>Carga × repetições · por semana de treino</p>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={apoio}>Grupo muscular
          <select className={campo} value={f.grupo} onChange={e => setFiltro({ ...f, grupo: e.target.value, exercicio: '', aparelho: '' })}>
            <option value="">Todos os grupos</option>
            {grupos.map(g => <option key={g}>{g}</option>)}
          </select>
        </label>
        <label className={apoio}>Exercício no gráfico
          <select className={campo} value={f.exercicio} onChange={e => {
            const exercicio = e.target.value
            setFiltro({ ...f, exercicio, aparelho: [...(opcoes.get(exercicio)?.aparelhos.keys() ?? [])].at(-1) ?? '' })
          }}>
            <option value="">Todos os exercícios</option>
            {nomes.map(n => <option key={n}>{n}</option>)}
          </select>
        </label>
        {maquinas.length > 1 && <label className={apoio}>Aparelho no gráfico
          <select className={campo} value={f.aparelho} onChange={e => setFiltro({ ...f, aparelho: e.target.value })}>
            {maquinas.map(([ref, n], i) => <option key={ref} value={ref}>{i + 1} · {n}</option>)}
          </select>
        </label>}
      </div>
      <div role="group" aria-label="Semanas no gráfico" className="grid grid-cols-2 gap-1 sm:grid-cols-5">
        {[2, 4, 8, 0].map(n => (
          <button key={n} type="button" aria-pressed={!personalizado && f.semanas === n} className={classesOpcao(!personalizado && f.semanas === n, 'min-h-11 rounded-lg text-sm')}
            onClick={() => { setPersonalizado(false); setFiltro({ ...f, semanas: n, personalizado: undefined }) }}>{n ? `${n} sem.` : 'Todas'}</button>
        ))}
        <button type="button" aria-pressed={personalizado} className={classesOpcao(personalizado, 'min-h-11 rounded-lg text-sm')}
          onClick={() => setPersonalizado(true)}>Personalizado</button>
      </div>
      {personalizado && <div className="grid grid-cols-2 gap-2">
        <label className={apoio}>Data inicial
          <input type="date" className={campo} value={inicio} onChange={e => setInicio(e.target.value)} />
        </label>
        <label className={apoio}>Data final
          <input type="date" className={campo} value={dataFim} onChange={e => setDataFim(e.target.value)} />
        </label>
        {!recorteDatas && <p className="col-span-2 text-xs text-amber-300" role="alert">Informe as duas datas e confira se a data final é igual ou posterior à inicial.</p>}
      </div>}
      {(!personalizado || recorteDatas) && <div aria-live="polite">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <p className={apoio}>{atual.periodo}</p>
            <strong className="text-lg">{atual.n || atual.sem ? total(atual) : 'Sem carga'}</strong>
            {pct != null && <span className="ml-2 text-sm font-semibold text-marca-300">{pct > 0 ? '+' : ''}{pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>}
          </div>
          {(personalizado || (f.semanas > 0 && fim > 0)) && <div>
            <p className={apoio}>{anterior.periodo ? `Antes · ${anterior.periodo}` : 'Período anterior'}</p>
            <p className="text-base font-semibold text-slate-300">{anterior.n || anterior.sem ? total(anterior) : 'Sem histórico'}</p>
          </div>}
        </div>
        <p className={apoio}>{personalizado ? `${atual.n} semanas com carga` : `${atual.n} de ${atual.tamanho} semanas com carga`}{!personalizado && f.semanas > 0 && fim > 0 && ' · até o último registro'}</p>
        {!personalizado && f.semanas > 0 && pct == null && <p className={apoio}>Variação só com {2 * f.semanas} semanas de cobertura igual, sem série de fora e na mesma escala.</p>}
        {nota && <p className={apoio}>No período: {nota}.</p>}
        {atual.parcial && <p className="text-xs text-amber-300">{pct == null ? 'Período parcial ou em andamento: o total não indica queda nem ganho.' : 'Há séries sem carga, iguais nos dois períodos.'}</p>}
        {personalizado && pct == null && <p className={apoio}>Variação só entre períodos encerrados, com os mesmos treinos, cobertura igual e mesma escala.</p>}
      </div>}
      {(!personalizado || recorteDatas) && <GraficoVolumeHistorico blocos={grafico} carga />}
      {personalizado && recorteDatas && <p className={apoio}>Na aba Reps, a prescrição considera a semana inteira.</p>}
      <p className={apoio}>Inclui séries parciais. Sem reps anotadas, vale a meta. Nível entra como estimativa (≈) quando a máquina do dia tem os kg cadastrados. Isometrias ficam fora.</p>
      <div className="flex flex-wrap gap-2">
        {selecionado && <Botao tipo="primario" disabled={!podeAjustar || (personalizado && !recorteDatas)} onClick={() => ajustar(filtroAtual)}>{rascunho ? 'Usar no ajuste' : 'Ajustar no meso'}</Botao>}
        <Botao disabled={personalizado && !recorteDatas} aria-expanded={notas} onClick={() => setNotas(!notas)}>Notas do coach</Botao>
      </div>
      {selecionado && <p className={apoio}>{podeAjustar ? `Abre a prévia · ${alvo.nome || 'Meso atual'}` : 'Sem exercício correspondente na divisão deste meso.'}</p>}
      {notas && <div hidden={personalizado && !recorteDatas}><NotasVolume key={uid} uid={uid} recorte={recorte.slice(0, 500)} /></div>}
      {(!personalizado || recorteDatas) && carga?.(filtroAtual)}
    </Cartao>
  )
}
