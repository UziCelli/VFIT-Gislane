// Fila "Para você" (redesenho 2027): um aviso por vez, sem autoplay. Todos ficam montados e só o da vez aparece, para
// um formulário aberto (cardio) não se perder ao trocar de aviso ou chegar dado novo. Ordem e posição: lib/paraVoce.
import { useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Usuario } from '../../lib/acesso'
import { vencePerto } from '../../lib/acesso'
import { posicaoValida, vizinho, type IdAviso } from '../../lib/paraVoce'
import { IcCartao, IcSeta, IcVoltar } from '../../icones'
import { IconeQuadrado, Quadro } from '../../vidro'
import { dataCurta, PIX } from './PagarPix'

const botao = 'toque grid size-11 shrink-0 place-items-center rounded-full border border-slate-700 bg-slate-900 text-slate-200'

export default function ParaVoce({ itens }: { itens: { id: IdAviso; conteudo: ReactNode }[] }) {
  const quieto = useReducedMotion()
  const [escolhido, setEscolhido] = useState<string | null>(null) // null: o aluno ainda não mexeu
  const anterior = useRef(0)
  const focoNaFila = useRef(false)
  const secao = useRef<HTMLElement>(null)
  const ids = itens.map((x) => x.id)
  const n = ids.length
  const i = posicaoValida(ids, escolhido, anterior.current)
  const atual: string | undefined = ids[i]
  useEffect(() => {
    anterior.current = Math.max(i, 0)
    if (escolhido === null || escolhido === atual) return
    setEscolhido(atual ?? null)
    // O aviso em uso saiu: o foco fica na seção, não volta para o topo da página.
    if (focoNaFila.current && (!document.activeElement || document.activeElement === document.body)) secao.current?.focus()
  }, [i, atual, escolhido])
  if (!n) return null
  const ir = (passo: 1 | -1) => setEscolhido(ids[vizinho(i, n, passo)])
  return (
    <section ref={secao} tabIndex={-1} aria-label="Para você" className="space-y-2" onFocus={() => { focoNaFila.current = true }}>
      <div className="flex min-h-11 items-center gap-2">
        <h2 className="min-w-0 flex-1 text-base">Para você</h2>
        {n > 1 && (
          <>
            <button type="button" aria-label="Aviso anterior" className={botao} onClick={() => ir(-1)}><IcVoltar className="size-5" /></button>
            <span aria-live="polite" className="min-w-12 text-center text-xs tabular-nums text-slate-400">{i + 1} de {n}</span>
            <button type="button" aria-label="Próximo aviso" className={botao} onClick={() => ir(1)}><IcSeta className="size-5" /></button>
          </>
        )}
      </div>
      {/* Tocou ou focou o aviso: ele fica, mesmo que chegue um mais importante. */}
      <div className="overflow-x-clip" onPointerDownCapture={() => setEscolhido(atual!)} onFocusCapture={() => setEscolhido(atual!)}>
        {itens.map((x) => (
          <div key={x.id} data-aviso={x.id} hidden={x.id !== atual} className={quieto ? undefined : 'animate-[entra-fila_.2s_ease-out]'}>{x.conteudo}</div>
        ))}
      </div>
      {n > 1 && (
        <div aria-hidden className="flex justify-center gap-1.5">
          {ids.map((id) => <span key={id} className={`h-1.5 rounded-full ${id === atual ? 'w-5 bg-marca-400' : 'w-1.5 bg-slate-700'}`} />)}
        </div>
      )}
    </section>
  )
}

export function AvisoPagamento({ perfil, hoje, situacao, aoPagar }: { perfil: Usuario; hoje: Date; situacao: 'vencido' | 'perto'; aoPagar?: () => void }) {
  const faltam = vencePerto(perfil, hoje)
  const vencido = situacao === 'vencido'
  const titulo = vencido ? 'Mensalidade vencida' : `Mensalidade vence ${faltam === 0 ? 'hoje' : faltam === 1 ? 'amanhã' : `em ${faltam} dias`}`
  const pagar = PIX ? aoPagar : undefined
  const cartao = (
    <Quadro className="flex items-center gap-3">
      <IconeQuadrado cor={vencido ? 'bg-rose-500/15 text-rose-400' : 'bg-amber-500/15 text-amber-300'}><IcCartao className="size-5" /></IconeQuadrado>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">{titulo}</span>
        <span className="block text-xs text-slate-400">{vencido ? 'Venceu' : 'Vence'} em {dataCurta(perfil.pagoAte!.toDate())}{pagar ? ' · pagar com Pix' : ''}</span>
      </span>
      <IcSeta className="size-5 text-slate-400" />
    </Quadro>
  )
  return pagar
    ? <button type="button" onClick={pagar} className="toque block w-full text-left">{cartao}</button>
    : <a href="#/conta" className="toque block">{cartao}</a>
}
