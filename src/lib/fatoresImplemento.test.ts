import { describe, expect, it } from 'vitest'
import { fracaoDoRM, type Meso, type Slot } from '../engine'
import { mesoParaDoc } from './conversores'
import { arredondarFator, dispersao, fatoresImplemento, pessoasDosDocs, razoesDaPessoa, sessoesDoMeso, tabelaMarkdown, type MesoDaPessoa, type SessaoVariacao } from './fatoresImplemento'

const RETA = 'Tríceps Pulley Barra Reta'
const CORDA = 'Tríceps Pulley Corda'
const V = 'Tríceps Pulley Barra V'
const DIA = 86_400_000
const F10 = fracaoDoRM(10)!

const slot = (slotId: string, nome: string, extra: Partial<Slot> = {}): Slot => ({ slotId, nome, ...extra })
// Um exercício por treino; 3 séries de 10 reps em todas as semanas.
const meso = (treinos: Slot[], semanas = 3, inicio = '2026-01-05'): Meso => ({
  frequencia: treinos.length, semanas, inicio, pausaS: 60,
  divisao: treinos.map((s) => [s]),
  progressao: { principais: Array.from({ length: semanas }, () => [10, 10, 10]), auxiliares: Array.from({ length: semanas }, () => [10, 10, 10]) },
  metodos: [],
})
type Regs = Record<string, Record<string, (number | null)[]>>
const pessoa = (m: Meso, registros: Regs, extra: Partial<MesoDaPessoa['fonte']> = {}, quando?: Record<string, number>): MesoDaPessoa => ({ fonte: { meso: m, registros, ...extra }, ...(quando && { quando }) })

// Pessoa que faz `kgA` na Barra Reta (treino 1) e `kgA * razao` na Corda (treino 2), 3 semanas.
const tricepsPessoa = (kgA: number, razao: number) =>
  [pessoa(meso([slot('a', RETA), slot('b', CORDA)]), Object.fromEntries([1, 2, 3].flatMap((w) => [
    [`${w}-1`, { a: [kgA, kgA, kgA] }],
    [`${w}-2`, { b: Array(3).fill(Math.round(kgA * razao * 10) / 10) }],
  ])))]

describe('sessoesDoMeso', () => {
  it('RM pela mediana das séries válidas; 2 lados pela média por lado (só célula nova)', () => {
    const m = meso([slot('a', RETA), slot('b', 'Rosca Direta Halteres')], 1)
    const s = sessoesDoMeso(pessoa(m, { '1-1': { a: [40, 0, null] }, '1-2': { b: [20, 20, 40] } }, { lados: { '1-2': { b: [10, 12, null] } } }))
    const reta = s.find((x) => x.movimento === 'triceps')!
    expect(reta.rm).toBeCloseTo(40 / F10, 6) // 0 e vazio ficam de fora
    const rosca = s.find((x) => x.movimento === 'rosca')!
    expect(rosca.variacao.endsWith('|2')).toBe(true)
    expect(rosca.rm).toBeCloseTo(10 / F10, 6) // 3ª série é célula antiga: fora
  })

  it('fora: isometria, peso do corpo, pc, texto livre, máquina em níveis e reps acima de 15', () => {
    const nivel = { ref: 'r', nome: 'Polia', tipo: 'polia' as const, unidade: 'nivel' as const, niveis: 10 }
    const m = meso([slot('a', 'Elevação Lateral Isométrica Halteres'), slot('b', 'Tríceps Banco'), slot('c', RETA), slot('d', 'Meu Exercício'), slot('e', CORDA, { maquina: nivel }), slot('f', V)], 1)
    const regs: Regs = { '1-1': { a: [10, 10, 10] }, '1-2': { b: [20, 20, 20] }, '1-3': { c: [40, 40, 40] }, '1-4': { d: [40, 40, 40] }, '1-5': { e: [5, 5, 5] }, '1-6': { f: [30, 30, 30] } }
    const s = sessoesDoMeso(pessoa(m, regs, { pcs: { '1-3': { c: 70 } }, reps: { '1-6': { f: [16, 20, 30] } } }))
    expect(s).toEqual([])
  })

  it('hora do treino quando informada; senão, o início da semana', () => {
    const m = meso([slot('a', RETA)], 2)
    const s = sessoesDoMeso(pessoa(m, { '1-1': { a: [40] }, '2-1': { a: [40] } }, {}, { '2-1': Date.parse('2026-01-14T10:00:00Z') }))
    expect(s.map((x) => new Date(x.quando).toISOString().slice(0, 10))).toEqual(['2026-01-05', '2026-01-14'])
  })
})

describe('razoesDaPessoa', () => {
  const ses = (dia: number, rm: number): SessaoVariacao => ({ variacao: 'x', movimento: 'm', quando: dia * DIA, rm })
  it('cada treino com o mais próximo da outra variação, até 28 dias, sem repetir par', () => {
    const a = [ses(0, 100), ses(7, 100), ses(100, 100)]
    const b = [ses(1, 80), ses(30, 90)]
    // a0–b0, a1–b0, b1–a1 (23 dias); a2 fica sem par (30 está a 70 dias)
    expect(razoesDaPessoa(a, b).sort()).toEqual([0.8, 0.8, 0.9])
  })
  it('mais de 28 dias: nenhum par', () => {
    expect(razoesDaPessoa([ses(0, 100)], [ses(29, 80)])).toEqual([])
  })
})

describe('fatoresImplemento', () => {
  it('3 pessoas coerentes: fator confiável, arredondado a 0,05, de/para em ordem alfabética', () => {
    const [l, ...resto] = fatoresImplemento([tricepsPessoa(40, 0.81), tricepsPessoa(50, 0.8), tricepsPessoa(30, 0.79)])
    expect(resto).toEqual([])
    expect(l).toMatchObject({ movimento: 'triceps', de: RETA, para: CORDA, fator: 0.8, pessoas: 3, pares: 9, confiavel: true })
    expect(l.bruto).toBeCloseTo(0.8, 2)
  })

  it('menos de 3 pessoas ou dispersão alta: fator 1, com o bruto para conferência', () => {
    const [duas] = fatoresImplemento([tricepsPessoa(40, 0.8), tricepsPessoa(50, 0.8)])
    expect(duas).toMatchObject({ fator: 1, bruto: 0.8, pessoas: 2, confiavel: false })
    const [espalhado] = fatoresImplemento([tricepsPessoa(40, 0.6), tricepsPessoa(40, 0.8), tricepsPessoa(40, 1.1)])
    expect(espalhado).toMatchObject({ fator: 1, pessoas: 3, confiavel: false })
    expect(espalhado.dispersao!).toBeGreaterThan(0.15)
  })

  it('pessoa com só 1 par não entra; movimentos diferentes não se comparam', () => {
    const umPar = [pessoa(meso([slot('a', RETA), slot('b', CORDA)], 1), { '1-1': { a: [40, 40, 40] }, '1-2': { b: [32, 32, 32] } })]
    expect(fatoresImplemento([umPar])).toEqual([])
    const outros = [pessoa(meso([slot('a', RETA), slot('b', 'Supino Reto Barra')]), { '1-1': { a: [40] }, '1-2': { b: [60] }, '2-1': { a: [40] }, '2-2': { b: [60] } })]
    expect(fatoresImplemento([outros])).toEqual([])
  })

  it('nomes antigos do catálogo contam como a mesma variação', () => {
    const p = tricepsPessoa(40, 0.8)
    p[0].fonte.meso.divisao[1][0].nome = 'tríceps pulley corda'
    expect(fatoresImplemento([p])[0]).toMatchObject({ de: RETA, para: CORDA })
  })
})

describe('auxiliares', () => {
  it('arredonda a 0,05 e mede a dispersão (IQR / mediana)', () => {
    expect(arredondarFator(0.824)).toBe(0.8)
    expect(arredondarFator(0.826)).toBe(0.85)
    expect(dispersao([1, 1, 1])).toBe(0)
    expect(dispersao([0.8, 1, 1.2])).toBeCloseTo(0.2, 5)
  })
})

describe('pessoasDosDocs', () => {
  const m = meso([slot('a', RETA), slot('b', CORDA)])
  const reg = (mesoId: string, w: number, t: number, kg: number, quando?: number) => ({ mesoId, semana: w, treino: t, cargas: { [t === 1 ? 'a' : 'b']: { s1: kg, s2: kg, s3: kg } }, quando })
  const regs = (mesoId: string) => [1, 2, 3].flatMap((w) => [reg(mesoId, w, 1, 40), reg(mesoId, w, 2, 32, Date.parse(`2026-01-0${w + 5}T12:00:00Z`))])
  it('agrupa por aluno; fica de fora o meso demo, o aluno de exemplo e o meso sem registro', () => {
    const doc = (id: string, alunoId: string, extra = {}) => ({ ...mesoParaDoc(m), id, alunoId, ...extra })
    const pessoas = pessoasDosDocs(
      [doc('m1', 'u1'), doc('m2', 'u1'), doc('m3', 'u2'), doc('demo', 'u3', { origem: 'demo' }), doc('exemplo-victor', 'u4'), doc('vazio', 'u5')],
      [...regs('m1'), ...regs('m2'), ...regs('m3'), ...regs('demo'), ...regs('exemplo-victor')],
    )
    expect(pessoas.map((p) => p.length)).toEqual([2, 1])
    expect(pessoas[0][0].quando).toEqual({ '1-2': Date.parse('2026-01-06T12:00:00Z'), '2-2': Date.parse('2026-01-07T12:00:00Z'), '3-2': Date.parse('2026-01-08T12:00:00Z') })
    expect(pessoas[1][0].fonte.registros['1-1'].a).toEqual([40, 40, 40])
  })
})

describe('tabelaMarkdown', () => {
  it('só agregados: movimento, variações, fator, bruto e contagens', () => {
    const md = tabelaMarkdown(fatoresImplemento([tricepsPessoa(40, 0.8), tricepsPessoa(50, 0.8)]), 'vfit', 2)
    // Com menos de 3 pessoas o bruto não aparece: seria a razão de uma pessoa num resumo público.
    expect(md).toContain(`| triceps | ${RETA} | ${CORDA} | 1,00 | - | 2 | 6 | 0,00 | pouco dado |`)
    const tres = tabelaMarkdown(fatoresImplemento([tricepsPessoa(40, 0.8), tricepsPessoa(50, 0.8), tricepsPessoa(60, 0.8)]), 'vfit', 3)
    expect(tres).toMatch(new RegExp(`\\| triceps \\| ${RETA} \\| ${CORDA} \\| 0,80 \\| 0,80 \\| 3 \\|`))
    expect(md).not.toMatch(/\b40\b|\b32\b|2026/) // nada de carga ou data individual
    expect(tabelaMarkdown([], 'gislane', 0)).toContain('Nenhum par')
  })
})
