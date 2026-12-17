import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { m } from 'motion/react'
import inicio from '@marca/previa-2027/inicio.webp'
import treino from '@marca/previa-2027/treino.webp'
import { IcBalao, IcEstrela, IcSeta } from '../../icones'
import { marcarJanelaNestaAbertura } from '../../lib/aberturaAvisos'
import { silencioLocal } from '../../lib/feedback'
import { marcarPreviaVista, mostrarDarFeedback } from '../../lib/previa2027'
import { pedirConvite } from '../../lib/push'
import { saida, suave } from '../../movimento'
import { ir } from '../../rota'
import { Botao, mexe, sobe } from '../../ui'
import { Brilho, Chip, IconeQuadrado, Quadro } from '../../vidro'

// Prévia de 2027 (#457, parte da #352). Só aluno, um passo, imagens fictícias da marca (marcas/<marca>/previa-2027).
// Abre sozinha 1x por pessoa neste aparelho (AlunoApp decide quando) e de novo pelo cartão do Início.

// Cartão do Início: abre a prévia quando o aluno quiser.
export function CartaoPrevia({ abrir }: { abrir: () => void }) {
  return (
    <button type="button" onClick={abrir} className="toque block w-full text-left">
      <Quadro className="flex items-center gap-3">
        <IconeQuadrado><IcEstrela className="size-5" /></IconeQuadrado>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold wrap-anywhere">Uma prévia de 2027</p>
          <p className="text-xs text-slate-400 wrap-anywhere">Veja ideias para o app no ano que vem</p>
        </div>
        <IcSeta className="size-5 shrink-0 text-slate-400" />
      </Quadro>
    </button>
  )
}

// Atalho voluntário "Dar feedback": pergunta ao servidor sem registrar convite; sem resposta, fica escondido.
function useDarFeedback(): boolean {
  const [pode, setPode] = useState(false)
  useEffect(() => {
    if (silencioLocal()) return
    let vivo = true
    void pedirConvite('ver').then((r) => vivo && setPode(mostrarDarFeedback(r, silencioLocal())))
    return () => {
      vivo = false
    }
  }, [])
  return pode
}

const Tela = ({ src, legenda, n }: { src: string; legenda: string; n: number }) => (
  <m.figure initial={{ opacity: 0, ...mexe('translateY(12px)') }} animate={sobe} transition={{ delay: 0.1 + n * 0.08 }} className="min-w-0 flex-1">
    <img src={src} alt={`Exemplo fictício: ${legenda}`} width={390} height={844} className="aspect-[390/844] w-full rounded-[22px] bg-slate-900 object-cover ring-1 ring-white/15 shadow-[0_16px_40px_-12px_rgb(0_0_0/0.8)]" />
    <figcaption className="mt-2 text-center text-xs font-semibold text-slate-300">{legenda}</figcaption>
  </m.figure>
)

export default function PreviaAno({ uid, fechar }: { uid: string; fechar: () => void }) {
  const feedback = useDarFeedback()
  const ref = useRef<HTMLDivElement>(null)
  const sair = () => {
    marcarPreviaVista(uid)
    fechar()
  }
  const sairRef = useRef(sair)
  sairRef.current = sair
  useEffect(() => {
    // Aberta (pelo cartão ou sozinha), ocupa a janela desta abertura: assim a abertura
    // automática que ainda esteja no temporizador não sobe uma segunda prévia por cima.
    marcarJanelaNestaAbertura()
    // Mesmo cuidado do onboarding: app atrás inerte, Esc fecha, foco volta a quem abriu.
    const raiz = document.getElementById('root')
    const antes = document.activeElement as HTMLElement | null
    if (raiz) raiz.inert = true
    ref.current?.focus()
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') sairRef.current()
    }
    window.addEventListener('keydown', tecla)
    return () => {
      window.removeEventListener('keydown', tecla)
      if (raiz) raiz.inert = false
      antes?.focus?.()
    }
  }, [])

  return createPortal(
    <m.div
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="previa-titulo"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: saida }}
      transition={suave}
      className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-slate-950 outline-none"
    >
      <Brilho />
      <div className="relative mx-auto flex w-full max-w-md flex-1 flex-col justify-center overflow-y-auto px-5 pt-topo pb-4">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-marca-300">Para o ano que vem</p>
        <h2 id="previa-titulo" className="mt-1.5 font-display text-[28px] font-extrabold leading-[1.1] text-white">Uma prévia de 2027</h2>
        <p className="mt-2.5 text-base leading-snug text-slate-200">Estamos desenhando um Início mais direto e um treino com um exercício por vez. Dá uma olhada:</p>
        <div className="mt-5 flex gap-3">
          <Tela n={0} src={inicio} legenda="Início" />
          <Tela n={1} src={treino} legenda="Treino" />
        </div>
        <div className="mt-4 flex justify-center">
          <Chip cor="bg-amber-400/15 text-amber-200">Conceito em desenvolvimento, sujeito a mudanças</Chip>
        </div>
      </div>
      <div className="mx-auto w-full max-w-md px-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-2">
          {feedback && (
            <Botao type="button" tipo="vidro" tamanho="lg" className="flex items-center justify-center gap-2 text-[15px]!" onClick={() => { sair(); ir('/feedback') }}>
              <IcBalao className="size-5" /> Dar feedback
            </Botao>
          )}
          <Botao type="button" tipo="primario" tamanho="lg" className="flex-1" onClick={sair}>Entendi</Botao>
        </div>
        <Botao type="button" tipo="fantasma" onClick={sair} className="mt-1 w-full">Pular</Botao>
      </div>
    </m.div>,
    document.body,
  )
}
