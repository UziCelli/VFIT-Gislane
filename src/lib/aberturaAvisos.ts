// Uma janela automática por abertura do app (#457). Onboardings (tutorial, novidades, tour, beta), o aceite dos termos
// e o Pix automático marcam aqui ao abrir; o que tem prioridade menor (a prévia de 2027) espera a próxima abertura.
// "Abertura" = carregar o app: fica só na memória, recarregar começa do zero.
let ocupada = false

export const marcarJanelaNestaAbertura = () => {
  ocupada = true
}
export const janelaNestaAbertura = () => ocupada
