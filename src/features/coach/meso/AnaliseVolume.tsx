import { useMemo, useState, type ReactNode } from 'react'
import { versaoProprios } from '../../../lib/catalogoProprio'
import type { MesoEvolucao, RegistroEvolucao } from '../../../lib/evolucao'
import { Botao, campoBase, Cartao, classesOpcao } from '../../../ui'
import { alvosVolume, filtroDaSemana, inicial, opcoesVolume, periodosVolume, type FiltroVolume } from './filtrosVolume'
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
  const { atual, anterior, pct, grafico } = periodosVolume(filtrados, fim ? f.semanas : 0, fim)
  const nome = f.exercicio || f.grupo || 'Todos os grupos'
  const aparelho = opcoes.get(f.exercicio)?.aparelhos.get(f.aparelho)
  const recorte = [nome, aparelho, atual.periodo, atual.n ? kg(atual.total) : 'Sem carga'].filter(Boolean).join(' · ')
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
      <div role="group" aria-label="Semanas no gráfico" className="grid grid-cols-4 gap-1">
        {[2, 4, 8, 0].map(n => (
          <button key={n} type="button" aria-pressed={f.semanas === n} className={classesOpcao(f.semanas === n, 'min-h-11 rounded-lg text-sm')}
            onClick={() => setFiltro({ ...f, semanas: n })}>{n ? `${n} sem.` : 'Todas'}</button>
        ))}
      </div>
      <div aria-live="polite">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <p className={apoio}>{atual.periodo}</p>
            <strong className="text-lg">{atual.n ? kg(atual.total) : 'Sem carga'}</strong>
            {pct != null && <span className="ml-2 text-sm font-semibold text-marca-300">{pct > 0 ? '+' : ''}{pct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</span>}
          </div>
          {f.semanas > 0 && fim > 0 && <div>
            <p className={apoio}>{anterior.periodo ? `Antes · ${anterior.periodo}` : 'Período anterior'}</p>
            <p className="text-base font-semibold text-slate-300">{anterior.n ? kg(anterior.total) : 'Sem histórico'}</p>
          </div>}
        </div>
        <p className={apoio}>{atual.n} de {atual.tamanho} semanas com carga{f.semanas > 0 && fim > 0 && ' · até o último registro'}</p>
        {f.semanas > 0 && pct == null && <p className={apoio}>Variação disponível com carga nas {2 * f.semanas} semanas.</p>}
      </div>
      <GraficoVolumeHistorico blocos={grafico} carga />
      <p className={apoio}>Inclui séries parciais. Sem reps anotadas, vale a meta. Níveis e isometrias ficam fora dos kg.</p>
      <div className="flex flex-wrap gap-2">
        {selecionado && <Botao tipo="primario" disabled={!podeAjustar} onClick={() => ajustar(f)}>{rascunho ? 'Usar no ajuste' : 'Ajustar no meso'}</Botao>}
        <Botao aria-expanded={notas} onClick={() => setNotas(!notas)}>Notas do coach</Botao>
      </div>
      {selecionado && <p className={apoio}>{podeAjustar ? `Abre a prévia · ${alvo.nome || 'Meso atual'}` : 'Sem exercício correspondente na divisão deste meso.'}</p>}
      {notas && <NotasVolume key={uid} uid={uid} recorte={recorte.slice(0, 500)} />}
      {carga?.(f)}
    </Cartao>
  )
}
