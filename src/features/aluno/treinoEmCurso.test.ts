import { describe, expect, it } from 'vitest'
import { TETO_TREINO_MS } from '../../lib/resumo'
import { treinoEmCurso } from './treinoEmCurso'

const AGORA = Date.parse('2027-01-04T12:00:00-03:00')
const ts = (haMs: number) => ({ toMillis: () => AGORA - haMs })
const reg = (treino: number, campos: object) => ({ semana: 1, treino, ...campos })

describe('treinoEmCurso', () => {
  it('sem início, concluído ou parado há mais que o teto: nenhum', () => {
    expect(treinoEmCurso([reg(1, {}), reg(2, { inicioEm: ts(1000), realizado: true }), reg(3, { inicioEm: ts(TETO_TREINO_MS) })], AGORA)).toBeNull()
  })
  it('iniciado e não concluído: devolve o mais recente', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: ts(60_000) }), reg(2, { inicioEm: ts(1000), realizado: false })], AGORA)?.treino).toBe(2)
  })
  it('início ainda sem hora do servidor (offline) conta como agora', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: ts(1000) }), reg(3, { inicioEm: null })], AGORA)?.treino).toBe(3)
  })
})
