import { AnimatePresence } from 'motion/react'
import { useId, useState } from 'react'
import { iconeMusculo, type IconeMusculo as Icone } from '../../lib/musculoIcone'
import { Botao, Modal } from '../../ui'
import { ARTE, SILHUETA, TAMANHO } from '../avaliacao/corpoPaths'

// Recorte redondo do corpo com o músculo principal em laranja (#444). Painel claro: a arte-linha é escura.
function Desenho({ icone, tamanho }: { icone: Icone; tamanho: number }) {
  const uid = useId()
  return (
    <span aria-hidden className="block overflow-hidden rounded-full border-2 border-marca-400 bg-slate-100" style={{ width: tamanho, height: tamanho }}>
      <svg viewBox={icone.quadro} width="100%" height="100%" className="block">
        <clipPath id={uid}><path d={SILHUETA[icone.vista]} /></clipPath>
        <path d={SILHUETA[icone.vista]} fill="#e2e8f0" />
        <g clipPath={`url(#${uid})`}><path d={icone.d} fill="#f59e0b" opacity={0.85} /></g>
        <image href={ARTE[icone.vista]} width={TAMANHO.w} height={TAMANHO.h} />
      </svg>
    </span>
  )
}

// Botão de 44 px antes do nome do exercício. Toque abre a explicação: músculo principal e os que também trabalham.
// Exercício fora do catálogo (sem anatomia): nada.
export default function IconeMusculo({ nome, inerte }: { nome: string; inerte?: boolean }) {
  const [aberto, setAberto] = useState(false)
  const icone = iconeMusculo(nome)
  if (!icone) return null
  const rotulo = `Músculo principal: ${icone.rotulo}`
  return <>
    <button type="button" aria-label={rotulo} title={rotulo} tabIndex={inerte ? -1 : undefined} onClick={inerte ? undefined : () => setAberto(true)}
      className="relative size-11 shrink-0 rounded-full" data-icone-musculo={icone.id}>
      <Desenho icone={icone} tamanho={44} />
      <span aria-hidden className="absolute -right-0.5 -top-0.5 grid size-4 place-items-center rounded-full bg-marca-500 text-[11px] font-bold leading-none text-white">i</span>
    </button>
    <AnimatePresence>
      {aberto && <Modal rotulo={rotulo} aoFechar={() => setAberto(false)}>
        <div className="flex items-center gap-4">
          <Desenho icone={icone} tamanho={88} />
          <div className="min-w-0">
            <p className="text-sm text-slate-400">Músculo principal</p>
            <h2 className="text-lg font-bold text-amber-300">{icone.rotulo}</h2>
          </div>
        </div>
        <p className="mt-3 break-words text-sm text-slate-300">{nome}</p>
        {icone.outros.length > 0 && <p className="mt-2 text-sm text-slate-300">Também trabalha: {icone.outros.join(', ')}.</p>}
        <Botao tipo="primario" tamanho="lg" className="mt-4 w-full" onClick={() => setAberto(false)}>Fechar</Botao>
      </Modal>}
    </AnimatePresence>
  </>
}
