// Dados sintéticos. O "banco" abaixo imita o `setDoc merge` do aluno; nada é gravado de verdade.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { MaquinaTreino } from '../engine/aparelho'
import { docParaCargas } from './conversores'
import { escritaDaMaquina, VALOR_ILEGIVEL } from './escritaMaquina'
import { maquinaDaSerie } from './maquinas'

const maq = (letra: string) => ({ ref: `mq-${letra.repeat(20)}`, nome: letra, tipo: 'maquina', unidade: 'kg', incremento: 2.5, maximo: 100 }) as MaquinaTreino
const A = { maquina: maq('a') }
const B = { maquina: maq('b') }
type Doc = { cargas: Record<string, Record<string, number | null>>; maquinas?: Record<string, Record<string, string>> }
type Aparelho = Parameters<typeof escritaDaMaquina>[4]

// App novo: decide sobre o que vê (`visto`) e grava carga + pedaço juntos em `doc`.
function gravar(doc: Doc, coluna: number, carga: number | null, ap: Aparelho = A, visto: Doc = doc): Doc {
  const r = escritaDaMaquina(visto, 'ex', coluna, carga, ap)
  const s = `s${coluna + 1}`
  const cargas = { ex: { ...doc.cargas.ex, [s]: carga } }
  if ('naoGravar' in r) return { ...doc, cargas }
  const valores = { ...doc.maquinas?.ex }
  for (const [k, v] of Object.entries(r.maquinas.ex)) {
    if (v === null) delete valores[k]
    else valores[k] = v
  }
  return { cargas, maquinas: { ex: valores } }
}
// App antigo: só conhece a carga; o merge não apaga o resto.
const antigo = (doc: Doc, coluna: number, carga: number | null): Doc => ({ ...doc, cargas: { ex: { ...doc.cargas.ex, [`s${coluna + 1}`]: carga } } })
const lido = (doc: Doc, coluna: number) => maquinaDaSerie({}, 1, 1, 'ex', coluna, doc)
const vazio: Doc = { cargas: {} }
const nao = (doc: Doc, coluna: number, carga: number | null, ap: Aparelho = A) => escritaDaMaquina(doc, 'ex', coluna, carga, ap)

describe('escritaDaMaquina', () => {
  it('ida e volta: o leitor lê o aparelho gravado, série a série, e "sem máquina"', () => {
    const d = gravar(gravar(gravar(vazio, 0, 50), 1, 30, B), 2, 20, { maquina: null })
    expect([0, 1, 2].map((i) => lido(d, i))).toEqual([A, B, { maquina: null }])
  })
  it('série feita: corrigir a carga muda só a carga, mesmo com outro aparelho (ou nenhum) agora', () => {
    for (const agora of [B, 'legado', { maquina: null }] as const) {
      const d = gravar(gravar(vazio, 0, 50), 0, 55, agora)
      expect(lido(d, 0)).toEqual(A)
      expect(JSON.parse(d.maquinas!.ex.s1).carga).toBe(55)
    }
  })
  it('peso do corpo: regravar todas as séries mantém cada aparelho', () => {
    const d = gravar(gravar(vazio, 0, 80), 1, 90, B)
    const novo = [0, 1].reduce((x, i) => gravar(x, i, docParaCargas(d.cargas).ex[i]! + 5, B, d), d)
    expect([lido(novo, 0), lido(novo, 1)]).toEqual([A, B])
    expect(novo.cargas.ex).toEqual({ s1: 85, s2: 95 })
  })
  it('apagar a carga apaga o valor; o mesmo kg digitado depois pelo app antigo não reaproveita o contexto', () => {
    const d = gravar(gravar(gravar(vazio, 0, 50), 1, 40), 0, null)
    expect(d.maquinas!.ex).not.toHaveProperty('s1')
    expect(lido(antigo(d, 0, 50), 0)).toBe('desconhecida')
    expect(nao(vazio, 0, null)).toEqual({ naoGravar: 'NADA_A_APAGAR' })
  })
  it('não começa no meio de um exercício que já tem carga sem valor', () => {
    const d = antigo(vazio, 0, 50)
    expect(nao(d, 1, 40)).toEqual({ naoGravar: 'EXERCICIO_JA_COMECADO' })
    expect(nao(d, 0, 55)).toEqual({ naoGravar: 'EXERCICIO_JA_COMECADO' })
    expect(lido(gravar(d, 1, 40), 0)).toBe('legado')
  })
  it('sem cópia do treino não grava: o leitor segue como hoje', () => {
    expect(nao(vazio, 0, 50, 'legado')).toEqual({ naoGravar: 'APARELHO_DESCONHECIDO' })
  })
  it('app antigo por cima: carga diferente = desconhecida, e corrigir depois não ressuscita com outro número', () => {
    const d = antigo(gravar(vazio, 0, 50), 0, 60)
    expect(lido(d, 0)).toBe('desconhecida')
    expect(lido(gravar(d, 0, 65), 0)).toBe('desconhecida')
    // Série nova do app antigo em exercício com valores: desconhecida, e não ganha o aparelho de agora.
    const e = antigo(gravar(vazio, 0, 50), 1, 50)
    expect(nao(e, 1, 52.5)).toEqual({ naoGravar: 'SERIE_SEM_VALOR' })
  })
  const v = (carga: number) => JSON.stringify({ carga, maquina: A.maquina })
  it('divergente: voltar ao kg do valor velho não ressuscita o aparelho, nem depois', () => {
    let d = gravar({ cargas: { ex: { s1: 45 } }, maquinas: { ex: { s1: v(40) } } }, 0, 40)
    expect(lido(d, 0)).toBe('desconhecida')
    for (const kg of [45, 40]) expect(lido((d = gravar(d, 0, kg)), 0)).toBe('desconhecida')
  })
  it('sobra + sem cópia do treino + mesmo kg: a sobra sai', () => {
    const d = gravar({ cargas: {}, maquinas: { ex: { s1: v(40) } } }, 0, 40, 'legado')
    expect(d.maquinas!.ex).toEqual({})
    expect(lido(d, 0)).toBe('legado')
    const e = gravar(gravar({ cargas: {}, maquinas: { ex: { s2: v(40) } } }, 0, 50), 1, 40, 'legado')
    expect([lido(e, 0), lido(e, 1)]).toEqual([A, 'desconhecida'])
  })
  it('sobra + exercício já começado sem valores + mesmo kg: tudo lê como hoje', () => {
    const d = gravar({ cargas: { ex: { s1: 50 } }, maquinas: { ex: { s2: v(40) } } }, 1, 40, B)
    expect([lido(d, 0), lido(d, 1)]).toEqual(['legado', 'legado'])
  })
  it('apagar a única série com valor não devolve as outras à leitura de hoje', () => {
    const d = gravar(antigo(gravar(vazio, 0, 50), 1, 60), 0, null)
    expect(lido(d, 1)).toBe('desconhecida')
  })
  it('matriz: depois de qualquer escrita, o leitor nunca afirma um aparelho diferente do usado', () => {
    // Antes: valor que confere com a carga é verdadeiro (A); sem valor, divergente ou sobra = usado B.
    const celulas = [null, 40, 45].flatMap((kg) => [undefined, v(40), v(45), VALOR_ILEGIVEL].map((valor) => ({ kg, valor })))
    const erros: string[] = []
    for (const um of celulas) for (const dois of celulas) for (const col of [0, 1]) for (const kg of [null, 40, 45]) for (const ap of [B, 'legado'] as const) {
      const antes: Doc = { cargas: { ex: { s1: um.kg, s2: dois.kg } }, maquinas: { ex: Object.fromEntries([um, dois].flatMap((c, i) => (c.valor === undefined ? [] : [[`s${i + 1}`, c.valor]]))) } }
      const usado = [um, dois].map((c) => (c.kg != null && c.valor === v(c.kg) ? 'a' : 'b'))
      if ([um, dois][col].kg == null) usado[col] = 'b' // série nova, feita agora (B, ou sem cópia)
      const depois = gravar(antes, col, kg, ap)
      for (const i of [0, 1]) {
        if (depois.cargas.ex[`s${i + 1}`] == null) continue
        const r = lido(depois, i)
        const errado = typeof r === 'object' && r.maquina?.nome !== usado[i]
        const reviveu = i !== col && lido(antes, i) === 'desconhecida' && r !== 'desconhecida'
        if (errado || reviveu) erros.push(JSON.stringify({ um, dois, col, kg, ap: ap === B ? 'B' : ap, serie: i + 1 }))
      }
    }
    expect([erros.length, erros.slice(0, 3)]).toEqual([0, []])
  })
  it('sobra de cancelamento antigo (valor sem carga) não vale: a série nova leva o aparelho de agora', () => {
    const d = antigo(gravar(vazio, 0, 50), 0, null)
    expect(lido(gravar(d, 0, 50, B), 0)).toEqual(B)
  })
  it('offline: ordem trocada entre séries dá o mesmo; na mesma série, vale a última gravação inteira', () => {
    const base = gravar(vazio, 0, 50)
    const um = (d: Doc) => gravar(d, 1, 40, A, base)
    const dois = (d: Doc) => gravar(d, 2, 30, B, base)
    expect(dois(um(base))).toEqual(um(dois(base)))
    const fim = gravar(gravar(base, 1, 40, A, base), 1, 45, B, base)
    expect([lido(fim, 1), fim.cargas.ex.s2]).toEqual([B, 45])
  })
  it('entrada inválida não grava', () => {
    for (const c of [-1, 40, 1.5]) expect(nao(vazio, c, 50)).toEqual({ naoGravar: 'SERIE_INVALIDA' })
    for (const kg of [NaN, Infinity, 2001]) expect(nao(vazio, 0, kg)).toEqual({ naoGravar: 'CARGA_INVALIDA' })
    expect(nao(vazio, 0, 50, { maquina: { ...maq('a'), unidade: 'lb' as never } })).toEqual({ naoGravar: 'APARELHO_INVALIDO' })
  })
})

describe('guarda: a escrita está desligada', () => {
  it('em src/ (fora de testes), conector/ e push/, só o ajudante com a chave importa', () => {
    const arquivos = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? (d.name === 'node_modules' ? [] : arquivos(join(dir, d.name))) : /\.[cm]?[jt]sx?$/.test(d.name) && !/\.test\./.test(d.name) ? [join(dir, d.name)] : [])
    const todos = ['src', 'conector', 'push'].flatMap(arquivos)
    expect(todos.length).toBeGreaterThan(100)
    expect(todos.filter((a) => /['"/]escritaMaquina(\.[jt]s)?['"]/.test(readFileSync(a, 'utf8')))).toEqual([join('src', 'lib', 'gravacaoMaquina.ts')])
  })
})
