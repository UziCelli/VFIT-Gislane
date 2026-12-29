import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { marcarJanelaNestaAbertura } from '../../lib/aberturaAvisos'

vi.mock('firebase/firestore', () => ({ doc: () => null }))
vi.mock('../../lib/firebase', () => ({ db: {} }))
vi.mock('../../lib/hooks', () => ({ useDoc: () => ({ dados: null }) }))
vi.mock('../../lib/usePlanos', () => ({ usePlanoDoAluno: () => null }))
vi.mock('../../lib/push', () => ({ inscreverAvisos: vi.fn() }))
vi.mock('../aluno/Tutorial', () => ({ tutorialNaoVisto: () => false }))

import GuiaTreino, { Guia, Passos } from './GuiaTreino'
import { CHAVE_GUIA, guardarPasso, lerPasso, passosDoGuia } from './percursoTreino'

let memoria: Record<string, string>
beforeEach(() => {
  memoria = {}
  vi.stubGlobal('navigator', { webdriver: false, userAgent: '' })
  vi.stubGlobal('localStorage', { getItem: (k: string) => memoria[k] ?? null, setItem: (k: string, v: string) => { memoria[k] = v } })
})
afterEach(() => vi.unstubAllGlobals())

const faixa = (props: Partial<Parameters<typeof GuiaTreino>[0]> = {}) =>
  renderToStaticMarkup(<GuiaTreino uid="a" pode comecou anotou={false} {...props} />)
const todos = (o: Partial<Parameters<typeof passosDoGuia>[0]> = {}) => passosDoGuia({ aulas: false, avisos: false, ...o })

describe('guia do treino', () => {
  it('oferece 1x: faixa com "Ver como funciona" e "Agora não"; visto, não volta', () => {
    expect(faixa()).toContain('Ver como funciona (1 min)')
    expect(faixa()).toContain('Agora não')
    expect(faixa()).not.toContain('role="dialog"')
    memoria[CHAVE_GUIA] = '1'
    expect(faixa()).toBe('')
  })

  it('não aparece antes de iniciar o treino', () => {
    expect(faixa({ comecou: false })).toBe('')
  })

  it('não mostra no presencial, na pausa (pode=false) nem com série já anotada', () => {
    expect(faixa({ coach: true })).toBe('')
    expect(faixa({ pode: false })).toBe('')
    expect(faixa({ anotou: true })).toBe('')
  })

  it('sem armazenamento não oferece (senão voltaria a cada treino)', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('bloqueado') }, setItem: () => { throw new Error('bloqueado') } })
    expect(faixa()).toBe('')
    expect(lerPasso()).toBe(0)
    expect(() => guardarPasso(2)).not.toThrow()
  })

  it('retoma do passo onde parou', () => {
    guardarPasso(2)
    expect(faixa()).toContain('Continuar o guia')
    const html = renderToStaticMarkup(<Passos passos={todos()} permissao="granted" ativar={() => {}} fechar={() => {}} />)
    expect(html).toContain('3 de 4')
    expect(html).toContain('Descanso')
  })

  it('só ensina o que está ativo', () => {
    const tudo = JSON.stringify(todos({ aulas: true, avisos: true }))
    expect(tudo).not.toMatch(/vídeo|GPS|Apple|aquecimento|recorde|algoritmo/i)
    expect(JSON.stringify(todos())).not.toMatch(/aulas|Avisos/i)
    expect(todos({ aulas: true }).find((x) => x.id === 'depois')!.texto).toContain('Com aula marcada, ela aparece no Início')
    expect(todos({ avisos: true }).at(-1)!.id).toBe('avisos')
    expect(JSON.stringify(todos())).not.toContain('Iniciar treino') // o guia só abre com o treino iniciado
  })

  it('avisos: só pede no toque; quem já recusou não vê o passo de novo', () => {
    const requestPermission = vi.fn()
    const guiaCom = (permission: NotificationPermission) => {
      vi.stubGlobal('window', { Notification: { permission } })
      vi.stubGlobal('Notification', { permission, requestPermission })
      return renderToStaticMarkup(<Guia uid="a" fechar={() => {}} />)
    }
    guardarPasso(4)
    expect(guiaCom('default')).toContain('Ativar avisos')
    expect(requestPermission).not.toHaveBeenCalled()
    const recusou = guiaCom('denied')
    expect(recusou).toContain('4 de 4')
    expect(recusou).not.toContain('Ativar avisos')
  })

  it('não abre na mesma abertura de outra janela (tour, novidades, beta, prévia)', () => {
    marcarJanelaNestaAbertura() // fica marcada até recarregar: por isso é o último teste
    expect(faixa()).toBe('')
  })
})
