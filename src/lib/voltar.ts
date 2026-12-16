// Volta ao app (16/12/2026): ao desbloquear o celular, o Chrome do Android precisa de um quadro novo para
// redesenhar a tela (src/main.tsx força esse quadro). Trabalho feito na hora da volta (consultas, renderizar
// telas inteiras, religar o sensor do balanço, procurar versão nova) atrasa esse quadro, e a tela fica preta
// por alguns segundos. Aqui o trabalho da volta espera a tela aparecer: um quadro e depois `atrasoMs`.
// Se o app sumir de novo antes disso, o trabalho é cancelado.
export const VOLTA_MS = 1200

type Doc = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>

export function aoVoltar(fazer: () => void, atrasoMs = VOLTA_MS, doc: Doc | undefined = typeof document !== 'undefined' ? document : undefined): () => void {
  if (!doc) return () => {}
  let quadro: number | null = null
  let espera: ReturnType<typeof setTimeout> | null = null
  const cancelar = () => {
    if (quadro != null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(quadro)
    if (espera != null) clearTimeout(espera)
    quadro = null
    espera = null
  }
  const agendar = () => {
    espera = setTimeout(() => {
      espera = null
      if (doc.visibilityState === 'visible') fazer()
    }, atrasoMs)
  }
  const trocou = () => {
    cancelar()
    if (doc.visibilityState !== 'visible') return
    // Sem requestAnimationFrame (testes, navegador antigo): só o atraso.
    if (typeof requestAnimationFrame === 'function') quadro = requestAnimationFrame(() => { quadro = null; agendar() })
    else agendar()
  }
  doc.addEventListener('visibilitychange', trocou)
  return () => {
    cancelar()
    doc.removeEventListener('visibilitychange', trocou)
  }
}
