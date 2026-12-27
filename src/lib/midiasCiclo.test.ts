import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ATUALIZACOES } from '../data/atualizacoes'
import { resumoPorExercicio, situacaoExecucao, type DocMidia } from './midias'
import { ORIENTACAO_POR_CICLO, resumoPorCiclo, situacaoPorCiclo } from './midiasCiclo'

const ts = (ms: number) => ({ toMillis: () => ms })
const d = (x: Partial<DocMidia>): DocMidia => ({
  id: 'a', alunoId: 'ana', autor: 'ana', tipo: 'execucao', exercicioId: 'supino-reto-barra', exercicio: 'Supino Reto Barra',
  sessao: { mesoId: 'm', semana: 1, treino: 1 }, status: 'pronto', bytes: 10, mime: 'video/mp4', duracaoS: 10, ...x,
})

describe('orientação por ciclo (#275, desligada)', () => {
  beforeEach(() => vi.useFakeTimers({ now: 1000, toFake: ['Date'] }))
  afterEach(() => vi.useRealTimers())

  it('desligada: nenhuma marca, build ou publicação define a chave, e o histórico não a anuncia', () => {
    expect(ORIENTACAO_POR_CICLO).toBe(false)
    const arquivos = ['.env.production', '.env.gislane', '.env.example', 'vite.config.ts', 'package.json', ...readdirSync('.github/workflows').map((f) => `.github/workflows/${f}`)]
    for (const f of arquivos) expect(readFileSync(f, 'utf8'), f).not.toContain('VITE_ORIENTACAO_POR_CICLO')
    expect(ATUALIZACOES.map((a) => a.id)).not.toContain('orientacao-por-ciclo')
  })

  it('#275: mesmo exercício em dois ciclos adjacentes — a orientação de A não aparece em B e o envio novo aguarda', () => {
    const lista = [
      d({ id: 'eA', sessao: { mesoId: 'A', semana: 4, treino: 1 }, em: ts(10), prontoEm: ts(11), respondida: true }),
      d({ id: 'oA', tipo: 'orientacao', autor: 'coach', sessao: { mesoId: 'A', semana: 4, treino: 1 }, prontoEm: ts(20), respondeA: 'eA' }),
      d({ id: 'eB', sessao: { mesoId: 'B', semana: 1, treino: 1 }, em: ts(5), prontoEm: ts(6) }),
    ]
    const a = resumoPorCiclo(lista, 'A').get('supino-reto-barra')!
    expect(a.orientacao?.id).toBe('oA')
    expect(situacaoPorCiclo(a)).toBe('respondida')
    const b = resumoPorCiclo(lista, 'B').get('supino-reto-barra')!
    expect(b.orientacao).toBeUndefined()
    expect(b.execucao?.id).toBe('eB')
    expect(situacaoPorCiclo(b)).toBe('aguardando')
    // Resposta vinculada em B: só então conta, mesmo que o coach publique outra orientação depois.
    const oB = d({ id: 'oB', tipo: 'orientacao', autor: 'coach', sessao: { mesoId: 'B', semana: 1, treino: 1 }, prontoEm: ts(30), respondeA: 'eB' })
    const oB2 = d({ id: 'oB2', tipo: 'orientacao', autor: 'coach', sessao: { mesoId: 'B', semana: 1, treino: 2 }, prontoEm: ts(40) })
    const b2 = resumoPorCiclo([...lista, oB, oB2], 'B').get('supino-reto-barra')!
    expect(b2.orientacao?.id).toBe('oB2')
    expect(situacaoPorCiclo(b2)).toBe('respondida')
  })

  it('a diferença que a ativação traz: hoje vale a orientação do ciclo anterior e a data dela conta como resposta', () => {
    const lista = [
      d({ id: 'oA', tipo: 'orientacao', autor: 'coach', sessao: { mesoId: 'A', semana: 4, treino: 1 }, prontoEm: ts(20) }),
      d({ id: 'eB', sessao: { mesoId: 'B', semana: 1, treino: 1 }, em: ts(5), prontoEm: ts(6) }),
    ]
    const hoje = resumoPorExercicio(lista).get('supino-reto-barra')
    expect([hoje?.orientacao?.id, situacaoExecucao(hoje)]).toEqual(['oA', 'respondida'])
    const depois = resumoPorCiclo(lista, 'B').get('supino-reto-barra')
    expect([depois?.orientacao, situacaoPorCiclo(depois)]).toEqual([undefined, 'aguardando'])
  })

  it('sem orientação no meio, as duas regras dão a mesma situação', () => {
    for (const e of [undefined, d({ status: 'enviando' }), d({ prontoEm: ts(10) }), d({ prontoEm: ts(10), respondida: true })])
      expect(situacaoPorCiclo(e && { execucao: e })).toBe(situacaoExecucao(e && { execucao: e }))
  })
})
