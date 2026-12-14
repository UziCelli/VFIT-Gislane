import { esmaecer, recolher } from '../../../movimento'

// Camada do presencial ao minimizar e voltar (alternativa A do plano docs/plano-motion-app.md).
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

// Quadros do WAAPI. `de`: onde a camada estava quando a animação anterior foi interrompida (continua dali).
// Saindo: o treino desce e a opacidade se mantém até a metade (a bolha e o destino recebem o olhar no fim).
// Entrando: sobe de volta e a opacidade chega a 1 já na metade. Reduzir movimento: só opacidade.
export function quadrosCamada(sentido: 'sai' | 'entra', quieto: boolean, de?: Quadro): Keyframe[] {
  const baixo = `translateY(${recolher.descePx}px)`
  const lugar = 'translateY(0px)'
  if (quieto) return sentido === 'sai' ? [{ opacity: de?.opacity ?? 1 }, { opacity: 0 }] : [{ opacity: de?.opacity ?? 0 }, { opacity: 1 }]
  if (sentido === 'sai') {
    const o = de?.opacity ?? 1
    return [{ transform: de?.transform ?? lugar, opacity: o }, { opacity: o, offset: 0.5 }, { transform: baixo, opacity: 0 }]
  }
  return [{ transform: de?.transform ?? baixo, opacity: de?.opacity ?? 0 }, { opacity: 1, offset: 0.5 }, { transform: lugar, opacity: 1 }]
}

export const tempoCamada = (quieto: boolean) => (quieto ? esmaecer : recolher)
