import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { Timestamp } from 'firebase/firestore'
import type { Checkin } from '../../lib/checkin'
import { resumoCheckins } from '../../lib/historicoAluno'
import { LinhaCheckin, MediasCheckin, NotaCheckin } from './CheckinVisual'
import MesoSemTreinos from '../evolucao/MesoSemTreinos'

const AGORA = Date.parse('2026-12-13T12:00:00-03:00')
const ck = (diasAtras: number, n: Partial<Checkin> = {}): Checkin => ({
  id: `c${diasAtras}`, alunoId: 'inajara', em: Timestamp.fromMillis(AGORA - diasAtras * 86_400_000), sessao: null, dor24h: null,
  sono: 4, estresse: 2, cansaco: 4, alimentacao: 5, ...n,
})

describe('check-in visual (coach)', () => {
  it('estresse 2 é vermelho e diz "estresse alto"; nota boa é verde', () => {
    const ruim = renderToStaticMarkup(<NotaCheckin campo="estresse" n={2} />)
    expect(ruim).toContain('text-red-300')
    expect(ruim).toContain('estresse alto')
    expect(ruim).toContain('<svg') // ícone junto
    const boa = renderToStaticMarkup(<NotaCheckin campo="sono" n={5} />)
    expect(boa).toContain('text-emerald-300')
    expect(boa).toContain('dormindo bem')
  })

  it('médias com cor, palavra e régua; sem check-ins antes, a comparação vira uma frase só', () => {
    const rc = resumoCheckins([ck(1), ck(3, { estresse: 3 }), ck(9)], AGORA)
    const html = renderToStaticMarkup(<MediasCheckin rc={rc} />)
    expect(html).toContain('sem check-ins antes para comparar')
    expect(html).not.toContain('sem comparação')
    expect(html).toContain('estresse alto') // média 2,3
    expect(html).toContain('comendo bem')
    expect(html).toContain('Verde = bom')
  })

  it('com check-ins antes, mostra a tendência por linha', () => {
    const rc = resumoCheckins([ck(1, { sono: 5 }), ck(40, { sono: 2 })], AGORA)
    const html = renderToStaticMarkup(<MediasCheckin rc={rc} />)
    expect(html).toContain('melhorou')
    expect(html).toContain('contra as 4 anteriores (1)')
  })

  it('linha do check-in: recuperação colorida', () => {
    const html = renderToStaticMarkup(<ul><LinhaCheckin c={ck(1, { sono: 2, estresse: 1, cansaco: 2 })} /></ul>)
    expect(html).toContain('Recuperação 5/15')
    expect(html).toContain('text-red-300')
  })
})

describe('Evolução: "Este meso" num meso novo', () => {
  it('diz que não há treinos e oferece voltar a "Tudo"', () => {
    const html = renderToStaticMarkup(<MesoSemTreinos coach semInternet={false} verTudo={() => {}} />)
    expect(html).toContain('Este meso ainda não tem treinos')
    expect(html).toContain('Ver tudo')
  })
})
