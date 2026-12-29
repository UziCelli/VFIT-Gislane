import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { confirmada } from '../../../lib/hooks'
import { anteriorIlegivel, contextoDo, FORM_VAZIO, politicaDaPrevia, textoDoCodigo } from './FolhaPreviaMotor'
import SessaoCard from './SessaoCard'

describe('prévia do motor', () => {
  it('campo vazio ou ilegível nunca vira valor', () => {
    expect(contextoDo(FORM_VAZIO)).toEqual({})
    expect(contextoDo({ ...FORM_VAZIO, faixaMin: '8', kgBase: 'x', reserva: ' ', maxNoTempo: '-1' })).toEqual({})
  })
  it('"não" é resposta; zero e vírgula valem', () => {
    expect(contextoDo({ ...FORM_VAZIO, dor: 'nao', restricao: 'sim', reserva: '0', kgBase: '52,5', faixaMin: '8', faixaMax: '12' }))
      .toEqual({ dor: false, restricao: true, repsReservaMin: 0, kgBase: 52.5, faixa: { min: 8, max: 12 } })
  })
  it('política só no emulador: para aluno real ela não existe', () => {
    for (const v of [undefined, '', '0', 'true']) expect(politicaDaPrevia(v)).toBeUndefined()
    expect(politicaDaPrevia('1')?.versao).toBe('exemplo-sintetico')
    expect(textoDoCodigo('PARAMETRO_INDEFINIDO:versao')).toBe('Falta aprovar a política do motor')
    expect(textoDoCodigo('CODIGO_NOVO')).toBe('CODIGO_NOVO')
  })
  it('desligada: sem botão, e a folha só é importada de forma preguiçosa atrás da chave', () => {
    const props = { mesoId: 'm', alunoId: 'a', notas: null, meso: {}, sessao: { semana: 1, treino: 1, exercicios: [], pausaS: 60, tempoMin: 0 }, cargas: {}, realizado: false, onRealizado: () => {}, estado: 'pendente' } as unknown as Parameters<typeof SessaoCard>[0]
    expect(renderToStaticMarkup(createElement(SessaoCard, props))).not.toContain('Prévia do motor')
    expect(renderToStaticMarkup(createElement(SessaoCard, { ...props, onPrevia: () => {} }))).toContain('Prévia do motor')
    const tela = readFileSync('src/features/coach/semana/VisaoSemana.tsx', 'utf8')
    expect(tela.match(/.*FolhaPreviaMotor'.*/g)).toEqual(["const FolhaPreviaMotor = import.meta.env.VITE_MOTOR_PREVIA === '1' ? lazy(() => import('./FolhaPreviaMotor')) : null"])
  })
  it('confirmada: só a consulta atual, inteira, do servidor', () => {
    const q = {}
    const e = { dados: [], carregando: false, erro: null, pendente: false, cache: false, de: q }
    expect(confirmada(e, q)).toBe(true)
    expect(confirmada({ ...e, de: undefined }, null)).toBe(false) // sem consulta
    expect(confirmada({ ...e, de: undefined }, q)).toBe(false) // ainda não respondeu
    expect(confirmada(e, {})).toBe(false) // consulta trocada no mesmo render
    for (const x of [{ carregando: true }, { cache: true }, { pendente: true }, { erro: new Error() as never }])
      expect(confirmada({ ...e, ...x }, q)).toBe(false)
  })
  it('ciclo anterior ilegível é avisado, não some', () => {
    const p = { w1: [10] }
    const bom = (id: string, inicio: string) => ({ id, inicio, frequencia: 1, semanas: 1, pausaS: 60, divisao: { t1: [] }, progressao: { principais: p, auxiliares: p } }) as never
    const ruim = (id: string, inicio: string) => ({ id, inicio }) as never
    expect(anteriorIlegivel([bom('a', '2026-01-05'), ruim('r', '2025-12-01')], 'x', '2026-02-02', '2026-01-05')).toBe(false) // mais velho que o lido
    expect(anteriorIlegivel([bom('a', '2025-12-01'), ruim('r', '2026-01-05')], 'x', '2026-02-02', '2025-12-01')).toBe(true)
    expect(anteriorIlegivel([ruim('r', '2026-01-05')], 'x', '2026-02-02')).toBe(true)
    expect(anteriorIlegivel([ruim('r', '2026-03-02')], 'x', '2026-02-02')).toBe(false) // ciclo futuro
  })
  it('nenhum workflow ou .env liga a chave', () => {
    const arquivos = ['.', '.github/workflows'].flatMap((d) => readdirSync(d, { withFileTypes: true })
      .filter((x) => x.isFile() && (d !== '.' || /^\.env|^firebase|^vite|^package\.json/.test(x.name))).map((x) => join(d, x.name)))
    expect(arquivos.filter((a) => readFileSync(a, 'utf8').includes('VITE_MOTOR_PREVIA'))).toEqual([])
  })
})
