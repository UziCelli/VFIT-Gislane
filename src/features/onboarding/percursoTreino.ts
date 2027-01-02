import { TREINO_2027 } from '../../lib/treino2027'

// Guia do treino: percurso curto e pulável, na própria tela (nunca janela por cima). Só texto sobre o que está ativo.
// Trocar a chave faz todos verem a oferta de novo 1x.
export const CHAVE_GUIA = 'forca-guia-treino-v1'
const PASSO = `${CHAVE_GUIA}-passo`

export type PassoGuia = {
  id: 'carga' | 'confirmar' | 'descanso' | 'depois' | 'avisos'
  titulo: string
  texto: string
  alvo?: string // seletor na tela do treino; sem ele (Conta, tela mudou) o passo só não aponta
}

export function passosDoGuia({ aulas, avisos }: { aulas: boolean; avisos: boolean }): PassoGuia[] {
  return [
    {
      id: 'carga',
      titulo: 'Carga e reps',
      texto: TREINO_2027 ? 'Digite ou ajuste o peso e as reps. "Série feita" grava o que está na tela, até o número cinza.' : 'Digite o peso e quantas reps fez. Número cinza, se aparecer, é só referência.',
      alvo: '[data-campos-serie]',
    },
    { id: 'confirmar', titulo: 'Confirme a série', texto: TREINO_2027 ? 'Terminou? Toque em "Série feita". A série fica verde.' : 'Terminou? Toque em S1, S2… A série fica verde.', alvo: '[data-campos-serie] button[aria-pressed]' },
    { id: 'descanso', titulo: 'Descanso', texto: TREINO_2027 ? 'Em "Série feita · descansar" o tempo começa sozinho. O som liga ou desliga em "Mais".' : 'Toque no botão com os segundos para contar. O sino liga ou desliga o som.', alvo: '[data-treino-controles]' },
    {
      id: 'depois',
      titulo: aulas ? 'Evolução e aulas' : 'Evolução',
      texto: `Saindo do treino, "Evolução", no menu de baixo, mostra suas cargas.${aulas ? ' Com aula marcada, ela aparece no Início, em "Minhas aulas".' : ''}`,
    },
    ...(avisos ? [{ id: 'avisos' as const, titulo: 'Avisos (opcional)', texto: 'Quer um aviso no celular quando o descanso acabar?' }] : []),
  ]
}

// Onde parou (para retomar). Sem armazenamento, começa do início.
export function lerPasso(): number {
  try {
    return Math.max(0, Math.floor(Number(localStorage.getItem(PASSO)) || 0))
  } catch {
    return 0
  }
}
export function guardarPasso(n: number) {
  try {
    localStorage.setItem(PASSO, String(n))
  } catch {
    /* sem armazenamento */
  }
}
