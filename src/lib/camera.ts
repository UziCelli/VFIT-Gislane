// Câmera da gravação de vídeo (Gravador). Funções puras: escolha da câmera traseira principal (1x) e restrições.
// iPhone com várias câmeras traseiras: "environment" pode cair na ultra-angular (0,5x) ou numa câmera virtual
// (dupla/tripla). Depois da permissão os nomes aparecem; aí trocamos para a traseira principal, a "1x".

export type Dispositivo = { deviceId: string; label: string; kind: string }

const TRASEIRA = /\b(back|rear|environment)\b|traseira|trás|posterior/i
const FRENTE = /\b(front|user|facetime|selfie)\b|frontal|dianteira/i
// Lentes que não são a 1x (ou câmeras virtuais que trocam de lente sozinhas).
const OUTRA_LENTE = /ultra|wide|grande[- ]?angular|tele|dual|dupla|triple|tripla|macro|depth|profundidade|infra|lidar|true ?depth/i

// deviceId da traseira principal, ou undefined se os nomes não deixam escolher com segurança.
export function escolherTraseiraPrincipal(lista: readonly Dispositivo[]): string | undefined {
  const traseiras = lista.filter((d) => d.kind === 'videoinput' && d.deviceId && TRASEIRA.test(d.label) && !FRENTE.test(d.label))
  return traseiras.find((d) => !OUTRA_LENTE.test(d.label))?.deviceId
}

// Restrições de vídeo: retrato, 720p, 30 fps. Com deviceId, aquela câmera exata; senão, pelo lado.
export function restricoesVideo(deFrente: boolean, deviceId?: string): MediaTrackConstraints {
  const base: MediaTrackConstraints = { width: { ideal: 720 }, height: { ideal: 1280 }, frameRate: { ideal: 30 } }
  return deviceId ? { ...base, deviceId: { exact: deviceId } } : { ...base, facingMode: deFrente ? 'user' : 'environment' }
}

// Zoom 1x quando a câmera tem zoom (Android e alguns iPhones): undefined quando não dá para pedir.
// Numa câmera virtual do iPhone (dupla/tripla) o zoom 1 é a ultra-angular (0,5x): aí não mexe no zoom.
export function zoomUm(capacidades: { zoom?: { min?: number; max?: number } } | undefined, rotulo = ''): number | undefined {
  if (OUTRA_LENTE.test(rotulo)) return undefined
  const z = capacidades?.zoom
  if (!z || typeof z.min !== 'number' || typeof z.max !== 'number') return undefined
  return z.min <= 1 && z.max >= 1 ? 1 : undefined
}

// iPhone/iPad (lá todo navegador usa o WebKit): a prévia ao vivo da câmera frontal vem espelhada pelo sistema, mesmo
// com "Espelhar Câmera Frontal" desligado nos Ajustes. Nesse caso a prévia precisa de scaleX(-1) para mostrar a imagem
// como ela é. iPad novo se apresenta como Mac, mas tem toque.
export function sistemaEspelhaFrontal(ua: string, toques: number): boolean {
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && toques > 1)
}

// Transformação da prévia ao vivo: sempre a imagem como ela é (sem espelho), igual ao vídeo gravado.
export const transformPrevia = (deFrente: boolean, sistemaEspelha: boolean) => (deFrente && sistemaEspelha ? 'scaleX(-1)' : 'none')
