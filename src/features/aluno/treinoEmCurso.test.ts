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
  it('um milissegundo antes do teto ainda destaca; exatamente no teto, não', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: ts(TETO_TREINO_MS - 1) })], AGORA)?.treino).toBe(1)
    expect(treinoEmCurso([reg(1, { inicioEm: ts(TETO_TREINO_MS) })], AGORA)).toBeNull()
  })
  // Hora pendente ou no futuro: não dá para saber quando começou nem qual é o mais recente. Abstém.
  it('início sem hora do servidor (offline) não destaca', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: null })], AGORA)).toBeNull()
  })
  it('pendente há mais de 3 h continua sem destacar', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: null })], AGORA + TETO_TREINO_MS + 1)).toBeNull()
  })
  it('pendente junto de outro com hora válida: nenhum', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: ts(1000) }), reg(3, { inicioEm: null })], AGORA)).toBeNull()
  })
  it('início no futuro não destaca, nem com outro válido ao lado', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: ts(-1) })], AGORA)).toBeNull()
    expect(treinoEmCurso([reg(1, { inicioEm: ts(1000) }), reg(2, { inicioEm: ts(-60_000) })], AGORA)).toBeNull()
  })
  it('depois de sincronizar, o que estava pendente volta a destacar', () => {
    expect(treinoEmCurso([reg(1, { inicioEm: null })], AGORA)).toBeNull()
    expect(treinoEmCurso([reg(1, { inicioEm: ts(1000) })], AGORA)?.treino).toBe(1)
  })
  it('concluído (mesmo pendente ou no futuro) é ignorado', () => {
    const concluidos = [reg(1, { inicioEm: null, realizado: true }), reg(2, { inicioEm: ts(-1000), realizado: true })]
    expect(treinoEmCurso([...concluidos, reg(3, { inicioEm: ts(1000) })], AGORA)?.treino).toBe(3)
  })
  it('cancelado (sem inicioEm) é ignorado', () => {
    expect(treinoEmCurso([reg(1, { realizado: false }), reg(2, { inicioEm: ts(1000) })], AGORA)?.treino).toBe(2)
    expect(treinoEmCurso([reg(1, { realizado: false })], AGORA)).toBeNull()
  })
})
