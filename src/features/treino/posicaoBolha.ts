import { motionValue } from 'motion/react'

// Onde a bolha do treino está, para o presencial encolher até ela ao minimizar e crescer dela ao voltar
// (plano de motion, alternativa B). A bolha some e volta a cada ida ao presencial; estes valores ficam fora dela.

// Arrasto vertical da bolha. Fora do componente: arrastada para cima, ela volta no mesmo lugar na próxima vez
// (antes voltava sempre para baixo, e a animação encolheria para um lugar onde a bolha já não estava).
export const yBolha = motionValue(0)

export type Retangulo = { left: number; top: number; width: number; height: number }

export const ATRIBUTO_BOLHA = 'data-bolha-treino'
let ultimo: Retangulo | null = null

// Guarda a posição real (na janela) da bolha à vista. Sem tamanho (escondida ou fora do layout): mantém a anterior.
export function guardarBolha(el: Element | null): void {
  if (!el) return
  const r = el.getBoundingClientRect()
  if (r.width > 0 && r.height > 0) ultimo = { left: r.left, top: r.top, width: r.width, height: r.height }
}

// Bolha à vista agora (mede de novo, pega arrasto e giro de tela); senão, onde ela estava da última vez.
export function posicaoBolha(): Retangulo | null {
  if (typeof document !== 'undefined') guardarBolha(document.querySelector(`[${ATRIBUTO_BOLHA}]`))
  return ultimo
}

// Só para testes.
export const esquecerBolha = () => { ultimo = null; yBolha.set(0) }
