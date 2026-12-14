import { encolher, esmaecer, recolher } from '../../../movimento'

// Camada do presencial ao minimizar e voltar (plano docs/plano-motion-app.md).
// Com a bolha à vista: alternativa B, o treino encolhe até a bolha e volta crescendo dela. Sem bolha medida: alternativa A
// (desce um pouco e some). Reduzir movimento: só opacidade.
// O Grupo continua montado o tempo todo (séries, aluno ativo e cronômetro não reiniciam); só a apresentação muda:
// - fluxo: na página, como sempre;
// - saindo: vira uma camada fixa por cima da tela de destino (já visível por trás), desce um pouco e some no fim;
// - escondida: montada e escondida, como antes;
// - entrando: o caminho inverso, sobe de volta ao lugar e já aparece na primeira metade.
export type Camada = 'fluxo' | 'saindo' | 'escondida' | 'entrando'

// Próxima camada quando o presencial fica à vista ou não. Interromper no meio inverte o sentido.
export function proximaCamada(c: Camada, visivel: boolean): Camada {
  if (visivel) return c === 'escondida' || c === 'saindo' ? 'entrando' : c
  return c === 'fluxo' || c === 'entrando' ? 'saindo' : c
}

// Fim da animação: assenta na camada final daquele sentido.
export const terminou = (c: Camada): Camada => (c === 'saindo' ? 'escondida' : c === 'entrando' ? 'fluxo' : c)

export type Quadro = { transform: string; opacity: number }

// Para onde o treino encolhe: centro da bolha (px da janela, que é também a caixa da camada fixa) e a escala final.
export type Alvo = { x: number; y: number; escala: number }
type Caixa = { left: number; top: number; width: number; height: number }

// Encolhe por igual (sem achatar o treino) até a largura da bolha, entre `minima` e `maxima` do token.
// Bolha fora da janela (giro de tela, medida velha): sem alvo, vale a alternativa A.
export function alvoBolha(bolha: Caixa | null, largura: number, altura: number): Alvo | undefined {
  if (!bolha || largura <= 0 || altura <= 0 || bolha.width <= 0) return undefined
  const x = bolha.left + bolha.width / 2
  const y = bolha.top + bolha.height / 2
  if (x < 0 || x > largura || y < 0 || y > altura) return undefined
  const escala = Math.min(encolher.maxima, Math.max(encolher.minima, bolha.width / largura))
  return { x: Math.round(x), y: Math.round(y), escala: Number(escala.toFixed(3)) }
}

// Quadros do WAAPI. `de`: onde a camada estava quando a animação anterior foi interrompida (continua dali).
// Com `alvo` (B): saindo, encolhe até a bolha (transform-origin no centro dela, posto na camada) e só apaga no fim, já
// pequena sobre a bolha; entrando, cresce da bolha e aparece logo no começo. Sem alvo (A): saindo, o treino desce e a
// opacidade se mantém até a metade; entrando, sobe de volta e a opacidade chega a 1 na metade. Reduzir movimento: só opacidade.
export function quadrosCamada(sentido: 'sai' | 'entra', quieto: boolean, de?: Quadro, alvo?: Alvo): Keyframe[] {
  const baixo = alvo ? `scale(${alvo.escala})` : `translateY(${recolher.descePx}px)`
  const lugar = alvo ? 'scale(1)' : 'translateY(0px)'
  const meio = alvo ? encolher.apagaDe : 0.5
  if (quieto) return sentido === 'sai' ? [{ opacity: de?.opacity ?? 1 }, { opacity: 0 }] : [{ opacity: de?.opacity ?? 0 }, { opacity: 1 }]
  if (sentido === 'sai') {
    const o = de?.opacity ?? 1
    return [{ transform: de?.transform ?? lugar, opacity: o }, { opacity: o, offset: meio }, { transform: baixo, opacity: 0 }]
  }
  return [{ transform: de?.transform ?? baixo, opacity: de?.opacity ?? 0 }, { opacity: 1, offset: 1 - meio }, { transform: lugar, opacity: 1 }]
}

export const tempoCamada = (quieto: boolean) => (quieto ? esmaecer : recolher)
