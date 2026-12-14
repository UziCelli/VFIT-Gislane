// Molas no modelo da Apple (SwiftUI .smooth/.snappy/.bouncy): duração percebida + quique.
// Toda animação do app usa estes tokens (CSS: --mola-* em index.css). Tempo linear só em cronômetro e progresso.
export const suave = { type: 'spring', visualDuration: 0.5, bounce: 0 } as const // telas, folhas, listas
export const agil = { type: 'spring', visualDuration: 0.3, bounce: 0.15 } as const // toques, chaves, bolha das abas
export const elastico = { type: 'spring', visualDuration: 0.5, bounce: 0.3 } as const // recordes, conquistas, fim de treino
export const confete = { ...suave, visualDuration: 1.1 } as const // partículas que voam
export const contagem = { ...suave, visualDuration: 1 } as const // número que conta até o valor (ganho do recorde)
export const saida = { type: 'spring', visualDuration: 0.15, bounce: 0 } as const // o que some

// Tempo da entrada de uma tela (mola `suave`, 0,5 s) com folga: trabalho pesado (PDF, imagem, histórico inteiro) espera isso.
export const ESPERA_ENTRADA_MS = 900

// Minimizar o presencial e voltar pela bolha (plano em docs/plano-motion-app.md, alternativa A): tween curto que só
// desacelera, sem quique. Roda direto no WAAPI (transform/opacity na GPU). Reduzir movimento: só opacidade, mais curto.
export const recolher = { duracaoMs: 200, curva: 'cubic-bezier(0.22, 1, 0.36, 1)', descePx: 24 } as const
export const esmaecer = { duracaoMs: 150, curva: 'ease-out' } as const
// Alternativa B (encolher até a bolha): mesma duração e curva do `recolher`; escala final entre `minima` e `maxima`
// (largura da bolha / largura da tela) e opacidade só a partir de `apagaDe` da saída (o treino chega à bolha visível).
export const encolher = { minima: 0.08, maxima: 0.4, apagaDe: 0.6 } as const
