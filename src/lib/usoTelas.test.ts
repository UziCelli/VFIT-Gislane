import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

// usoTelas.ts importa o Firebase; os testes só usam as funções puras.
vi.mock('./firebase', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({}))
vi.mock('./midias', () => ({ VIDEOS_PRIVADOS: true }))
const { idDaTela, somar, diaLocal, montarRanking, textoParaAgentes, inicioPeriodo, TELAS_COACH, ROTA_USO } = await import('./usoTelas')

describe('usoTelas', () => {
  it('troca a rota pelo id da tela, sem guardar ids de aluno ou treino', () => {
    expect(idDaTela('/')).toBe('inicio')
    expect(idDaTela('/alunos')).toBe('alunos')
    expect(idDaTela('/alunos/novo')).toBe('novo-aluno')
    expect(idDaTela('/aluno/abc123')).toBe('aluno')
    expect(idDaTela('/aluno/abc123/evolucao')).toBe('aluno-evolucao')
    expect(idDaTela('/aluno/abc/avaliacao/nova')).toBe('aluno-avaliacao')
    expect(idDaTela('/aluno/abc/presencial')).toBe('presencial')
    expect(idDaTela('/aluno/abc/presencial/treino/m1/2/0')).toBe('presencial-treino')
    expect(idDaTela('/meso/m1')).toBe('editor')
    expect(idDaTela('/meso/m1/semana/3')).toBe('semana')
    expect(idDaTela('/confirmar-treino-mcp')).toBe('propostas')
    expect(idDaTela('/metodos')).toBe('guia-treino')
    expect(idDaTela('/nao-existe')).toBe('outra')
    expect(idDaTela(ROTA_USO)).toBeNull() // a tela do ranking não conta
  })

  it('toda rota do painel do coach tem nome no ranking (tela nova não some em "outra")', () => {
    const fonte = readFileSync(new URL('../features/coach/PainelCoach.tsx', import.meta.url), 'utf8')
    const rotas = [...fonte.matchAll(/(?:rota === |casar\(|rota\.startsWith\()'(\/[^']*)'/g)].map((m) => m[1])
    expect(rotas.length).toBeGreaterThan(20)
    for (const r of rotas) {
      if (r === '/aluno/' || r === '/alunos/' || r === '/meso/') continue // prefixos do menu, não telas
      const exemplo = r.replace(/:[a-z]+/gi, 'x')
      expect([r, idDaTela(exemplo)]).not.toEqual([r, 'outra'])
    }
  })

  it('soma por dia e guarda no máximo 14 dias no aparelho', () => {
    let p = somar({}, '2026-12-14', 'inicio')
    p = somar(p, '2026-12-14', 'inicio')
    p = somar(p, '2026-12-14', 'alunos')
    expect(p).toEqual({ '2026-12-14': { inicio: 2, alunos: 1 } })
    for (let d = 1; d <= 20; d++) p = somar(p, `2027-01-${String(d).padStart(2, '0')}`, 'conta')
    expect(Object.keys(p)).toHaveLength(14)
    expect(p['2026-12-14']).toBeUndefined()
  })

  it('dia e período no horário do aparelho', () => {
    expect(diaLocal(new Date(2026, 11, 4, 23, 50))).toBe('2026-12-04')
    expect(inicioPeriodo(new Date(2026, 11, 14, 10), 7)).toBe('2026-12-08')
    expect(inicioPeriodo(new Date(2026, 0, 3, 10), 7)).toBe('2025-12-28')
  })

  it('ranking: soma visitas e dias, inclui telas nunca abertas e junta ids desconhecidos em "outra"', () => {
    const r = montarRanking([
      { dia: '2026-12-13', telas: { inicio: 5, alunos: 2, sumiu: 1 } },
      { dia: '2026-12-14', telas: { inicio: 3, editor: 2 } },
    ])
    expect(r[0]).toMatchObject({ id: 'inicio', visitas: 8, dias: 2 })
    expect(r[1]).toMatchObject({ id: 'alunos', visitas: 2, dias: 1 }) // empate com editor: mesmo nº de dias, ordem por nome
    expect(r.find((l) => l.id === 'outra')).toMatchObject({ visitas: 1 })
    expect(r.filter((l) => l.visitas === 0)).toHaveLength(TELAS_COACH.length - 3)
    expect(r.at(-1)!.visitas).toBe(0)
  })

  it('texto para os agentes traz período, legenda e a lista inteira', () => {
    const t = textoParaAgentes(montarRanking([{ dia: '2026-12-14', telas: { inicio: 1 } }]), 30, '14/12')
    expect(t).toContain('últimos 30 dias, contagem desde 14/12')
    expect(t).toContain('1. Início: 1 visita · 1 dia')
    expect(t.split('\n').length).toBe(TELAS_COACH.length + 2)
  })
})
