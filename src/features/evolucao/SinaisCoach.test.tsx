import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Timestamp } from 'firebase/firestore'
import type { Sinais } from '../../lib/sinaisEvolucao'
import SinaisCoach from './SinaisCoach'

const periodo = { de: 20_400, ate: 20_427 }
const vazio: Sinais = {
  adesao: { estado: 'semDados', feitos: 0, previstos: 0, periodo },
  desempenho: { estado: 'semDados', periodo, subiram: [], mantiveram: [], cairam: [], outroAparelho: [] },
  checkin: { estado: 'semDados', checkin: null, diasAtras: null, recuperacao: null },
}

describe('sinais do topo da Evolução (coach)', () => {
  it('sem dados: diz que falta dado, sem alerta nem sugestão de ajuste', () => {
    const html = renderToStaticMarkup(<SinaisCoach sinais={vazio} />)
    expect(html).toContain('Nenhum treino previsto nessas semanas.')
    expect(html).toContain('Nenhum exercício com treino anterior comparável.')
    expect(html).toContain('O aluno ainda não respondeu o check-in')
    expect(html).not.toContain('Caiu')
    expect(html).not.toMatch(/aument|reduz|suba|baixe/i)
  })

  it('estado com símbolo e palavra, período e evidência', () => {
    const s: Sinais = {
      adesao: { estado: 'atencao', feitos: 5, previstos: 8, periodo },
      desempenho: {
        estado: 'atencao', periodo, outroAparelho: ['Leg Press Horizontal'],
        subiram: [{ nome: 'Agachamento', antes: 40, agora: 45, dia: 20_420 }],
        mantiveram: [{ nome: 'Supino', antes: 20, agora: 20, dia: 20_421 }],
        cairam: [{ nome: 'Remada', aparelho: 'r1', aparelhoNome: 'Remada Máquina A', antes: 50, agora: 45, dia: 20_421 }],
      },
      checkin: {
        estado: 'bom', diasAtras: 2, recuperacao: 12,
        checkin: { id: 'c', alunoId: 'a', em: Timestamp.fromMillis(0), sessao: null, dor24h: null, sono: 4, estresse: 4, cansaco: 4, alimentacao: 3 },
      },
    }
    const html = renderToStaticMarkup(<SinaisCoach sinais={s} acoes={{ verFrequencia: () => {}, verExercicio: () => {}, linkCheckins: '#/aluno/a/registros' }} />)
    expect(html).toContain('Abaixo do previsto')
    expect(html).toContain('<b class="text-slate-100">5</b> de 8 treinos previstos feitos')
    expect(html).toContain('Caiu em 1')
    expect(html).toContain('1 subiu · 1 manteve · 1 caiu')
    expect(html).toContain('1 exercício sem carga comparável: não foi comparado.')
    expect(html).toMatch(/Remada Máquina A[\s\S]*?50 → 45 kg[\s\S]*?<span aria-hidden="true">↓<\/span>Caiu/)
    expect(html).toMatch(/Agachamento[\s\S]*?40 → 45 kg[\s\S]*?<span aria-hidden="true">↑<\/span>Subiu/)
    expect(html).toMatch(/Supino[\s\S]*?20 → 20 kg[\s\S]*?<span aria-hidden="true">=<\/span>Manteve/)
    expect(html).toContain('Recuperação boa')
    expect(html).toContain('Há 2 dias')
    expect(html).toContain('href="#/aluno/a/registros"')
    expect(html).toContain('Ver frequência')
    // Estado nunca só por cor: cada chip tem símbolo e palavra.
    expect(html).toMatch(/<span aria-hidden="true">!<\/span>Abaixo do previsto/)
  })
})
