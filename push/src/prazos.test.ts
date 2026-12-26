import { describe, expect, it } from 'vitest'
import { DIA_MS, espera, fimCiclo, ORFAO_MS, prazoDe, prazoDoCiclo, RESPOSTA_MS, SEM_RESPOSTA_MS, type BasePrazo } from './prazos'

const t = (iso: string) => Date.parse(iso)

describe('fimCiclo (fim do último dia planejado em São Paulo)', () => {
  it('2026-12-07 com 3 semanas: toca às 23:59 SP de 27/12 e para às 03:00 UTC de 28/12', () => {
    const fim = fimCiclo('2026-12-07', 3)!
    expect(fim).toBe(t('2026-12-28T03:00:00Z'))
    expect(t('2026-12-27T23:59:00-03:00') < fim).toBe(true)
    expect(t('2026-12-28T02:59:59.999Z') < fim).toBe(true)
  })
  it('durações diferentes, inclusive atravessando o ano', () => {
    expect(fimCiclo('2026-12-21', 1)).toBe(t('2026-12-28T03:00:00Z'))
    expect(fimCiclo('2026-12-14', 6)).toBe(t('2027-01-25T03:00:00Z'))
    expect(fimCiclo('2026-01-05', 52)).toBe(t('2027-01-04T03:00:00Z'))
  })
  it('sem data ou duração válida não há prazo', () => {
    for (const [i, s] of [['2026-02-30', 3], ['2026-00-01', 3], ['2026-12-7', 3], ['2026-12-07T00:00', 3], [undefined, 3], ['2026-12-07', 0], ['2026-12-07', 53], ['2026-12-07', 1.5], ['2026-12-07', '3']])
      expect(fimCiclo(i, s), `${i} ${s}`).toBeNull()
  })
  it('o ciclo seguinte começa no instante em que o anterior acaba', () => {
    expect(fimCiclo('2026-12-07', 3)).toBe(t('2026-12-28T03:00:00Z'))
    expect(fimCiclo('2026-12-07', 3)).toBe(t(`${'2026-12-28'}T00:00:00-03:00`))
  })
})

const criado = t('2026-12-01T12:00:00Z')
const pronto = criado + 3600_000
const exec = (x: Partial<BasePrazo> = {}): BasePrazo => ({ tipo: 'execucao', criadoEm: criado, completo: true, prontoEm: pronto, ...x })

describe('prazoDe', () => {
  it('envio incompleto: 24 h desde a abertura', () => {
    expect(prazoDe(exec({ completo: false, prontoEm: undefined }))).toBe(criado + ORFAO_MS)
  })
  it('execução sem resposta: 60 dias', () => expect(prazoDe(exec())).toBe(pronto + SEM_RESPOSTA_MS))
  it('resposta antes do corte: 168 h, mesmo passando do dia 60', () => {
    const r = pronto + SEM_RESPOSTA_MS - 1
    expect(prazoDe(exec({ primeiraRespostaEm: r }))).toBe(r + RESPOSTA_MS)
  })
  it('resposta no corte não vale', () => {
    expect(prazoDe(exec({ primeiraRespostaEm: pronto + SEM_RESPOSTA_MS }))).toBe(pronto + SEM_RESPOSTA_MS)
  })
  it('registro antigo sem prontoEm: quem manda é o alarme já gravado (nunca corta antes dele)', () => {
    expect(prazoDe(exec({ prontoEm: undefined }))).toBe(Infinity)
    expect(prazoDe({ ...exec({ prontoEm: undefined }), tipo: 'orientacao' })).toBe(Infinity)
  })
  it('orientação: fim do ciclo; sem ele, 60 dias como hoje', () => {
    const o: BasePrazo = { tipo: 'orientacao', criadoEm: criado, completo: true, prontoEm: pronto }
    expect(prazoDe(o)).toBe(pronto + SEM_RESPOSTA_MS)
    expect(prazoDe({ ...o, fimCiclo: pronto + DIA_MS })).toBe(pronto + DIA_MS)
  })
  it('os dois prazos são independentes', () => {
    const r = t('2026-12-27T23:55:00-03:00')
    const fim = fimCiclo('2026-12-07', 3)!
    expect(prazoDe({ tipo: 'orientacao', criadoEm: r, completo: true, prontoEm: r, fimCiclo: fim })).toBe(t('2026-12-28T03:00:00Z'))
    expect(prazoDe(exec({ prontoEm: r - DIA_MS, primeiraRespostaEm: r, fimCiclo: fim }))).toBe(t('2027-01-03T23:55:00-03:00'))
    expect(prazoDe(exec({ prontoEm: r - DIA_MS, primeiraRespostaEm: r, fimCiclo: fim + DIA_MS }))).toBe(t('2027-01-03T23:55:00-03:00'))
  })
})

describe('prazoDoCiclo (o coach editou as datas)', () => {
  const guardado = t('2026-12-28T03:00:00Z')
  const antes = guardado - DIA_MS
  const depois = guardado + DIA_MS
  it('extensão antes do corte vale', () => expect(prazoDoCiclo(guardado, guardado + 7 * DIA_MS, antes, antes)).toBe(guardado + 7 * DIA_MS))
  it('alarme atrasado: edição gravada antes do prazo ainda vale', () => expect(prazoDoCiclo(guardado, guardado + 7 * DIA_MS, antes, depois)).toBe(guardado + 7 * DIA_MS))
  it('edição depois do corte não ressuscita', () => expect(prazoDoCiclo(guardado, guardado + 7 * DIA_MS, depois, depois)).toBe(guardado))
  it('meso apagado ou sem data vence na hora', () => expect(prazoDoCiclo(guardado, null, antes, antes)).toBe(antes))
  it('antecipar para o passado vence', () => expect(prazoDoCiclo(guardado, antes - DIA_MS, antes, antes) <= antes).toBe(true))
})

it('espera dobra a cada tentativa, até 6 h', () => {
  expect([0, 1, 2].map(espera)).toEqual([60_000, 120_000, 240_000])
  expect(espera(30)).toBe(6 * 3600_000)
})
