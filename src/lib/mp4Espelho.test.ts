import { describe, expect, it } from 'vitest'
import { desespelharMp4 } from './mp4Espelho'

const UM = 0x10000

// Caixa MP4: tamanho + tipo + conteúdo.
function caixa(tipo: string, ...conteudo: Uint8Array[]): Uint8Array {
  const tam = 8 + conteudo.reduce((s, c) => s + c.length, 0)
  const out = new Uint8Array(tam)
  new DataView(out.buffer).setUint32(0, tam)
  out.set([...tipo].map((ch) => ch.charCodeAt(0)), 4)
  let o = 8
  for (const c of conteudo) (out.set(c, o), (o += c.length))
  return out
}

// tkhd versão 0 com a matriz [a b u c d v x y w] (a, b, c, d, x, y em 16.16) e largura/altura em pixels.
function tkhd(matriz: number[], larg: number, alt: number): Uint8Array {
  const corpo = new Uint8Array(4 + 20 + 16 + 36 + 8)
  const v = new DataView(corpo.buffer)
  const m = 4 + 20 + 16
  matriz.forEach((n, i) => v.setInt32(m + i * 4, n))
  v.setUint32(m + 36, larg * UM)
  v.setUint32(m + 40, alt * UM)
  return caixa('tkhd', corpo)
}

const matrizDe = (arq: Uint8Array) => {
  const v = new DataView(arq.buffer)
  const ini = arq.length - 44 // última caixa é o tkhd do vídeo: matriz + largura + altura no fim
  return Array.from({ length: 9 }, (_, i) => v.getInt32(ini + i * 4))
}

const NORMAL = [UM, 0, 0, 0, UM, 0, 0, 0, 0x40000000]
const ESPELHO = [-UM, 0, 0, 0, UM, 0, 720 * UM, 0, 0x40000000] // espelho horizontal de um vídeo 720 de largura

const mp4 = (videoTkhd: Uint8Array) =>
  Uint8Array.from([...caixa('ftyp', new Uint8Array(8)), ...caixa('moov', caixa('trak', tkhd(NORMAL, 0, 0)), caixa('trak', videoTkhd))])

describe('tirar o espelho do MP4 gravado', () => {
  it('vídeo espelhado (frontal do iPhone) volta para a imagem como ela é', () => {
    const arq = mp4(tkhd(ESPELHO, 720, 1280))
    expect(desespelharMp4(arq.buffer)).toBe(1)
    expect(matrizDe(arq)).toEqual(NORMAL)
  })

  it('espelho junto com giro de 90°: tira só o espelho, mantém o giro', () => {
    const giroEspelho = [0, UM, 0, UM, 0, 0, 0, 0, 0x40000000] // determinante negativo
    const arq = mp4(tkhd(giroEspelho, 1280, 720))
    expect(desespelharMp4(arq.buffer)).toBe(1)
    const [a, b, , c, d, , x, y] = matrizDe(arq)
    expect([a, b, c, d]).toEqual([0, -UM, UM, 0]) // giro puro (determinante positivo)
    expect([x, y]).toEqual([0, 1280 * UM])
  })

  it('vídeo sem espelho, áudio e arquivo que não é MP4 ficam como estão', () => {
    const arq = mp4(tkhd(NORMAL, 720, 1280))
    const antes = arq.slice()
    expect(desespelharMp4(arq.buffer)).toBe(0)
    expect(arq).toEqual(antes)
    expect(desespelharMp4(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]).buffer)).toBe(0) // webm
    expect(desespelharMp4(new ArrayBuffer(0))).toBe(0)
  })

  it('caixa com tamanho quebrado não trava nem muda nada', () => {
    const arq = mp4(tkhd(ESPELHO, 720, 1280))
    new DataView(arq.buffer).setUint32(16, 999_999) // tamanho do moov maior que o arquivo
    expect(desespelharMp4(arq.buffer)).toBe(0)
  })
})
