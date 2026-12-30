import { useEffect, useRef, useState, type ReactNode } from 'react'
import { IcMais } from '../../icones'
import { Botao, classesBotao, Folha } from '../../ui'

// "Mais" do cartão no treino em foco (#171): o que se usa pouco. O foco entra na folha e volta ao botão.
export default function FolhaMais({ nome, children }: { nome: string; children: ReactNode }) {
  const [aberto, setAberto] = useState(false)
  const botao = useRef<HTMLButtonElement>(null)
  const caixa = useRef<HTMLDivElement>(null)
  const titulo = `Mais · ${nome}`
  useEffect(() => { if (aberto) caixa.current?.focus({ preventScroll: true }) }, [aberto])
  const fechar = () => {
    setAberto(false)
    botao.current?.focus({ preventScroll: true })
  }
  return (
    <>
      <button ref={botao} type="button" aria-haspopup="dialog" aria-label={`Mais opções de ${nome}`} className={classesBotao('secundario', 'md', 'inline-flex items-center justify-center gap-1.5 !px-2')} onClick={() => setAberto(true)}>
        <IcMais className="size-4" /> Mais
      </button>
      {aberto && (
        <Folha titulo={titulo} onFechar={fechar}>
          {/* Esc só fecha a folha, não uma janela aberta dentro dela. */}
          <div ref={caixa} tabIndex={-1} className="space-y-3 outline-none" onKeyDown={(e) => { if (e.key === 'Escape' && (e.target as Element).closest('[role="dialog"]')?.getAttribute('aria-label') === titulo) fechar() }}>
            {children}
            <Botao className="w-full" onClick={fechar}>Fechar</Botao>
          </div>
        </Folha>
      )}
    </>
  )
}
