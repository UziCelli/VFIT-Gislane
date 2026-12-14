import { m, useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Avatar } from '../../avatar'
import { mmss } from '../../lib/descanso'
import { nomeContagem, restanteDe, useEmAndamento } from '../../lib/emAndamento'
import { IcHaltere, IcRelogio } from '../../icones'
import { ir } from '../../rota'
import { guardarBolha, posicaoBolha, yBolha } from './posicaoBolha'

const R = 18
const VOLTA = 2 * Math.PI * R

// Bolha flutuante: treino iniciado e a pessoa em outra tela. Mostra o descanso que acaba primeiro e volta ao treino num toque.
// `esconder`: a rota atual já é a do treino. `reserva`: para onde voltar sem treino iniciado (presencial vivo no coach).
// Arrasta na vertical, entre o topo e a barra de abas; o arrasto fica guardado (`yBolha`) quando ela some e volta.
// O presencial lê onde ela está (`posicaoBolha`) para encolher até ela e crescer dela.
export default function BolhaTreino({ esconder, reserva }: { esconder: boolean; reserva?: string | null }) {
  const lista = useEmAndamento()
  const quieto = useReducedMotion()
  const limites = useRef<HTMLDivElement>(null)
  const arrasto = useRef(0) // até quando um toque é só o fim de um arrasto (ms)
  // Onde o dedo desceu: o motion avisa o fim do arrasto só no quadro seguinte, depois do clique. Soltar longe de onde
  // desceu é arrasto, não toque (antes, arrastar a bolha também abria o treino).
  const desceu = useRef<number | null>(null)
  const [agora, setAgora] = useState(Date.now)
  const mostrar = (lista.length > 0 || !!reserva) && !esconder
  const correndo = lista.some((a) => a.fimEm != null)
  useEffect(() => {
    if (!mostrar || !correndo) return
    setAgora(Date.now())
    const id = setInterval(() => setAgora(Date.now()), 250)
    return () => clearInterval(id)
  }, [mostrar, correndo])
  // Ao reaparecer (e ao girar ou redimensionar a tela), o arrasto guardado volta para dentro da faixa.
  useLayoutEffect(() => {
    if (!mostrar) return
    const medir = () => { posicaoBolha() }
    medir()
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [mostrar])
  if (!mostrar) return null

  // O descanso que acaba primeiro; sem descanso, o primeiro treino.
  const comDescanso = lista.flatMap((a) => { const r = restanteDe(a, agora); return r != null ? [{ a, r }] : [] }).sort((x, y) => x.r - y.r)
  const foco = comDescanso[0]
  const destinoRota = (foco?.a ?? lista[0])?.rota ?? reserva ?? '/'
  const nomes = lista.map((a) => a.nome.split(' ')[0]).filter(Boolean).join(', ')
  const rotulo = `Voltar ao ${lista.length ? 'treino' : 'presencial'}${nomes ? ` de ${nomes}` : ''}${foco ? `. ${nomeContagem(foco.a)}: ${mmss(foco.r)}` : ''}`
  return (
    <div ref={limites} className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+3.5rem)] bottom-[calc(66px+1.5rem+env(safe-area-inset-bottom))] z-30 lg:bottom-4">
      <m.div
        drag="y"
        dragConstraints={limites}
        dragElastic={0}
        dragMomentum={false}
        onDragEnd={() => { arrasto.current = Date.now() + 150; posicaoBolha() }}
        style={{ y: yBolha }}
        initial={quieto ? false : { opacity: 0, scale: 0.8 }}
        animate={{ opacity: 1, scale: 1 }}
        data-bolha-arrasto=""
        className="pointer-events-auto absolute bottom-0 right-3 touch-none"
      >
        <button
          type="button"
          data-bolha-treino=""
          aria-label={rotulo}
          onPointerDown={(e) => { desceu.current = e.clientY }}
          onClick={(e) => {
            const moveu = desceu.current != null && e.detail > 0 && Math.abs(e.clientY - desceu.current) > 8
            desceu.current = null
            if (moveu || Date.now() <= arrasto.current) return
            guardarBolha(e.currentTarget)
            ir(destinoRota)
          }}
          className="flex min-h-12 items-center gap-2 rounded-full bg-slate-900/95 p-1.5 shadow-lg ring-1 ring-white/15"
        >
          {lista.length > 1 && (
            <span className="flex -space-x-2 pl-1">
              {lista.slice(0, 3).map((a) => <span key={a.uid} className="rounded-full ring-2 ring-slate-900"><Avatar nome={a.nome} tamanho={28} /></span>)}
            </span>
          )}
          {foco ? (
            <span className="relative grid size-11 place-items-center">
              <svg aria-hidden viewBox="0 0 44 44" className="absolute inset-0 -rotate-90">
                <circle cx="22" cy="22" r={R} fill="none" strokeWidth="3" className="stroke-white/15" />
                <circle cx="22" cy="22" r={R} fill="none" strokeWidth="3" strokeLinecap="round" className={foco.a.iso ? 'stroke-slate-200' : 'stroke-marca-500'} strokeDasharray={VOLTA} strokeDashoffset={VOLTA * (1 - Math.min(1, foco.r / Math.max(1, foco.a.total)))} />
              </svg>
              <span className="text-[11px] font-bold tabular-nums text-white">{mmss(foco.r)}</span>
              {foco.a.iso && <IcRelogio className="absolute -right-1 -top-1 size-4 rounded-full bg-slate-900 text-slate-200" />}
            </span>
          ) : (
            <span className="flex items-center gap-1.5 pl-2 pr-2.5 text-sm font-semibold text-white">
              <IcHaltere className="size-5 text-marca-400" /> {lista.length ? 'Treino' : 'Presencial'}
            </span>
          )}
        </button>
      </m.div>
    </div>
  )
}
