// Erro técnico de medição (ETM) das dobras e dos perímetros. Funções puras.
// Cada ponto pode ter de 2 a 4 medidas (MAX_MEDIDAS) na mesma avaliação. Com 2, vale a média. Se as 2 diferem além da
// tolerância, pede-se a próxima; com 3 ou mais vale a média das 2 mais próximas (avaliarPonto) e a coleta para assim
// que algum par fica dentro da tolerância. O ETM do aluno usa só os pares 1ª×2ª de todas as avaliações
// (ETM = √(Σd² / 2n); ETM% = ETM ÷ média × 100); a 3ª e a 4ª não entram, para não enviesar o ETM para baixo. Tolerância usada (intra-avaliador, referência ISAK citada por
// Ulijaszek & Kerr 1999): dobras até 5%, perímetros até 1%. A menor mudança real (MMR, 95%) = 1,96 × √2 × ETM.
// Fontes: docs/evidencias-avaliacao.md e aba Referências.

export const TOLERANCIA = { dobra: 5, perimetro: 1 } as const // %
export const MIN_PARES = 5 // abaixo disso o ETM do aluno ainda não é confiável
const Z95 = 1.96 * Math.SQRT2

export const MAX_MEDIDAS = 4 // medidas por ponto: 1ª + até 3 repetições

type Mapa = Partial<Record<string, number>>
export type MedidasDuplas = {
  dobras: Mapa; dobras2?: Mapa; dobras3?: Mapa; dobras4?: Mapa
  perimetros: Mapa; perimetros2?: Mapa; perimetros3?: Mapa; perimetros4?: Mapa
}
type Tipo = 'dobras' | 'perimetros'

// Campos da avaliação com a 1ª, 2ª, 3ª e 4ª medida de cada tipo, em ordem.
export const camposMedida = (tipo: Tipo) => [tipo, `${tipo}2`, `${tipo}3`, `${tipo}4`] as const

// Pares (1ª, 2ª medida) de um tipo, em todas as avaliações dadas.
export function pares(avs: MedidasDuplas[], tipo: Tipo): [number, number][] {
  const k2 = tipo === 'dobras' ? 'dobras2' : 'perimetros2'
  return avs.flatMap((a) => Object.entries(a[k2] ?? {}).flatMap(([id, b]) => (b != null && a[tipo][id] != null ? [[a[tipo][id]!, b] as [number, number]] : [])))
}

export type Etm = { abs: number; pct: number; n: number; dentro: boolean }
export function etm(ps: [number, number][], tipo: 'dobra' | 'perimetro'): Etm | null {
  if (!ps.length) return null
  const abs = Math.sqrt(ps.reduce((s, [a, b]) => s + (a - b) ** 2, 0) / (2 * ps.length))
  const media = ps.reduce((s, [a, b]) => s + a + b, 0) / (2 * ps.length)
  const pct = media > 0 ? (abs / media) * 100 : 0
  return { abs: Math.round(abs * 100) / 100, pct: Math.round(pct * 10) / 10, n: ps.length, dentro: pct <= TOLERANCIA[tipo] }
}

// Menor mudança real (mesma unidade da medida) para um valor, a partir do ETM% do aluno. Sem ETM confiável: null.
export const mudancaReal = (e: Etm | null, valor: number) => (e && e.n >= MIN_PARES ? (Z95 * e.pct * valor) / 100 : null)

// Média das duas medidas (a 2ª é opcional).
export function mediaDupla(a: Mapa, b: Mapa | undefined): Partial<Record<string, number>> {
  return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, b?.[k] != null && v != null ? Math.round(((v + b[k]!) / 2) * 10) / 10 : v]))
}

// Pontos desta avaliação em que as 2 medidas diferem além da tolerância (pede a 3ª medida).
export function foraDaTolerancia(a: Mapa, b: Mapa | undefined, tipo: 'dobra' | 'perimetro') {
  return Object.entries(b ?? {}).flatMap(([id, y]) => {
    const x = a[id]
    if (x == null || y == null) return []
    const dif = (Math.abs(x - y) / ((x + y) / 2)) * 100
    return dif > TOLERANCIA[tipo] ? [{ id, a: x, b: y, pct: Math.round(dif) }] : []
  })
}

// As medidas de um ponto na ordem 1ª, 2ª, 3ª, 4ª (só as preenchidas). Sem a 1ª, o ponto não conta.
export function valoresDoPonto(a: MedidasDuplas, tipo: Tipo, id: string): number[] {
  if (a[tipo][id] == null) return []
  return camposMedida(tipo).flatMap((c) => (a[c]?.[id] != null ? [a[c]![id]!] : []))
}

export type Ponto = {
  n: number // medidas feitas
  pct: number // diferença % do par mais próximo (a de qualquer par, com 2 medidas)
  dentro: boolean // o par mais próximo está dentro da tolerância: ponto resolvido
  pede: boolean // fora da tolerância e ainda cabe outra medida: pedir a (n + 1)ª
  valor: number // média das 2 mais próximas (1 casa)
  usadas: [number, number] // posições (0 = 1ª medida) das 2 medidas que valem
}

// Situação de um ponto: nada a avaliar com menos de 2 medidas. Empate entre pares: vale o mais cedo.
export function avaliarPonto(valores: number[], tipo: 'dobra' | 'perimetro'): Ponto | null {
  if (valores.length < 2) return null
  let melhor = { i: 0, j: 1, dif: Infinity }
  for (let i = 0; i < valores.length; i++)
    for (let j = i + 1; j < valores.length; j++) {
      const m = (valores[i]! + valores[j]!) / 2
      const dif = m > 0 ? (Math.abs(valores[i]! - valores[j]!) / m) * 100 : 0
      if (dif < melhor.dif) melhor = { i, j, dif }
    }
  const dentro = melhor.dif <= TOLERANCIA[tipo]
  return {
    n: valores.length,
    pct: Math.round(melhor.dif * 10) / 10,
    dentro,
    pede: !dentro && valores.length < MAX_MEDIDAS,
    valor: Math.round(((valores[melhor.i]! + valores[melhor.j]!) / 2) * 10) / 10,
    usadas: [melhor.i, melhor.j],
  }
}

// Todos os pontos de um tipo com 2 ou mais medidas, já avaliados (alerta de ETM e pedido da próxima medida).
export function pontosDoTipo(a: MedidasDuplas, tipo: Tipo) {
  const un = tipo === 'dobras' ? 'dobra' : 'perimetro'
  return Object.keys(a[tipo]).flatMap((id) => {
    const p = avaliarPonto(valoresDoPonto(a, tipo, id), un)
    return p ? [{ id, valores: valoresDoPonto(a, tipo, id), ...p }] : []
  })
}

// Valor que vale em cada ponto do tipo: média das 2 mais próximas; com 1 só medida, ela mesma.
export function valoresEfetivos(a: MedidasDuplas, tipo: Tipo): Mapa {
  const un = tipo === 'dobras' ? 'dobra' : 'perimetro'
  return Object.fromEntries(
    Object.entries(a[tipo]).map(([id, v]) => [id, avaliarPonto(valoresDoPonto(a, tipo, id), un)?.valor ?? v]),
  )
}
