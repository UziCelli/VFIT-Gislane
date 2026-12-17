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

// Por que a câmera não abriu (nome do erro do getUserMedia). "negada": o navegador ou o sistema bloqueou; no iPhone
// e no app da tela inicial ele não pergunta de novo, então o app mostra como liberar em vez de um botão que não faz nada.
export type FalhaCamera = 'negada' | 'sem-camera' | 'ocupada' | 'outra'
export function tipoFalhaCamera(e: unknown): FalhaCamera {
  const nome = (e as { name?: unknown } | null)?.name
  if (nome === 'NotAllowedError' || nome === 'SecurityError' || nome === 'PermissionDeniedError') return 'negada'
  if (nome === 'NotFoundError' || nome === 'OverconstrainedError' || nome === 'DevicesNotFoundError') return 'sem-camera'
  if (nome === 'NotReadableError' || nome === 'TrackStartError' || nome === 'AbortError') return 'ocupada'
  return 'outra'
}

export const MENSAGEM_FALHA: Record<Exclude<FalhaCamera, 'negada'>, string> = {
  'sem-camera': 'Não achamos a câmera deste aparelho. Use Escolher da galeria.',
  ocupada: 'A câmera está em uso por outro app. Feche o outro app e tente de novo.',
  outra: 'Não deu para abrir a câmera. Tente de novo ou use Escolher da galeria.',
}
// Com som (orientação do coach) o microfone também entra: ele pode ser o que está em uso (ligação, ditado).
export const mensagemFalha = (f: Exclude<FalhaCamera, 'negada'>, comAudio: boolean) =>
  comAudio && f === 'ocupada' ? 'A câmera ou o microfone está em uso por outro app (ligação, ditado). Feche e tente de novo.' : MENSAGEM_FALHA[f]

// O que está bloqueado. Com som, a câmera pode estar liberada e só o microfone negado (o aluno grava, o coach não).
export type Bloqueio = 'camera' | 'microfone' | 'ambos'
export function bloqueioDe(camera: boolean, microfone: boolean): Bloqueio | null {
  return camera && microfone ? 'ambos' : camera ? 'camera' : microfone ? 'microfone' : null
}
export const TITULO_BLOQUEIO: Record<Bloqueio, string> = {
  camera: 'A câmera está bloqueada para o app.',
  microfone: 'O microfone está bloqueado para o app.',
  ambos: 'A câmera e o microfone estão bloqueados para o app.',
}
const NOME_BLOQUEIO: Record<Bloqueio, string> = { camera: 'Câmera', microfone: 'Microfone', ambos: 'Câmera e Microfone' }

export type Aparelho = 'ios-app' | 'ios-navegador' | 'android' | 'computador'
export function aparelhoDe(ua: string, toques: number, telaInicial: boolean): Aparelho {
  if (sistemaEspelhaFrontal(ua, toques)) return telaInicial ? 'ios-app' : 'ios-navegador'
  return /Android/i.test(ua) ? 'android' : 'computador'
}

// Passo a passo para liberar o que está bloqueado (câmera, microfone ou os dois) em cada aparelho.
export function passosLiberar(aparelho: Aparelho, bloqueio: Bloqueio, nomeApp: string): string[] {
  const o = NOME_BLOQUEIO[bloqueio]
  switch (aparelho) {
    case 'ios-app':
      return [
        'Abra os Ajustes do iPhone e entre em Safari (no iOS 18 ou mais novo: Apps → Safari).',
        `Desça até ${o} e escolha Perguntar ou Permitir.`,
        `Feche o ${nomeApp} de vez (deslize de baixo para cima e tire da lista) e abra de novo.`,
        'Toque em Tentar de novo e escolha Permitir.',
      ]
    case 'ios-navegador':
      return [
        'Toque em aA (ou ⋯) ao lado do endereço e depois em Ajustes do Site.',
        `Em ${o}, escolha Permitir.`,
        'Recarregue a página e toque em Tentar de novo.',
        `Se não achar: Ajustes do iPhone → Safari → ${o} → Permitir.`,
      ]
    case 'android':
      return [
        'Toque no ícone ao lado do endereço (cadeado ou ajustes) e depois em Permissões.',
        `Ative ${o}.`,
        `No app instalado: Configurações do Android → Apps → ${nomeApp} (ou Chrome) → Permissões.`,
        'Volte e toque em Tentar de novo.',
      ]
    default:
      return [`Clique no cadeado ao lado do endereço e permita ${o}.`, 'Recarregue a página e clique em Tentar de novo.']
  }
}
