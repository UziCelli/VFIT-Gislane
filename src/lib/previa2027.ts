import type { RespostaConvite } from './push'

// Prévia de 2027 (#457, parte da #352): uma tela no Início do aluno com 2 imagens fictícias da marca.
// "Já viu" fica no aparelho, por pessoa (Victor, 16/12/2026: "pode ficar no aparelho mesmo").
export const CHAVE_PREVIA = 'forca-previa-2027-vista'
const chave = (uid: string) => `${CHAVE_PREVIA}:${uid}`

// Sem armazenamento (ou no e2e) conta como vista: não abre sozinha em laço; o botão do Início continua abrindo.
export function previaVista(uid: string): boolean {
  try {
    return navigator.webdriver || localStorage.getItem(chave(uid)) != null
  } catch {
    return true
  }
}
export function marcarPreviaVista(uid: string) {
  try {
    localStorage.setItem(chave(uid), '1')
  } catch {
    /* sem armazenamento */
  }
}

// Abre sozinha só no Início, fora do treino (aberto ou em andamento), depois de tudo o que vem antes:
// tutorial, novidades/tour e mini onboarding do beta pendentes, e nunca na mesma abertura de outra janela
// (aceite da Política, outro onboarding ou Pix automático). Quem ainda não viu o tour vê o tour antes.
export type CondicoesPrevia = {
  vista: boolean
  noInicio: boolean
  emTreino: boolean
  outraPendente: boolean
  outraJanelaNestaAbertura: boolean
}
export const abrirPreviaSozinha = (c: CondicoesPrevia): boolean =>
  !c.vista && c.noInicio && !c.emTreino && !c.outraPendente && !c.outraJanelaNestaAbertura

// "Dar feedback" na prévia: só com a campanha de feedback ligada para este aluno e sem pausa
// (60 dias depois de responder, "Agora não" ou "Não me convide"). Sem resposta confirmada (null), não mostra.
export const mostrarDarFeedback = (r: Pick<RespostaConvite, 'campanha' | 'recusou' | 'pausado'> | null, silencioLocal: boolean): boolean =>
  !!r && r.campanha === true && !r.recusou && !r.pausado && !silencioLocal
