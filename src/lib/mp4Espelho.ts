// Vídeo MP4 gravado com a câmera frontal no iPhone: o WebKit marca a imagem como espelhada e grava esse espelho na
// matriz da faixa de vídeo ('tkhd'), então o arquivo toca espelhado. Aqui tiramos só o espelho da matriz, sem
// reprocessar o vídeo. Funções puras sobre os bytes (testadas em mp4Espelho.test.ts).

const UM = 0x10000 // 1.0 em ponto fixo 16.16

const tipoEm = (v: DataView, o: number) =>
  String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3))

// Caixas (boxes) entre ini e fim: tipo, início do conteúdo e fim da caixa.
function caixas(v: DataView, ini: number, fim: number): { tipo: string; corpo: number; fim: number }[] {
  const lista: { tipo: string; corpo: number; fim: number }[] = []
  let o = ini
  while (o + 8 <= fim) {
    let tam = v.getUint32(o)
    let cab = 8
    if (tam === 1) {
      if (o + 16 > fim) break
      tam = Number(v.getBigUint64(o + 8))
      cab = 16
    } else if (tam === 0) tam = fim - o
    if (tam < cab || o + tam > fim) break
    lista.push({ tipo: tipoEm(v, o + 4), corpo: o + cab, fim: o + tam })
    o += tam
  }
  return lista
}

// Desfaz o espelho da matriz de cada faixa de vídeo (largura > 0) cujo determinante é negativo (há espelho).
// Muda os bytes no lugar e diz quantas faixas mudou. Arquivo que não é MP4 ou sem espelho: 0, nada muda.
export function desespelharMp4(buf: ArrayBuffer): number {
  const v = new DataView(buf)
  let mudou = 0
  for (const moov of caixas(v, 0, buf.byteLength).filter((c) => c.tipo === 'moov')) {
    for (const trak of caixas(v, moov.corpo, moov.fim).filter((c) => c.tipo === 'trak')) {
      for (const tkhd of caixas(v, trak.corpo, trak.fim).filter((c) => c.tipo === 'tkhd')) {
        const versao = v.getUint8(tkhd.corpo)
        const m = tkhd.corpo + 4 + (versao === 1 ? 32 : 20) + 16 // matriz depois dos campos de tempo e de layer/volume
        if (m + 36 + 8 > tkhd.fim) continue
        const larg = v.getUint32(m + 36) / UM
        if (!larg) continue // faixa de áudio
        const a = v.getInt32(m), b = v.getInt32(m + 4), c = v.getInt32(m + 12), d = v.getInt32(m + 16)
        if (a * d - b * c >= 0) continue // sem espelho
        // Espelho aplicado antes da matriz (x -> largura - x): nega a 1ª coluna e acerta o deslocamento.
        v.setInt32(m, -a)
        v.setInt32(m + 4, -b)
        v.setInt32(m + 24, Math.round(v.getInt32(m + 24) + a * larg))
        v.setInt32(m + 28, Math.round(v.getInt32(m + 28) + b * larg))
        mudou++
      }
    }
  }
  return mudou
}
