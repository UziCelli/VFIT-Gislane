import { motionValue } from 'motion/react'

// Onde a bolha do treino está, para o presencial encolher até ela ao minimizar e crescer dela ao voltar
// (plano de motion, alternativa B). A bolha some e volta a cada ida ao presencial; estes valores ficam fora dela.

// Arrasto vertical da bolha. Fora do componente: arrastada para cima, ela volta no mesmo lugar na próxima vez
// (antes voltava sempre para baixo, e a animação encolheria para um lugar onde a bolha já não estava).
export const yBolha = motionValue(0)

export type Retangulo = { left: number; top: number; width: number; height: number }

export const ATRIBUTO_BOLHA = 'data-bolha-treino'
let ultimo: Retangulo | null = null

// Arrasto dentro da faixa atual: de 0 (embaixo, lugar natural) até a bolha encostar no topo da faixa.
// A faixa muda quando a tela gira ou encolhe com a bolha escondida; sem isto ela voltaria fora da janela.
export const limitarY = (y: number, alturaFaixa: number, alturaBolha: number) => Math.min(0, Math.max(-Math.max(0, alturaFaixa - alturaBolha), y)) || 0 // sem -0

// Corrige o arrasto guardado para a faixa atual. Devolve quanto a bolha subiu ou desceu (px).
function ajustar(botao: Element): number {
  const arrastavel = botao.closest('[data-bolha-arrasto]')
  const faixa = arrastavel?.parentElement
  if (!(arrastavel instanceof HTMLElement) || !faixa) return 0
  const antes = yBolha.get()
  const y = limitarY(antes, faixa.clientHeight, arrastavel.offsetHeight)
  if (y !== antes) yBolha.set(y)
  return y - antes
}

// Ajusta à faixa atual e guarda a posição real (na janela) da bolha à vista. Sem tamanho (escondida ou fora do
// layout): mantém a anterior. O motion só redesenha no próximo quadro: a correção entra na conta na hora.
export function guardarBolha(el: Element | null): void {
  if (!el) return
  const dy = ajustar(el)
  const r = el.getBoundingClientRect()
  if (r.width > 0 && r.height > 0) ultimo = { left: r.left, top: r.top + dy, width: r.width, height: r.height }
}

// Bolha à vista agora (mede de novo, pega arrasto e giro de tela); senão, onde ela estava da última vez.
export function posicaoBolha(): Retangulo | null {
  if (typeof document !== 'undefined') guardarBolha(document.querySelector(`[${ATRIBUTO_BOLHA}]`))
  return ultimo
}

// Só para testes.
export const esquecerBolha = () => { ultimo = null; yBolha.set(0) }
