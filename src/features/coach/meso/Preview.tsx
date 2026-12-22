import { m } from 'motion/react'
import { useSyncExternalStore } from 'react'
import type { Meso } from '../../../engine'
import { acimaDoLimite, fmtMin } from '../../../lib/tempo'
import { IcCadeado, IcSeta } from '../../../icones'
import { Cartao, mexe, sobe } from '../../../ui'
import { suave } from '../../../movimento'
import { fmtData } from '../semana/format'
import type { contextoDoMeso } from './protegerPassado'
import PreviaAluno, { sessaoSegura } from './PreviaAluno'

// Faixa fixa no topo do editor: tempo estimado de cada treino da semana, sempre à vista em qualquer aba.
// Tocar num treino mostra esse treino na prévia do aluno.
export function BarraTempo({ meso, contexto, nota, semana, onSemana, treino, onTreino }: {
  meso: Meso
  contexto: ReturnType<typeof contextoDoMeso>
  nota?: string // o que a proteção do passado fez, à vista onde o coach estiver
  semana: number
  onSemana: (w: number) => void
  treino: number
  onTreino: (t: number) => void
}) {
  const seta = 'grid size-11 shrink-0 place-items-center rounded-lg border border-slate-600 text-lg text-slate-200 disabled:opacity-30'
  return (
    <div role="region" aria-label="Tempo estimado dos treinos" className="sticky top-0 z-20 -mx-4 mb-4 border-b border-slate-800 bg-slate-950 px-4 pb-2 pt-topo">
      <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-semibold text-slate-100">
          {contexto.estado === 'antes' ? `Começa em ${fmtData(meso.inicio)}` : contexto.estado === 'depois' ? 'Ciclo encerrado' : `Semana atual · S${contexto.semana} de ${meso.semanas}`}
        </span>
        <span className="flex items-center gap-1 text-slate-300">
          Visualizando
          <button type="button" aria-label="Ver semana anterior" className={seta} disabled={semana <= 1} onClick={() => onSemana(semana - 1)}>‹</button>
          <b className="min-w-8 text-center tabular-nums" aria-live="polite">S{semana}</b>
          <button type="button" aria-label="Ver próxima semana" className={seta} disabled={semana >= meso.semanas} onClick={() => onSemana(semana + 1)}>›</button>
        </span>
        {contexto.estado === 'durante' && semana !== contexto.semana && (
          <button type="button" className="min-h-11 text-marca-300 underline" onClick={() => onSemana(contexto.semana)}>Voltar à atual</button>
        )}
        {semana < contexto.primeiraEditavel && <span className="inline-flex items-center gap-1 text-amber-300"><IcCadeado className="size-4" /> Só leitura</span>}
      </div>
      <div className="flex items-center gap-2 overflow-x-auto text-sm">
        <span className="shrink-0 text-slate-400">Tempo estimado</span>
        {Array.from({ length: meso.frequencia }, (_, i) => i + 1).map((t) => {
          const min = sessaoSegura(meso, semana, t)?.tempoMin ?? 0
          const acima = acimaDoLimite(min, meso.tempoLimiteMin)
          const sel = t === treino
          return (
            <button
              key={t}
              type="button"
              aria-pressed={sel}
              aria-label={`Treino ${t}: ${fmtMin(min)}${acima ? ', acima do limite' : ''}`}
              onClick={() => onTreino(t)}
              className={`min-h-9 shrink-0 rounded-full border px-3 font-semibold tabular-nums ${sel ? 'border-marca-400' : 'border-transparent'} ${acima ? 'bg-red-900/50 text-red-300' : 'bg-slate-800 text-slate-100'}`}
            >
              T{t} · {fmtMin(min)}
            </button>
          )
        })}
        {meso.tempoLimiteMin != null && <span className="shrink-0 text-xs text-slate-500">limite {meso.tempoLimiteMin} min</span>}
      </div>
      {nota && <p role="status" className="mt-1 text-xs text-amber-300">{nota}</p>}
    </div>
  )
}

// Tela bem larga (2xl do Tailwind): prévia sempre aberta ao lado do editor.
const LARGA = '(min-width: 96rem)'
const useTelaLarga = () =>
  useSyncExternalStore(
    (avisar) => {
      const mq = window.matchMedia(LARGA)
      mq.addEventListener('change', avisar)
      return () => mq.removeEventListener('change', avisar)
    },
    () => window.matchMedia(LARGA).matches,
  )

// Prévia do aluno: o treino escolhido como ele aparece no app do aluno, atualizado a cada edição (sem salvar).
// Celular/tablet: recolhível. Tela bem larga (2xl, ≥1536 px): sempre aberta, ao lado do editor (quem posiciona é o EditorMeso).
export default function Preview({ meso, semana, treino, aberta, onAlternar }: {
  meso: Meso
  semana: number
  treino: number
  aberta: boolean
  onAlternar: () => void
}) {
  const larga = useTelaLarga()
  return (
    <Cartao className="relative !p-2 2xl:!p-3 2xl:space-y-3">
      <button type="button" aria-expanded={aberta} onClick={onAlternar} className="flex min-h-11 w-full items-center gap-2 text-left font-semibold 2xl:pointer-events-none">
        <IcSeta className={`size-4 transition-transform 2xl:hidden ${aberta ? 'rotate-90' : ''}`} />
        Prévia do aluno
        <span className="ml-auto text-xs font-normal text-slate-400">Treino {treino} · semana {semana}</span>
      </button>
      {(aberta || larga) && (
      // Celular/tablet: folha sobreposta logo abaixo do botão (absolute), então abrir não empurra o editor; 2xl: no fluxo.
      <m.div
        initial={larga ? false : { opacity: 0, ...mexe('translateY(-8px)') }}
        animate={sobe}
        transition={suave}
        className="absolute inset-x-0 top-full z-30 mt-1 rounded-xl border border-slate-800 bg-slate-900 p-2 shadow-2xl 2xl:static 2xl:mt-0 2xl:border-0 2xl:bg-transparent 2xl:p-0 2xl:shadow-none"
      >
        <div className="mx-auto max-h-[70dvh] max-w-[390px] overflow-y-auto overscroll-contain rounded-xl border border-slate-800 2xl:rounded-[28px] 2xl:border-4 2xl:max-h-[calc(100dvh-12rem)]">
          <PreviaAluno meso={meso} semana={semana} treino={treino} />
        </div>
        <p className="mt-2 text-center text-xs text-slate-500">Só para ver: os botões não funcionam aqui.</p>
      </m.div>
      )}
    </Cartao>
  )
}
