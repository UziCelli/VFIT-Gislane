import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'firebase/firestore'
import { reporCredito } from './reporAula'

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(), getDoc: vi.fn(), getDocFromServer: vi.fn(), runTransaction: vi.fn(), serverTimestamp: vi.fn(),
  Timestamp: class {
    constructor(private m: number) {}
    static fromMillis(m: number) { return new this(m) }
    toMillis() { return this.m }
  },
}))
const falha = Object.assign(new Error('rede'), { code: 'unavailable' })
const noServidor = (dados: Record<string, unknown> | undefined) => ({ exists: () => dados !== undefined, data: () => dados }) as never
const credito = { alunoId: 'ana', em: fs.Timestamp.fromMillis(10), tipo: 'repoe' }
const destino = { alunoId: 'ana', em: fs.Timestamp.fromMillis(20) }
const marcar = () => reporCredito({} as never, { alunoId: 'ana', desmarcacaoId: 'a_1', origemEm: 10, novoEm: 20 })
const lerDoServidor = (d: Record<string, unknown> | undefined, r: Record<string, unknown> | undefined) => {
  const get = vi.fn().mockResolvedValueOnce(noServidor(d)).mockResolvedValueOnce(noServidor(r))
  vi.mocked(fs.runTransaction).mockImplementationOnce(async (_db, cb) => cb({ get } as never))
}

describe('reporCredito quando a gravação falha', () => {
  beforeEach(() => { vi.clearAllMocks(); vi.mocked(fs.runTransaction).mockReset().mockRejectedValue(falha) })
  it('sem resposta do servidor não há sucesso, mesmo que o cache tenha a reposição', async () => {
    vi.mocked(fs.getDoc).mockResolvedValue(noServidor(destino))
    await expect(marcar()).rejects.toBe(falha)
    expect(fs.getDoc).not.toHaveBeenCalled()
    expect(fs.getDocFromServer).not.toHaveBeenCalled()
  })
  it('sem as duas provas de identidade, falha mesmo quando o horário do destino é igual', async () => {
    for (const [d, r] of [
      [credito, undefined],
      [undefined, destino],
      [credito, { ...destino, em: fs.Timestamp.fromMillis(30) }],
      [{ ...credito, em: fs.Timestamp.fromMillis(30) }, destino],
      [{ ...credito, tipo: 'falta' }, destino],
      [{ ...credito, alunoId: 'bia' }, destino],
      [credito, { ...destino, alunoId: 'bia' }],
    ]) {
      vi.mocked(fs.runTransaction).mockRejectedValueOnce(falha)
      lerDoServidor(d, r)
      await expect(marcar()).rejects.toBe(falha)
    }
  })
  it('servidor com a mesma origem, titular, crédito e destino (resposta perdida ou replay): sucesso', async () => {
    vi.mocked(fs.runTransaction).mockRejectedValueOnce(falha)
    lerDoServidor(credito, destino)
    await expect(marcar()).resolves.toBeUndefined()
  })
})
