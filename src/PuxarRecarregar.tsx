import { useEffect, useRef } from 'react'
import { IcReiniciar } from './icones'
import { protegerSaida, saidaProtegida } from './rota'
import { buscarAtualizacao } from './lib/atualizar'
import { precisaSegurar } from './lib/toque'

// Puxar para recarregar (09/12/2026): no topo da página, arrastar o dedo para baixo e soltar recarrega o app.
// O PWA instalado no iPhone não tem o gesto nativo; no Chrome do Android o nativo é desligado no index.css
// (overscroll-behavior-y) para não recarregar duas vezes. Só toque: mouse e trackpad não disparam.
// Não puxa quando: a página já rolou; o dedo começou numa rolagem interna fora do topo, num elemento `fixed`
// (folha, modal, barra, abas), num campo de texto ou num controle com gesto próprio (touch-action sem pan-y); há diálogo aberto; o gesto é mais lateral que vertical.
// Com mudanças não salvas (protegerSaida), pergunta antes de recarregar.
export const LIMIAR = 72 // px de puxada (já amortecida) para recarregar
const MAX = 110
const FOLGA = 8 // px de dedo antes de decidir se é puxada ou gesto lateral

const podeComecar = (alvo: EventTarget | null) => {
  if ((document.scrollingElement?.scrollTop ?? window.scrollY) > 0) return false
  if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return false
  for (let el = alvo instanceof Element ? alvo : null; el && el !== document.body; el = el.parentElement) {
    if (el.matches('input, textarea, select, [contenteditable="true"], [data-sem-puxar]')) return false
    const css = getComputedStyle(el)
    if (css.position === 'fixed') return false
    // Controle com gesto próprio (canvas de marcação, alça de arrastar: `touch-none`): não é puxada.
    const toque = css.touchAction
    if (toque && toque !== 'auto' && toque !== 'manipulation' && !toque.includes('pan-y')) return false
    if (el.scrollTop > 0 && /(auto|scroll)/.test(css.overflowY)) return false
  }
  return true
}

export function PuxarRecarregar() {
  const bolha = useRef<HTMLDivElement>(null)
  const icone = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let inicio: { x: number; y: number } | null = null
    let puxando = false
    let puxada = 0
    let recarregando = false
    const segurar = precisaSegurar(navigator.userAgent, navigator.platform, navigator.maxTouchPoints)

    const desenhar = (px: number, solto = false) => {
      const b = bolha.current
      const i = icone.current
      if (!b || !i) return
      const pronto = px >= LIMIAR
      b.style.transition = solto ? 'transform 0.3s var(--mola-suave), opacity 0.3s' : 'none'
      b.style.transform = `translate(-50%, ${px - 48}px) scale(${0.6 + 0.4 * Math.min(px / LIMIAR, 1)})`
      b.style.opacity = px > 0 ? String(Math.min(px / (LIMIAR * 0.6), 1)) : '0'
      b.dataset.pronto = pronto ? 'sim' : ''
      i.style.transform = `rotate(${px * 3}deg)`
    }

    const recarregar = () => {
      const aviso = saidaProtegida()
      if (aviso && !confirm(aviso)) return false
      // Já confirmou aqui: sem o aviso, o beforeunload de rota.ts não pergunta de novo.
      if (aviso) protegerSaida(null)
      recarregando = true
      icone.current?.classList.add('animate-spin')
      desenhar(LIMIAR * 0.8, true)
      // Puxa também a versão nova do app (se houver); sem novidade, só recarrega.
      buscarAtualizacao(4000).then((r) => {
        if (r === 'em-dia' || r === 'sem-conexao') location.reload()
      }, () => location.reload())
      // Se a recarga não acontecer (navegador cancelou), devolve o gesto e esconde o indicador.
      setTimeout(() => {
        if (aviso) protegerSaida(aviso)
        recarregando = false
        icone.current?.classList.remove('animate-spin')
        puxada = 0
        desenhar(0, true)
      }, 9000)
      return true
    }

    const comecar = (e: TouchEvent) => {
      if (recarregando || e.touches.length !== 1 || !podeComecar(e.target)) {
        inicio = null
        return
      }
      inicio = { x: e.touches[0].clientX, y: e.touches[0].clientY }
      puxando = false
      puxada = 0
    }

    const mover = (e: TouchEvent) => {
      if (!inicio || e.touches.length !== 1) return
      const dx = e.touches[0].clientX - inicio.x
      const dy = e.touches[0].clientY - inicio.y
      if (!puxando) {
        if (Math.abs(dx) < FOLGA && Math.abs(dy) < FOLGA) return
        // Gesto lateral, para cima ou página que rolou: não é puxada.
        if (dy <= 0 || Math.abs(dx) > dy || (document.scrollingElement?.scrollTop ?? 0) > 0) {
          inicio = null
          return
        }
        puxando = true
      }
      // Amortece: o indicador anda metade do dedo e freia perto do máximo.
      puxada = Math.max(0, Math.min(MAX, (dy - FOLGA) * 0.5))
      if (segurar && e.cancelable) e.preventDefault() // sem o elástico do iOS brigando com o indicador
      desenhar(puxada)
    }

    const soltar = () => {
      if (!inicio) return
      inicio = null
      if (!puxando) return
      puxando = false
      if (puxada >= LIMIAR && recarregar()) return
      puxada = 0
      desenhar(0, true)
    }

    // Toque interrompido pelo sistema: só esconde, nunca recarrega.
    const cancelar = () => {
      if (!inicio) return
      inicio = null
      if (!puxando) return
      puxando = false
      puxada = 0
      desenhar(0, true)
    }

    const op: AddEventListenerOptions = { passive: !segurar }
    document.addEventListener('touchstart', comecar, { passive: true })
    document.addEventListener('touchmove', mover, op)
    document.addEventListener('touchend', soltar)
    document.addEventListener('touchcancel', cancelar)
    return () => {
      document.removeEventListener('touchstart', comecar)
      document.removeEventListener('touchmove', mover, op)
      document.removeEventListener('touchend', soltar)
      document.removeEventListener('touchcancel', cancelar)
    }
  }, [])

  // Acima das abas e abaixo das folhas/modais (que bloqueiam o gesto de qualquer forma).
  return (
    <div
      ref={bolha}
      aria-hidden
      data-puxar=""
      className="pointer-events-none fixed left-1/2 top-[env(safe-area-inset-top)] z-[45] grid size-10 place-items-center rounded-full border border-slate-700 bg-slate-900 text-slate-400 shadow-lg shadow-black/40 data-[pronto=sim]:border-marca-400/60 data-[pronto=sim]:text-marca-400"
      style={{ opacity: 0, transform: 'translate(-50%, -48px)' }}
    >
      <div ref={icone}>
        <IcReiniciar className="size-5" />
      </div>
    </div>
  )
}
