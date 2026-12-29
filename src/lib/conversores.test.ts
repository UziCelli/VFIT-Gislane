import { describe, expect, it } from 'vitest'
import type { Meso, Slot } from '../engine'
import {
  caminhoCarga,
  caminhosParaCancelar,
  docParaMaquinas,
  docParaOk,
  docParaCargas,
  docParaMeso,
  docParaMesoSeguro,
  mesoDocValido,
  mesoDocUsavel,
  docParaReps,
  docParaRir,
  docsParaLados,
  docsParaRegistros,
  docsParaRegistrosReps,
  lerPc,
  mesoParaDoc,
  normalizarCargas,
  registroId,
} from './conversores'

const slot = (slotId: string): Slot => ({ slotId, nome: `Ex ${slotId}` })
const linha = (n: number) => Array.from({ length: n }, (_, i) => (i === 1 ? null : 8 + i))

const meso: Meso = {
  frequencia: 3,
  semanas: 11, // > 9 para pegar ordenação w10/w11 vs w2
  inicio: '2026-10-05',
  pausaS: 90,
  divisao: [[slot('a'), slot('b')], [], [slot('c')]],
  trocas: { '2-1-1': slot('x') },
  progressao: {
    principais: Array.from({ length: 11 }, (_, s) => linha(3 + (s % 2))),
    auxiliares: Array.from({ length: 11 }, () => [null, 12]),
  },
  metodos: [
    { ativo: true, semana: 1, treino: 1, exercicio: 1, metodo: 'Dropset', escopo: 'Todas as séries', etapas: 2, cargaEtapa: [20, null] },
  ],
}

const temArrayDeArray = (v: unknown): boolean =>
  Array.isArray(v)
    ? v.some((x) => Array.isArray(x) || temArrayDeArray(x))
    : v !== null && typeof v === 'object' && Object.values(v).some(temArrayDeArray)

describe('meso <-> documento', () => {
  it('o documento não tem array dentro de array (Firestore proíbe)', () => {
    expect(temArrayDeArray(meso)).toBe(true)
    expect(temArrayDeArray(mesoParaDoc(meso))).toBe(false)
  })

  it('ida e volta sem perda', () => {
    expect(docParaMeso(mesoParaDoc(meso))).toEqual(meso)
  })

  it('config e progressaoExercicio: ida e volta, sem array dentro de array', () => {
    const m: Meso = {
      ...meso,
      progressaoPct: 5,
      limiteReps: 15,
      tempoLimiteMin: 75,
      progressaoExercicio: { '1-3': [[8, 8, 8, null, null, null], [9, 9, 8, null, null, null]] },
    }
    const doc = mesoParaDoc(m)
    expect(doc.progressaoExercicio).toEqual({ '1-3': { w1: [8, 8, 8, null, null, null], w2: [9, 9, 8, null, null, null] } })
    expect(temArrayDeArray(doc)).toBe(false)
    expect(docParaMeso(doc)).toEqual(m)
  })

  it('formato novo: padrao e progressaoExercicio por slotId, ida e volta, sem array dentro de array', () => {
    const l = (...r: number[]) => [...r, ...Array(6 - r.length).fill(null)]
    const m: Meso = {
      ...meso,
      progressao: { ...meso.progressao, padrao: [l(8, 8, 8), l(9, 9, 8)] },
      progressaoExercicio: { 'slot-abc': [l(5, 5), l(6, 6, 6)] },
    }
    const doc = mesoParaDoc(m)
    expect(doc.progressao.padrao).toEqual({ w1: l(8, 8, 8), w2: l(9, 9, 8) })
    expect(doc.progressaoExercicio).toEqual({ 'slot-abc': { w1: l(5, 5), w2: l(6, 6, 6) } })
    expect(temArrayDeArray(doc)).toBe(false)
    expect(docParaMeso(doc)).toEqual(m)
  })

  it('sem padrao: o documento não leva o campo (Firestore recusa undefined) e o meso volta sem ele', () => {
    const doc = mesoParaDoc(meso)
    expect('padrao' in doc.progressao).toBe(false)
    expect(docParaMeso(doc).progressao).not.toHaveProperty('padrao')
  })

  it('sem overrides: o documento leva {} (para limpar no updateDoc) e o meso volta sem o campo', () => {
    expect(mesoParaDoc(meso).progressaoExercicio).toEqual({})
    expect(docParaMeso(mesoParaDoc(meso)).progressaoExercicio).toBeUndefined()
  })

  it('dias de treino: ida e volta; sem dias o documento leva [] (limpa no updateDoc, nunca undefined) e o meso volta sem o campo', () => {
    const doc = mesoParaDoc({ ...meso, dias: [1, 3, 5] })
    expect(doc.dias).toEqual([1, 3, 5])
    expect(docParaMeso(doc)).toEqual({ ...meso, dias: [1, 3, 5] })
    expect(mesoParaDoc(meso).dias).toEqual([])
    expect(mesoParaDoc({ ...meso, dias: undefined }).dias).toEqual([])
    expect(docParaMeso(mesoParaDoc(meso))).not.toHaveProperty('dias')
    const antigo = mesoParaDoc(meso)
    delete antigo.dias // documento gravado antes de existir o campo
    expect(docParaMeso(antigo)).not.toHaveProperty('dias')
  })

  it('adições: ida e volta; sem adições o documento leva {} (limpa no updateDoc) e o meso volta sem o campo', () => {
    const adicoes = { '2-1': [{ slotId: 'n', nome: 'Panturrilha' }] }
    const doc = mesoParaDoc({ ...meso, adicoes })
    expect(doc.adicoes).toEqual(adicoes)
    expect(temArrayDeArray(doc)).toBe(false)
    expect(docParaMeso(doc)).toEqual({ ...meso, adicoes })
    expect(mesoParaDoc(meso).adicoes).toEqual({})
    expect(docParaMeso(mesoParaDoc(meso))).not.toHaveProperty('adicoes')
  })

  it('sessões editadas no presencial: lidas do documento, nunca gravadas pelo editor', () => {
    const sessoes = { '1-1': { semana: 1, treino: 1, exercicios: [{ slotId: 'x', nome: 'X' }], metodos: [] } }
    expect(mesoParaDoc({ ...meso, sessoes })).not.toHaveProperty('sessoes')
    expect(temArrayDeArray({ sessoes })).toBe(false)
    expect(docParaMeso({ ...mesoParaDoc(meso), sessoes })).toEqual({ ...meso, sessoes })
    expect(docParaMeso({ ...mesoParaDoc(meso), sessoes: {} })).not.toHaveProperty('sessoes')
  })

  it('dicas de carga do coach (#425): fora do Meso; o editor e o próximo ciclo nunca as gravam nem copiam', () => {
    const dicasCarga = { '2-1': { x: { kg: [102.5, 102.5], aceitou: true } } }
    expect(temArrayDeArray({ dicasCarga })).toBe(false)
    expect(docParaMeso({ ...mesoParaDoc(meso), focosCarga: {} })).not.toHaveProperty('focosCarga')
    expect(mesoParaDoc({ ...meso, focosCarga: {} })).not.toHaveProperty('focosCarga')
    expect(docParaMeso({ ...mesoParaDoc(meso), dicasCarga })).not.toHaveProperty('dicasCarga')
    expect(mesoParaDoc({ ...meso, dicasCarga } as Meso)).not.toHaveProperty('dicasCarga')
    expect(docParaMesoSeguro({ ...mesoParaDoc(meso), dicasCarga: 'torto' })).toEqual(meso)
  })

  it('ignora campos do documento que não são do motor', () => {
    const doc = { ...mesoParaDoc(meso), alunoId: 'ana', nome: 'Meso 1', criadoEm: 1, atualizadoEm: 2 }
    expect(docParaMeso(doc)).toEqual(meso)
  })
})

describe('registros', () => {
  it('id igual ao da regra: {mesoId}_s{WW}_t{T}', () => {
    expect(registroId('abc', 1, 1)).toBe('abc_s01_t1')
    expect(registroId('abc', 12, 3)).toBe('abc_s12_t3')
  })

  it('caminho da carga: coluna 0 é s1', () => {
    expect(caminhoCarga('t1p2', 0)).toBe('cargas.t1p2.s1')
    expect(caminhoCarga('t1p2', 4)).toBe('cargas.t1p2.s5')
  })

  it('mapa de cargas vira array do motor, buracos = null', () => {
    expect(docParaCargas({ a: { s1: 40, s3: 50 }, b: { s2: null } })).toEqual({ a: [40, null, 50], b: [null, null] })
    expect(docParaCargas(undefined)).toEqual({})
  })

  it('documentos viram Registros do motor por `${semana}-${treino}`', () => {
    expect(
      docsParaRegistros([
        { semana: 1, treino: 2, cargas: { a: { s2: 30 } } },
        { semana: 10, treino: 1 },
      ]),
    ).toEqual({ '1-2': { a: [null, 30] }, '10-1': {} })
  })
})

describe('reps feitas', () => {
  it('mesmo formato das cargas', () => {
    expect(docParaReps({ a: { s1: 12, s3: 8 } })).toEqual({ a: [12, null, 8] })
    expect(docParaReps(undefined)).toEqual({})
  })

  it('documentos viram Registros de reps por `${semana}-${treino}`', () => {
    expect(
      docsParaRegistrosReps([
        { semana: 1, treino: 2, cargas: { a: { s1: 30 } }, reps: { a: { s2: 9 } } },
        { semana: 3, treino: 1 },
      ]),
    ).toEqual({ '1-2': { a: [null, 9] }, '3-1': {} })
  })
})

// Peso do corpo: a célula guarda o TOTAL (extra + pc). Dados de versões antigas são lidos de forma robusta.
describe('carga por lado (docsParaLados)', () => {
  it('lê o esquerdo por série; total continua em cargas; célula sem lados fica sem esquerdo', () => {
    const d = { semana: 1, treino: 1, cargas: { r: { s1: 12, s2: 10 } }, lados: { r: { s1: 6 } } }
    expect(docsParaLados([d])).toEqual({ '1-1': { r: [6] } })
    expect(docsParaRegistros([d])['1-1'].r).toEqual([12, 10]) // volume e recordes seguem o total
  })
  it('com peso do corpo, o total fica como gravado (esq + dir + corpo >= corpo)', () => {
    const d = { semana: 1, treino: 1, cargas: { r: { s1: 92 } }, lados: { r: { s1: 6 } }, pc: { r: 80 } }
    expect(docsParaRegistros([d])['1-1'].r).toEqual([92])
    expect(docsParaLados([d])['1-1'].r).toEqual([6])
  })
  it('sem lados no documento: vazio', () => {
    expect(docsParaLados([{ semana: 2, treino: 1, cargas: { r: { s1: 12 } } }])).toEqual({ '2-1': {} })
  })
})

describe('normalizarCargas (peso do corpo)', () => {
  const pc = { a: 80 }

  it('(i) célula só com o extra (c < pc) conta c + pc; (iii) c >= pc fica como está', () => {
    expect(normalizarCargas({ cargas: { a: { s1: 2, s2: 82, s3: 80 } }, pc })).toEqual({ a: [82, 82, 80] })
    expect(normalizarCargas({ cargas: { a: { s1: 0 } }, pc })).toEqual({ a: [80] }) // extra 0 = só o corpo
    expect(normalizarCargas({ cargas: { a: { s1: 2.5 } }, pc: { a: 76.4 } })).toEqual({ a: [78.9] })
  })

  it('(ii) célula vazia conta o corpo se o treino foi concluído (só as séries prescritas)', () => {
    expect(normalizarCargas({ cargas: { a: { s1: 2 } }, pc, realizado: true }, { a: 3 })).toEqual({ a: [82, 80, 80] })
    expect(normalizarCargas({ cargas: { a: { s1: null } }, pc, realizado: true }, { a: 2 })).toEqual({ a: [80, 80] })
  })

  it('(ii) célula vazia conta o corpo se a série tem reps feitas, mesmo sem concluir', () => {
    expect(normalizarCargas({ cargas: { a: { s1: 90 } }, reps: { a: { s2: 8 } }, pc }, { a: 3 })).toEqual({ a: [90, 80, null] })
    expect(normalizarCargas({ reps: { a: { s1: 0 } }, pc }, { a: 2 })).toEqual({ a: [null, null] }) // 0 reps não é série feita
  })

  it('não concluído e sem reps: célula vazia continua vazia', () => {
    expect(normalizarCargas({ cargas: { a: { s1: 2 } }, pc }, { a: 3 })).toEqual({ a: [82, null, null] })
    expect(normalizarCargas({ pc }, { a: 3 })).toEqual({ a: [null, null, null] })
  })

  it('drop (coluna >= n): vazia não é preenchida; com extra antigo ganha o corpo', () => {
    expect(normalizarCargas({ cargas: { a: { s4: 10 } }, pc, realizado: true }, { a: 3 })).toEqual({ a: [80, 80, 80, 90] })
    expect(normalizarCargas({ cargas: { a: { s1: 5 } }, reps: { a: { s5: 6 } }, pc, realizado: true }, { a: 3 })).toEqual({ a: [85, 80, 80, null, null] })
  })

  it('sem n: usa o maior índice entre cargas e reps do slot (séries sem nenhum dado não são conhecidas)', () => {
    expect(normalizarCargas({ cargas: { a: { s1: 2 } }, reps: { a: { s3: 8 } }, pc, realizado: true })).toEqual({ a: [82, 80, 80] })
    expect(normalizarCargas({ cargas: { a: { s1: 2 } }, pc, realizado: true })).toEqual({ a: [82] })
  })

  it('slot sem pc (ou pc = 0): nada muda', () => {
    const cargas = { a: { s1: 2, s3: 40 }, b: { s1: 5 } }
    expect(normalizarCargas({ cargas, realizado: true }, { a: 3 })).toEqual(docParaCargas(cargas))
    expect(normalizarCargas({ cargas, pc: { a: 0 }, realizado: true }, { a: 3 })).toEqual(docParaCargas(cargas))
    expect(normalizarCargas({ cargas, pc: { c: 80 } })).toEqual({ ...docParaCargas(cargas), c: [] }) // pc de outro slot não afeta a e b
  })

  it('só os slots com pc mudam', () => {
    expect(normalizarCargas({ cargas: { a: { s1: 2 }, b: { s1: 2 } }, pc: { a: 80 }, realizado: true }, { a: 2, b: 2 })).toEqual({ a: [82, 80], b: [2] })
  })

  it('docsParaRegistros normaliza com o meso (séries prescritas) e com o pc/realizado do documento', () => {
    const w = { principais: [[8, 8, 8, null, null, null]], auxiliares: [[8, 8, 8, null, null, null]] }
    const m: Meso = { ...meso, frequencia: 1, semanas: 1, divisao: [[slot('a')]], progressao: w, metodos: [], trocas: {} }
    const docs = [{ semana: 1, treino: 1, cargas: { a: { s1: 2 } }, pc: { a: 80 }, realizado: true }]
    expect(docsParaRegistros(docs, m)).toEqual({ '1-1': { a: [82, 80, 80] } })
    expect(docsParaRegistros(docs)).toEqual({ '1-1': { a: [82] } }) // sem meso: maior índice
    expect(docsParaRegistrosReps(docs)).toEqual({ '1-1': {} }) // reps nunca mudam
  })
})

// Dado gravado fora do app (as regras não conseguem conferir os valores dentro de `cargas`).
describe('leitura blindada contra dado inválido', () => {
  it('coluna absurda é ignorada sem montar lista gigante', () => {
    const t = Date.now()
    expect(docParaCargas({ a: { s1: 40, s999999999: 1, s41: 5, s0: 3, x: 2 } as never })).toEqual({ a: [40] })
    expect(Date.now() - t).toBeLessThan(100)
  })

  it('valor que não é número finito vira vazio; negativo e decimal ficam', () => {
    const cargas = { a: { s1: 'abc', s2: NaN, s3: Infinity, s4: -10, s5: 250.5, s6: 2001, s7: true } } as never
    expect(docParaCargas(cargas)).toEqual({ a: [null, null, null, -10, 250.5, null, null] })
    expect(docParaReps({ a: { s1: '8', s2: 8 } } as never)).toEqual({ a: [null, 8] })
  })

  it('peso do corpo inválido conta como desligado', () => {
    expect(lerPc({ a: '5', b: 1e9, c: NaN, d: -3, e: 80, f: 0 } as never)).toEqual({ a: 0, b: 0, c: 0, d: 0, e: 80, f: 0 })
    expect(lerPc(undefined)).toEqual({})
    const cargas = { a: { s1: 2 } }
    expect(normalizarCargas({ cargas, pc: { a: '5' } as never, realizado: true }, { a: 2 })).toEqual({ a: [2] })
    expect(normalizarCargas({ cargas, pc: { a: 1e9 } as never, realizado: true }, { a: 2 })).toEqual({ a: [2] })
  })
})

describe('docParaRir (repetições que sobraram)', () => {
  it('só 0, 1, 2 e 3 valem; o resto vira vazio', () => {
    const r = docParaRir({ a: { s1: 0, s2: 2, s3: 3, s4: 4, s5: -1, s6: 1.5, s7: 'x' as unknown as number, s9: 1 } })
    expect(r.a).toEqual([0, 2, 3, null, null, null, null, null, 1])
  })
  it('coluna fora de s1..s40 é ignorada e vazio dá mapa vazio', () => {
    expect(docParaRir({ a: { s99: 1 } }).a).toEqual([])
    expect(docParaRir(undefined)).toEqual({})
  })
})

describe('docParaOk (séries confirmadas, #370)', () => {
  it('só true em s1..s40 conta; buraco, null e lixo viram não confirmada', () => {
    const r = docParaOk({ a: { s1: true, s3: true, s2: null, s4: 1 as unknown as boolean, s99: true } })
    expect(r.a).toEqual([true, false, true])
    expect(docParaOk(undefined)).toEqual({})
  })
})

describe('caminhosParaCancelar', () => {
  it('apaga cargas, reps, lados, rir, ok e pc, campo a campo', () => {
    const c = caminhosParaCancelar({
      cargas: { a: { s1: 60, s2: 60 } },
      reps: { a: { s1: 10 } },
      lados: { b: { s1: 6 } },
      rir: { a: { s3: 2 } },
      ok: { a: { s1: true } },
      pc: { c: 70 },
    })
    expect(c.sort()).toEqual(['cargas.a.s1', 'cargas.a.s2', 'lados.b.s1', 'ok.a.s1', 'pc.c', 'reps.a.s1', 'rir.a.s3'])
  })
  it('inclui as colunas das minis do Rest-pause', () => {
    expect(caminhosParaCancelar({ cargas: { a: { s2: 40, s3: 35 } }, reps: { a: { s3: 4 } } }).sort()).toEqual(['cargas.a.s2', 'cargas.a.s3', 'reps.a.s3'])
  })
  it('doc com s2/s3 volta como colunas 2 e 3', () => {
    expect(docParaCargas({ a: { s1: 40, s2: 35, s3: 30 } })).toEqual({ a: [40, 35, 30] })
    expect(docParaReps({ a: { s1: 10, s2: 4, s3: 3 } })).toEqual({ a: [10, 4, 3] })
  })
  it('registro vazio: nada a apagar', () => {
    expect(caminhosParaCancelar({})).toEqual([])
  })
})

describe('docParaMesoSeguro (doc de terceiros malformado)', () => {
  const bom = () => mesoParaDoc(meso)
  const ruim = (extra: object) => ({ ...bom(), origem: 'demo', ...extra }) as never

  it('meso válido converte igual ao docParaMeso', () => {
    expect(mesoDocValido(bom())).toBe(true)
    expect(docParaMesoSeguro(bom())).toEqual(docParaMeso(bom()))
    const comEx = mesoParaDoc({ ...meso, progressaoExercicio: { a: [[10, null]] }, progressao: { ...meso.progressao, padrao: [[12]] } })
    expect(docParaMesoSeguro(comEx)).toEqual(docParaMeso(comEx))
  })

  it('progressaoExercicio { x: null } devolve null em vez de lançar', () => {
    const d = ruim({ progressaoExercicio: { x: null } })
    expect(() => docParaMeso(d)).toThrow()
    expect(docParaMesoSeguro(d)).toBeNull()
  })

  it.each([
    ['divisao com item nulo', { divisao: { t1: [null] } }],
    ['divisao com slot sem nome', { divisao: { t1: [{ slotId: 'a' }] } }],
    ['slot demo com maquina inválida', { divisao: { t1: [{ slotId: 'a', nome: 'x', maquina: { tipo: 'invalido', nome: 'x' } }] } }],
    ['slot demo com chave extra', { divisao: { t1: [{ slotId: 'a', nome: 'x', extra: 1 }] } }],
    ['slot demo com nome vazio', { divisao: { t1: [{ slotId: 'a', nome: '' }] } }],
    ['divisao não é mapa', { divisao: [] }],
    ['divisao com chave fora de t1..tN', { divisao: { t1: [], t3: [] } }],
    ['principais null', { progressao: { principais: null, auxiliares: {} } }],
    ['semana de progressão não é lista', { progressao: { principais: { w1: 5 }, auxiliares: { w1: [10] } } }],
    ['reps texto', { progressao: { principais: { w1: ['dez'] }, auxiliares: { w1: [10] } } }],
    ['padrao inválido', { progressao: { ...bom().progressao, padrao: { w1: null } } }],
    ['progressaoExercicio não é mapa', { progressaoExercicio: 'x' }],
    ['progressaoExercicio com chave torta', { progressaoExercicio: { a: { w2: [10] } } }],
    ['semanas 0', { semanas: 0 }],
    ['semanas texto', { semanas: '5' }],
    ['semanas fracionária', { semanas: 2.5 }],
    ['sem inicio', { inicio: undefined }],
    ['inicio mês 00', { inicio: '2026-00-01' }],
    ['inicio 30 de fevereiro', { inicio: '2026-02-30' }],
    ['metodos ausente', { metodos: undefined }],
  ])('%s: null', (_n, extra) => {
    expect(docParaMesoSeguro(ruim(extra))).toBeNull()
  })

  it('meso do coach mantém o comportamento de sempre: campo legado ausente não some', () => {
    const legado = { ...bom(), metodos: undefined } as never
    expect(docParaMesoSeguro(legado)).toEqual(docParaMeso(legado))
    expect(mesoDocUsavel(legado)).toBe(true)
    expect(mesoDocUsavel({ ...bom(), progressaoExercicio: { x: null } })).toBe(false) // o que lançaria continua fora
  })

  it('meso demo editado pelo coach (pausa, dois lados, máquina válida) continua válido', () => {
    const maquina = { ref: 'mq-aaaaaaaaaaaaaaaaaaa1', nome: 'Extensora', tipo: 'maquina', unidade: 'kg', incremento: 5 }
    const d = { ...bom(), origem: 'demo', divisao: { t1: [{ slotId: 'a', nome: 'x', pausaS: 90, doisLados: true, maquina }] } } as never
    expect(mesoDocValido(d)).toBe(true)
    expect(docParaMesoSeguro(d)).not.toBeNull()
    expect(mesoDocValido({ ...bom(), origem: 'demo', divisao: { t1: [{ slotId: 'a', nome: 'x', doisLados: 'sim' }] } })).toBe(false)
  })

  it('meso demo com passo das setas escolhido pelo coach continua válido', () => {
    const d = { ...bom(), origem: 'demo', divisao: { t1: [{ slotId: 'a', nome: 'x', passoKg: 2.5 }] } } as never
    expect(mesoDocValido(d)).toBe(true)
    expect(mesoDocValido({ ...bom(), origem: 'demo', divisao: { t1: [{ slotId: 'a', nome: 'x', passoKg: 0 }] } })).toBe(false)
    expect(mesoDocValido({ ...bom(), origem: 'demo', divisao: { t1: [{ slotId: 'a', nome: 'x', passoKg: 'x' }] } })).toBe(false)
  })

  it('meso demo com resumo do exercício cadastrado (#257) continua válido; resumo torto invalida', () => {
    const resumo = { equipamento: 'polia', lateralidade: 'bilateral', modo: ['isometrico'], unidade: 'tempo' }
    expect(mesoDocValido({ ...bom(), origem: 'demo', divisao: { t1: [{ slotId: 'a', nome: 'x', resumo }] } } as never)).toBe(true)
    expect(mesoDocValido({ ...bom(), origem: 'demo', divisao: { t1: [{ slotId: 'a', nome: 'x', resumo: { ...resumo, unidade: 'reps' } }] } } as never)).toBe(false)
    expect(mesoDocValido({ ...bom(), origem: 'demo', divisao: { t1: [{ slotId: 'a', nome: 'x', resumo: { ...resumo, grupo: 'Dorsais' } }] } } as never)).toBe(false)
  })

  it('meso do coach com slot de chave extra (maquina) continua válido', () => {
    const d = { ...bom(), origem: 'coach', divisao: { t1: [{ slotId: 'a', nome: 'x', maquina: { tipo: 'invalido', nome: 'x' } }] } } as never
    expect(docParaMesoSeguro(d)).not.toBeNull()
  })

  it('doc nulo ou não-objeto: null', () => {
    expect(docParaMesoSeguro(null as never)).toBeNull()
    expect(docParaMesoSeguro('x' as never)).toBeNull()
  })
})

describe('máquina por série (#533)', () => {
  it('só s1..s40; {carga, maquina} é válido, ausente fica vazio e o resto é inválido', () => {
    const r = docParaMaquinas({ a: { s1: '{"carga":20,"maquina":null}', s3: 'lixo', s4: '', s41: '', x: '' }, b: 7 as never })
    expect(r.a).toEqual([{ carga: 20, maquina: null }, undefined, 'invalida', 'invalida'])
    expect(r.a[1]).toBeUndefined()
    expect(r.b).toEqual([])
    expect(docParaMaquinas(undefined)).toEqual({})
  })

  it('cancelar o treino apaga a máquina junto', () => {
    expect(caminhosParaCancelar({ cargas: { a: { s1: 40 } }, maquinas: { a: { s1: '' } } }).sort()).toEqual(['cargas.a.s1', 'maquinas.a.s1'])
  })
})
