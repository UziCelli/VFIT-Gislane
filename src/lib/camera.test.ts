import { describe, expect, it } from 'vitest'
import { aparelhoDe, bloqueioDe, escolherTraseiraPrincipal, MENSAGEM_FALHA, mensagemFalha, passosLiberar, TITULO_BLOQUEIO, restricoesVideo, sistemaEspelhaFrontal, tipoFalhaCamera, transformPrevia, zoomUm, type Dispositivo } from './camera'

const cam = (deviceId: string, label: string): Dispositivo => ({ deviceId, label, kind: 'videoinput' })

describe('câmera traseira principal (1x)', () => {
  it('iPhone em português: pega a Câmera Traseira, não a ultra-angular nem a virtual', () => {
    const lista = [
      cam('f', 'Câmera Frontal'),
      cam('u', 'Câmera Ultra-Angular Traseira'),
      cam('t', 'Câmera Tripla Traseira'),
      cam('d', 'Câmera Dupla Grande-Angular Traseira'),
      cam('p', 'Câmera Traseira'),
      cam('z', 'Câmera Teleobjetiva Traseira'),
    ]
    expect(escolherTraseiraPrincipal(lista)).toBe('p')
  })

  it('iPhone em inglês', () => {
    const lista = [cam('f', 'Front Camera'), cam('u', 'Back Ultra Wide Camera'), cam('d', 'Back Dual Wide Camera'), cam('p', 'Back Camera')]
    expect(escolherTraseiraPrincipal(lista)).toBe('p')
  })

  it('Android: a primeira traseira (a principal)', () => {
    const lista = [cam('0', 'camera2 0, facing back'), cam('1', 'camera2 1, facing front'), cam('2', 'camera2 2, facing back')]
    expect(escolherTraseiraPrincipal(lista)).toBe('0')
  })

  it('sem nomes (antes da permissão) ou só frontal: não escolhe', () => {
    expect(escolherTraseiraPrincipal([cam('a', ''), cam('b', '')])).toBeUndefined()
    expect(escolherTraseiraPrincipal([cam('f', 'Câmera Frontal')])).toBeUndefined()
    expect(escolherTraseiraPrincipal([{ deviceId: 'm', label: 'Back Microphone', kind: 'audioinput' }])).toBeUndefined()
  })
})

describe('restrições da câmera', () => {
  it('traseira por lado, frontal por lado, ou a câmera exata', () => {
    expect(restricoesVideo(false).facingMode).toBe('environment')
    expect(restricoesVideo(true).facingMode).toBe('user')
    const exata = restricoesVideo(false, 'p')
    expect(exata.deviceId).toEqual({ exact: 'p' })
    expect(exata.facingMode).toBeUndefined()
    expect(exata.height).toEqual({ ideal: 1280 })
  })

  it('zoom 1x só quando a câmera aceita', () => {
    expect(zoomUm({ zoom: { min: 1, max: 10 } })).toBe(1)
    expect(zoomUm({ zoom: { min: 0.5, max: 6 } })).toBe(1)
    expect(zoomUm({ zoom: { min: 2, max: 6 } })).toBeUndefined()
    expect(zoomUm({})).toBeUndefined()
    expect(zoomUm(undefined)).toBeUndefined()
    expect(zoomUm({ zoom: { min: 1, max: 10 } }, 'Câmera Traseira')).toBe(1)
    // Câmera virtual: zoom 1 seria a 0,5x, então não pede.
    expect(zoomUm({ zoom: { min: 1, max: 15 } }, 'Back Triple Camera')).toBeUndefined()
    expect(zoomUm({ zoom: { min: 1, max: 15 } }, 'Câmera Dupla Grande-Angular Traseira')).toBeUndefined()
  })
})

describe('frontal sem espelho na prévia', () => {
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
  const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15'
  const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'

  it('iPhone e iPad espelham a frontal; Android e Mac sem toque, não', () => {
    expect(sistemaEspelhaFrontal(IPHONE, 5)).toBe(true)
    expect(sistemaEspelhaFrontal(IPAD, 5)).toBe(true)
    expect(sistemaEspelhaFrontal(IPAD, 0)).toBe(false)
    expect(sistemaEspelhaFrontal(ANDROID, 5)).toBe(false)
  })

  it('só desfaz o espelho na frontal de quem espelha; traseira nunca muda', () => {
    expect(transformPrevia(true, true)).toBe('scaleX(-1)')
    expect(transformPrevia(true, false)).toBe('none')
    expect(transformPrevia(false, true)).toBe('none')
  })
})

describe('câmera bloqueada', () => {
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
  const erro = (name: string) => Object.assign(new Error('x'), { name })
  it('classifica o erro do getUserMedia', () => {
    expect(tipoFalhaCamera(erro('NotAllowedError'))).toBe('negada')
    expect(tipoFalhaCamera(erro('SecurityError'))).toBe('negada')
    expect(tipoFalhaCamera(erro('NotFoundError'))).toBe('sem-camera')
    expect(tipoFalhaCamera(erro('OverconstrainedError'))).toBe('sem-camera')
    expect(tipoFalhaCamera(erro('NotReadableError'))).toBe('ocupada')
    expect(tipoFalhaCamera(erro('TypeError'))).toBe('outra')
    expect(tipoFalhaCamera(null)).toBe('outra')
  })
  it('separa iPhone no app da tela inicial, iPhone no Safari, Android e computador', () => {
    expect(aparelhoDe(IPHONE, 5, true)).toBe('ios-app')
    expect(aparelhoDe(IPHONE, 5, false)).toBe('ios-navegador')
    expect(aparelhoDe('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, true)).toBe('ios-app') // iPad
    expect(aparelhoDe('Mozilla/5.0 (Linux; Android 14; Pixel 7)', 5, false)).toBe('android')
    expect(aparelhoDe('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, false)).toBe('computador')
  })
  it('passo a passo cita câmera e microfone só quando a gravação tem som', () => {
    for (const a of ['ios-app', 'ios-navegador', 'android', 'computador'] as const) {
      const comSom = passosLiberar(a, 'ambos', 'VFITCOACH').join(' ')
      expect(comSom).toContain('Câmera e Microfone')
      expect(passosLiberar(a, 'camera', 'VFITCOACH').join(' ')).not.toContain('Microfone')
      expect(comSom).toContain('Tentar de novo')
    }
    expect(passosLiberar('ios-app', 'camera', 'VFITCOACH').join(' ')).toContain('Ajustes do iPhone')
    expect(passosLiberar('ios-app', 'camera', 'VFITCOACH').join(' ')).toContain('Feche o VFITCOACH de vez')
    expect(passosLiberar('ios-navegador', 'camera', 'X').join(' ')).toContain('Ajustes do Site')
  })
  it('coach com a câmera liberada e só o microfone negado: passo a passo cita só o Microfone', () => {
    expect(bloqueioDe(false, true)).toBe('microfone')
    expect(bloqueioDe(true, true)).toBe('ambos')
    expect(bloqueioDe(true, false)).toBe('camera')
    expect(bloqueioDe(false, false)).toBeNull()
    expect(TITULO_BLOQUEIO.microfone).toBe('O microfone está bloqueado para o app.')
    const passos = passosLiberar('ios-app', 'microfone', 'VFITCOACH').join(' ')
    expect(passos).toContain('Desça até Microfone')
    expect(passos).not.toContain('Câmera')
  })
  it('câmera em uso: com som, avisa que pode ser o microfone (ligação, ditado)', () => {
    expect(mensagemFalha('ocupada', true)).toContain('microfone')
    expect(mensagemFalha('ocupada', false)).toBe(MENSAGEM_FALHA.ocupada)
    expect(mensagemFalha('sem-camera', true)).toBe(MENSAGEM_FALHA['sem-camera'])
  })
})
