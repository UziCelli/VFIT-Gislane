import { describe, expect, it } from 'vitest'
import { escolherTraseiraPrincipal, restricoesVideo, zoomUm, type Dispositivo } from './camera'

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
