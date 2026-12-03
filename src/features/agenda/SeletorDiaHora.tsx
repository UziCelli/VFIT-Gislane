import { useState } from 'react'
import { DIAS_CURTOS, DIAS_LONGOS, horarioDe, segundaSP } from '../../lib/aulas'
import { IcSeta } from '../../icones'
import { classesOpcao } from '../../ui'

const DIA = 24 * 3600_000
const fmt = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString('pt-BR', { ...o, timeZone: 'America/Sao_Paulo' })
const curta = (t: number) => fmt(t, { day: '2-digit', month: '2-digit' })
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

// Escolha de dia e horário: faixa de 7 dias (SEG..DOM) e, abaixo, os horários do dia. Só apresentação (quem usa decide o que fazer ao tocar).
// `opcoes`: instantes (ms) já filtrados. Sem `semana` mostra só a semana das opções; com `semana` (segunda 00:00 SP) mostra setas.
export default function SeletorDiaHora({ opcoes, sugeridos = [], rotuloExtra, escolhido, onEscolher, semana, desligado }: {
  opcoes: number[]
  sugeridos?: number[]
  rotuloExtra?: (t: number) => string | null
  escolhido: number | null
  onEscolher: (t: number) => void
  desligado?: boolean // desliga os horários (gravando)
  semana?: { segunda: number; anterior?: () => void; proxima?: () => void }
}) {
  const segunda = semana?.segunda ?? segundaSP(opcoes.length ? Math.min(...opcoes) : Date.now())
  const dias = Array.from({ length: 7 }, (_, i) => {
    const ini = segunda + i * DIA
    return { ini, horas: opcoes.filter((t) => t >= ini && t < ini + DIA).sort((a, b) => a - b) }
  })
  const [pedido, setPedido] = useState<number | null>(null)
  const alvo = pedido ?? escolhido
  const atual = dias.find((d) => alvo !== null && alvo >= d.ini && alvo < d.ini + DIA && d.horas.length > 0) ?? dias.find((d) => d.horas.length > 0)
  const seta = (rotulo: string, fn: (() => void) | undefined, volta: boolean) => (
    <button type="button" aria-label={rotulo} disabled={!fn} onClick={fn} className="grid size-11 place-items-center rounded-full bg-slate-800 disabled:opacity-30">
      <IcSeta className={`size-5 ${volta ? 'rotate-180' : ''}`} />
    </button>
  )
  return (
    <div className="space-y-3">
      {semana && (
        <div className="flex items-center gap-2">
          {seta('Semana anterior', semana.anterior, true)}
          <p className="flex-1 text-center text-sm font-semibold tabular-nums">{curta(segunda)} a {curta(segunda + 6 * DIA)}</p>
          {seta('Próxima semana', semana.proxima, false)}
        </div>
      )}
      {!atual ? (
        <div className="space-y-2 text-center">
          <p className="text-sm text-slate-400">Sem horário nesta semana</p>
          {semana?.proxima && <button type="button" onClick={semana.proxima} className="min-h-11 rounded-xl px-4 text-sm font-semibold text-marca-300">Ver a próxima ›</button>}
        </div>
      ) : (
        <>
          <div className="grid gap-1" style={{ gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
            {dias.map((d, i) => {
              const dow = (i + 1) % 7
              const on = d === atual
              const vazio = d.horas.length === 0
              return (
                <button
                  key={d.ini}
                  type="button"
                  disabled={vazio}
                  aria-pressed={on}
                  aria-label={`${DIAS_LONGOS[dow]} ${curta(d.ini)}`}
                  onClick={() => setPedido(d.ini)}
                  className={`${classesOpcao(on, 'flex min-h-[52px] flex-col items-center justify-center rounded-xl text-xs')} ${vazio ? 'opacity-30' : ''}`}
                >
                  <span>{DIAS_CURTOS[dow].toUpperCase()}</span>
                  <span className="text-sm tabular-nums">{fmt(d.ini, { day: 'numeric' })}</span>
                </button>
              )
            })}
          </div>
          <p className="text-sm font-semibold tabular-nums">{cap(DIAS_LONGOS[horarioDe(atual.ini).dia])} {curta(atual.ini)}</p>
          <div className="grid grid-cols-3 gap-2">
            {atual.horas.map((t) => {
              const sug = sugeridos.includes(t)
              const extra = rotuloExtra?.(t)
              const hora = horarioDe(t).hora
              return (
                <button
                  key={t}
                  type="button"
                  aria-pressed={t === escolhido}
                  aria-label={`${DIAS_LONGOS[horarioDe(t).dia]} ${curta(t)} às ${hora}${sug ? ', sugerido' : ''}${extra ? `, ${extra}` : ''}`}
                  disabled={desligado}
                  onClick={() => onEscolher(t)}
                  className={classesOpcao(t === escolhido, `flex min-h-12 flex-col items-center justify-center rounded-xl text-base tabular-nums disabled:opacity-50 ${sug && t !== escolhido ? 'border-2 border-marca-300 bg-marca-500/20' : ''}`)}
                >
                  {hora}
                  {sug && <span className="text-xs font-normal">sugerido</span>}
                  {extra && <span className="text-xs font-normal text-slate-400">{extra}</span>}
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
