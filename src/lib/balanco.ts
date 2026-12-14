// Balançar o celular para reportar um problema (selo Beta). Sensor: `devicemotion` do navegador.
// iPhone (iOS 13+) só libera o sensor depois de um toque que chame `DeviceMotionEvent.requestPermission()`;
// Android e computador não pedem nada. Sem sensor ou sem permissão, o selo Beta no canto faz o mesmo.

// Um balanço = vários trancos fortes em pouco tempo. Andar, correr ou o celular no bolso durante a série
// dão trancos isolados ou fracos; por isso pedimos 4 trancos acima de 28 m/s² de diferença em 1,2 s.
export const LIMIAR = 28 // m/s²: diferença entre duas leituras seguidas (com gravidade)
export const TRANCOS = 4
export const JANELA_MS = 1200
export const PAUSA_MS = 3000 // depois de reconhecer um balanço, ignora o sensor por 3 s

export type Leitura = { x: number; y: number; z: number; t: number }

// Detector puro (testável): recebe as leituras e diz quando houve um balanço.
export function criarDetector(limiar = LIMIAR, trancos = TRANCOS, janelaMs = JANELA_MS, pausaMs = PAUSA_MS) {
  let anterior: Leitura | null = null
  let picos: number[] = []
  let calmoAte = 0
  return (l: Leitura): boolean => {
    const a = anterior
    anterior = l
    if (!a || l.t < calmoAte) return false
    const delta = Math.hypot(l.x - a.x, l.y - a.y, l.z - a.z)
    if (delta < limiar) return false
    picos = [...picos.filter((t) => l.t - t <= janelaMs), l.t]
    if (picos.length < trancos) return false
    picos = []
    calmoAte = l.t + pausaMs
    return true
  }
}

type ComPermissao = { requestPermission?: () => Promise<'granted' | 'denied'> }
const classe = (): ComPermissao | null => (typeof window !== 'undefined' && 'DeviceMotionEvent' in window ? (window.DeviceMotionEvent as unknown as ComPermissao) : null)

export const temSensor = (): boolean => classe() != null
// Só o iPhone tem `requestPermission`; nos outros o sensor já vem liberado.
export const precisaPermissao = (): boolean => typeof classe()?.requestPermission === 'function'

const CHAVE = 'forca-balanco' // 'ok' | 'negado': resposta do iPhone guardada neste aparelho
const ler = (): string | null => {
  try {
    return localStorage.getItem(CHAVE)
  } catch {
    return null
  }
}
const gravar = (v: string) => {
  try {
    localStorage.setItem(CHAVE, v)
  } catch {
    /* sem armazenamento: pergunta de novo no próximo onboarding */
  }
}

// iPhone que nunca respondeu (pulou o teste do onboarding): o toque no selo Beta pede a permissão.
export const balancoNuncaPerguntado = (): boolean => precisaPermissao() && ler() == null

// O sensor já pode ser ouvido sem pedir nada? (iPhone só depois do "Permitir".)
export const balancoLiberado = (): boolean => temSensor() && (!precisaPermissao() || ler() === 'ok')

// Chamar dentro de um toque (exigência do iPhone). Devolve se o sensor ficou liberado.
export async function pedirBalanco(): Promise<boolean> {
  const c = classe()
  if (!c) return false
  if (typeof c.requestPermission !== 'function') return true
  try {
    const r = await c.requestPermission()
    gravar(r === 'granted' ? 'ok' : 'negado')
    return r === 'granted'
  } catch {
    gravar('negado')
    return false
  }
}

// Avisa a cada balanço. Devolve a função que para de ouvir.
export function ouvirBalanco(aoBalancar: () => void): () => void {
  if (!temSensor()) return () => {}
  const detectar = criarDetector()
  const ouvir = (e: DeviceMotionEvent) => {
    const g = e.accelerationIncludingGravity
    if (g?.x == null || g.y == null || g.z == null) return
    if (detectar({ x: g.x, y: g.y, z: g.z, t: e.timeStamp })) aoBalancar()
  }
  window.addEventListener('devicemotion', ouvir)
  return () => window.removeEventListener('devicemotion', ouvir)
}
