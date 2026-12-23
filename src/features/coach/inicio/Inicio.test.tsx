// Renderiza o Início com as leituras simuladas: cache vazio ou erro nunca viram pendência, "Tudo em dia" ou contador 0.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const h = vi.hoisted(() => ({ fontes: {} as Record<string, { dados: unknown[]; carregando: boolean; erro: unknown; cache: boolean; pendente: boolean }> }))
const ler = (nome: string) => h.fontes[nome] ?? { dados: [], carregando: false, erro: null, cache: false, pendente: false }

vi.mock('firebase/firestore', async (original) => ({ ...(await original<object>()), collection: (_: unknown, nome: string) => nome, query: (nome: string) => nome, where: () => null }))
vi.mock('../../../lib/firebase', () => ({ db: {}, auth: {} }))
vi.mock('../../../rota', () => ({ ir: vi.fn(), trocarRota: vi.fn(), voltar: vi.fn(), useRota: () => '' }))
vi.mock('../../../lib/hooks', async (original) => ({ ...(await original<object>()), useLista: (q: unknown) => ler(typeof q === 'string' ? q : 'registros'), useSemInternet: () => false }))
vi.mock('../../../lib/useAgenda', () => ({ useTodosAgendamentos: () => ler('agendamentos') }))
vi.mock('../../../lib/usePlanos', () => ({ usePlanos: () => ler('planos') }))
vi.mock('../../../lib/acoes', () => ({ CICLO_MUDOU: '', consultaRegistrosRecentes: () => 'registros', salvarProximoMeso: vi.fn() }))
vi.mock('../../fisio/useDores', () => ({ useDores: () => ler('dores') }))
vi.mock('../../fisio/useOrientacoes', () => ({ useOrientacoes: () => ler('orientacoes') }))
vi.mock('../alertas/Alertas', () => ({ useArquivados: () => ({ ...ler('arquivados'), docs: [], chaves: new Set() }), calcularAlertas: () => ({ abaixo: [], demorados: [], acima: [], total: 0 }) }))
vi.mock('../feedbacks/Feedbacks', () => ({ useFeedbacks: () => ler('feedbacks'), mediaTexto: () => '' }))
vi.mock('../../videos/Execucoes', () => ({ useFilaExecucoes: () => ({ fila: [] }) }))
vi.mock('./AgendaHoje', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }))

import Inicio from './Inicio'

const ok = (dados: unknown[] = []) => ({ dados, carregando: false, erro: null, cache: false, pendente: false })
const cacheVazio = { ...ok(), cache: true }
const falha = { ...ok(), erro: new Error('permissão') }
const DIA = 86_400_000
const iso = (antes: number) => new Date(Date.now() - antes * DIA).toISOString().slice(0, 10)
// Ciclo de 4 semanas encerrado há muito: com a lista de avaliações vazia, seria "Avaliação · Urgente".
const meso = { id: 'm1', alunoId: 'ana', nome: 'Ciclo', frequencia: 1, semanas: 4, inicio: iso(120), pausaS: 60, divisao: { t1: [{ slotId: 's1', nome: 'Agachamento' }] }, progressao: { principais: {}, auxiliares: {} }, trocas: {} }
const confirmadas = () => ({
  usuarios: ok([{ id: 'ana', nome: 'Ana Ficticia', status: 'ativo', presencial: true }, { id: 'bia', nome: 'Bia Ficticia', status: 'ativo', presencial: true }, { id: 'cia', nome: 'Cia Ficticia', status: 'ativo' }]),
  mesos: ok([meso, { ...meso, id: 'm2', alunoId: 'bia', semanas: 40, inicio: iso(7) }, { ...meso, id: 'm3', alunoId: 'cia', semanas: 40, inicio: iso(7) }]),
  avaliacoes: ok([{ id: 'v', alunoId: 'bia', data: iso(3) }, { id: 'w', alunoId: 'cia', data: iso(3) }]),
  agendamentos: ok([{ id: 'g', alunoId: 'bia', em: Date.now() + 2 * DIA, mes: iso(-2).slice(0, 7) }]),
})
const fila = () => {
  const html = renderToStaticMarkup(<Inicio nome="Coach" />)
  return html.slice(html.indexOf('aria-labelledby="fila-agora"'), html.indexOf('Indicadores'))
}

describe('Início: leituras não confirmadas', () => {
  beforeEach(() => { h.fontes = confirmadas() })

  it('tudo confirmado: nível, ação Avaliar e marcada isolada', () => {
    const t = fila()
    expect(t).toContain('Avaliação · Urgente')
    expect(t).toContain('Avaliar')
    expect(t).toContain('Avaliações marcadas')
    expect(t).toContain('Falta anamnese')
    expect(t).not.toContain('Conferindo')
  })

  for (const fonte of ['usuarios', 'mesos', 'avaliacoes', 'agendamentos'])
    for (const [caso, estado] of [['cache vazio', cacheVazio], ['erro', falha]] as const)
      it(`${caso} em ${fonte}: sem urgência, ação de avaliação, Tudo em dia ou contador 0`, () => {
        h.fontes[fonte] = estado
        const html = renderToStaticMarkup(<Inicio nome="Coach" />)
        expect(html).not.toContain('Avaliação ·')
        expect(html).not.toContain('>Avaliar<')
        expect(html).not.toContain('Avaliações a fazer')
        expect(html).not.toContain('Tudo em dia')
        expect(html).not.toContain('Sem treino ativo')
        expect(html).not.toContain('Nada pendente')
        expect(html).not.toContain('Nenhum aluno ainda')
        expect(html).not.toMatch(/O que fazer agora <span[^>]*>0</)
      })

  it('erro em outra fonte não esconde o confirmado: avaliação e marcada seguem', () => {
    h.fontes.anamneses = falha
    const t = fila()
    expect(t).toContain('Avaliação · Urgente')
    expect(t).toContain('Avaliações marcadas')
    expect(t).toContain('Não foi possível conferir tudo')
    expect(t).not.toContain('Falta anamnese')
  })

  it('erro nas avaliações mantém a ação independente e a marcada, sem dizer que está no prazo', () => {
    h.fontes.avaliacoes = falha
    const t = fila()
    expect(t).toContain('Meso terminou')
    expect(t).toContain('Avaliações marcadas')
    expect(t).toContain('Prazo das avaliações marcadas não conferido')
  })

  it('recupera quando o servidor confirma', () => {
    h.fontes.mesos = cacheVazio
    expect(fila()).not.toContain('Avaliação · Urgente')
    h.fontes = confirmadas()
    expect(fila()).toContain('Avaliação · Urgente')
  })
})
