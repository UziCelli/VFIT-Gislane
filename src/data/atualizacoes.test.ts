import { afterEach, describe, expect, it, vi } from 'vitest'
import { historicoPara } from '../lib/atualizacoes'

async function notasDoAluno(chave: '1' | '', marca: string) {
  vi.resetModules()
  vi.stubEnv('VITE_INICIO_2027', chave)
  vi.stubEnv('VITE_TREINO_2027', chave)
  const { ATUALIZACOES } = await import('./atualizacoes')
  const h = historicoPara(ATUALIZACOES, 'aluno', marca, '')
  return { ids: h.map((a) => a.id), texto: h.flatMap((a) => a.notas.map((n) => n.texto)).join(' ') }
}

afterEach(() => vi.unstubAllEnvs())

describe.each(['vfit', 'gislane'])('notas do redesenho 2027 em %s', (marca) => {
  it('com as chaves ligadas, aparecem e a aba se chama Você', async () => {
    const h = await notasDoAluno('1', marca)
    expect(h.ids).toEqual(expect.arrayContaining(['inicio-2027', 'treino-em-foco']))
    expect(h.texto).toContain('Você → Guia do treino')
  })
  it('com as chaves desligadas, somem e a aba se chama Conta', async () => {
    const h = await notasDoAluno('', marca)
    expect(h.ids).not.toContain('inicio-2027')
    expect(h.ids).not.toContain('treino-em-foco')
    expect(h.texto).toContain('Conta → Guia do treino')
  })
})
