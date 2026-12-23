import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'firebase/firestore'
import { reporCredito } from './reporAula'

vi.mock('firebase/firestore', () => ({
  doc: vi.fn(), getDoc: vi.fn(), getDocFromServer: vi.fn(), runTransaction: vi.fn(), serverTimestamp: vi.fn(),
  Timestamp: { fromMillis: (m: number) => ({ toMillis: () => m }) },
}))
const falha = Object.assign(new Error('rede'), { code: 'unavailable' })
const noServidor = (em: number | null) => ({ exists: () => em !== null, data: () => ({ em: { toMillis: () => em } }) }) as never
const marcar = () => reporCredito({} as never, { alunoId: 'ana', desmarcacaoId: 'a_1', origemEm: 10, novoEm: 20 })

describe('reporCredito quando a gravação falha', () => {
  beforeEach(() => { vi.mocked(fs.runTransaction).mockRejectedValue(falha) })
  it('sem resposta do servidor não há sucesso, mesmo que o cache tenha a reposição', async () => {
    vi.mocked(fs.getDocFromServer).mockRejectedValue(falha)
    vi.mocked(fs.getDoc).mockResolvedValue(noServidor(20))
    await expect(marcar()).rejects.toBe(falha)
    expect(fs.getDoc).not.toHaveBeenCalled()
  })
  it('servidor sem a reposição ou com outro horário: falha', async () => {
    for (const em of [null, 30]) {
      vi.mocked(fs.getDocFromServer).mockResolvedValue(noServidor(em))
      await expect(marcar()).rejects.toBe(falha)
    }
  })
  it('servidor já com a mesma reposição (resposta perdida ou replay): sucesso', async () => {
    vi.mocked(fs.getDocFromServer).mockResolvedValue(noServidor(20))
    await expect(marcar()).resolves.toBeUndefined()
  })
})
