import { aoVoltar } from './voltar'

// Balançar o celular para reportar um problema (selo Beta). Sensor: `devicemotion` do navegador.
// iPhone (iOS 13+) só libera o sensor depois de um toque que chame `DeviceMotionEvent.requestPermission()`;
// Android e computador não pedem nada. Sem sensor ou sem permissão, o selo Beta no canto faz o mesmo.

// Um balanço = vários trancos fortes, de um lado e do outro, em pouco tempo. O celular lê o sensor umas
// 60 vezes por segundo, então duas leituras seguidas quase não mudam: medimos a aceleração SEM a gravidade
// (o movimento da mão) e contamos cada vez que ela passa do limite e volta. Andar ou o celular no bolso dão
// picos fracos ou espaçados; por isso pedimos 4 trancos acima de 12 m/s² em 1,2 s.
export const LIMIAR = 12 // m/s² de aceleração da mão (sem a gravidade)
export const TRANCOS = 4
export const JANELA_MS = 1200
export const PAUSA_MS = 3000 // depois de reconhecer um balanço, ignora o sensor por 3 s

export type Leitura = { x: number; y: number; z: number; t: number }

// Detector puro (testável): recebe a aceleração sem a gravidade e diz quando houve um balanço.
// Um tranco conta ao passar do limite; o próximo só conta depois de a força cair abaixo da metade
// (na virada da mão ela passa perto de zero), então ficar várias leituras acima do limite vale um só.
export function criarDetector(limiar = LIMIAR, trancos = TRANCOS, janelaMs = JANELA_MS, pausaMs = PAUSA_MS) {
  let acima = false
  let picos: number[] = []
  let calmoAte = 0
  return (l: Leitura): boolean => {
    if (l.t < calmoAte) return false
    const forca = Math.hypot(l.x, l.y, l.z)
    if (acima) {
      if (forca < limiar / 2) acima = false
      return false
    }
    if (forca < limiar) return false
    acima = true
    picos = [...picos.filter((t) => l.t - t <= janelaMs), l.t]
    if (picos.length < trancos) return false
    picos = []
    acima = false
    calmoAte = l.t + pausaMs
    return true
  }
}

// Celular sem `acceleration` (só com a gravidade junto): estima a gravidade com uma média lenta
// e tira ela da leitura. Constante de tempo de 0,3 s, para não depender de quantas leituras por segundo.
export function semGravidade(tau = 300) {
  let g: Leitura | null = null
  return (l: Leitura): Leitura => {
    if (!g) {
      g = l
      return { x: 0, y: 0, z: 0, t: l.t }
    }
    const k = Math.min(1, Math.max(0, l.t - g.t) / (tau + Math.max(0, l.t - g.t)))
    g = { x: g.x + k * (l.x - g.x), y: g.y + k * (l.y - g.y), z: g.z + k * (l.z - g.z), t: l.t }
    return { x: l.x - g.x, y: l.y - g.y, z: l.z - g.z, t: l.t }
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

// Quem já ouvia o sensor antes do "Permitir" volta a ouvir depois dele (o iPhone pode não entregar
// leituras a quem se inscreveu antes da permissão).
const aoLiberar = new Set<() => void>()

// Chamar dentro de um toque (exigência do iPhone). Devolve se o sensor ficou liberado.
export async function pedirBalanco(): Promise<boolean> {
  const c = classe()
  if (!c) return false
  if (typeof c.requestPermission !== 'function') return true
  try {
    const r = await c.requestPermission()
    gravar(r === 'granted' ? 'ok' : 'negado')
    if (r === 'granted') aoLiberar.forEach((f) => f())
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
  const tirarGravidade = semGravidade()
  const ouvir = (e: DeviceMotionEvent) => {
    const a = e.acceleration
    const l =
      a?.x != null && a.y != null && a.z != null
        ? { x: a.x, y: a.y, z: a.z, t: e.timeStamp }
        : (() => {
            const g = e.accelerationIncludingGravity
            return g?.x != null && g.y != null && g.z != null ? tirarGravidade({ x: g.x, y: g.y, z: g.z, t: e.timeStamp }) : null
          })()
    if (l && detectar(l)) aoBalancar()
  }
  // App escondido (tela bloqueada, outro app): sensor desligado. Na volta ele religa só depois que a tela
  // aparecer (aoVoltar): religar o sensor junto com o primeiro quadro deixava a tela preta por alguns segundos.
  const escondido = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'
  const desligar = () => window.removeEventListener('devicemotion', ouvir)
  const ligar = () => {
    desligar()
    if (!escondido()) window.addEventListener('devicemotion', ouvir)
  }
  const aoEsconder = () => { if (escondido()) desligar() }
  ligar()
  aoLiberar.add(ligar)
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', aoEsconder)
  const pararVolta = aoVoltar(ligar)
  return () => {
    aoLiberar.delete(ligar)
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', aoEsconder)
    pararVolta()
    desligar()
  }
}
