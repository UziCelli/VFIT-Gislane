import { describe, expect, it } from 'vitest'
import { estadoTraco, etapaAtual, etapaFeita, etapaInicial, etapaParcial, etapasFeitas, montarEtapas, vizinha , proximoDaRodada, serieEmDestaque, descansoAoConfirmar, paraAoDesfazer, type MembroDescanso } from './etapasTreino'

const item = (slot: string, feito = false, grupo: string | null = null, feitas = feito ? 3 : 0) => ({ slot, feito, grupo, feitas })
const slots = (e: { slots: string[] }[]) => e.map((x) => x.slots)

describe('montarEtapas', () => {
  it('um exercício ou um grupo inteiro por etapa', () => {
    const e = montarEtapas([item('a'), item('b', false, 'Biset|1'), item('c', false, 'Biset|1'), item('d', false, 'Biset|2'), item('e', false, 'Biset|2'), item('f')])
    expect(slots(e)).toEqual([['a'], ['b', 'c'], ['d', 'e'], ['f']])
  })
  it('grupo de 1 é uma etapa comum', () => {
    expect(slots(montarEtapas([item('a', false, 'Circuito|1'), item('b')]))).toEqual([['a'], ['b']])
  })
  it('lista vazia', () => {
    expect(montarEtapas([])).toEqual([])
  })
})

describe('etapa inicial', () => {
  it('a primeira com exercício não concluído; sem OK conta como não feita', () => {
    expect(etapaInicial(montarEtapas([item('a', true), item('b'), item('c')]))).toBe(1)
    expect(etapaInicial(montarEtapas([item('a'), item('b', true)]))).toBe(0)
  })
  it('grupo só é feito com todos os exercícios feitos', () => {
    const e = montarEtapas([item('a', true), item('b', true, 'Biset|1'), item('c', false, 'Biset|1'), item('d')])
    expect(etapaFeita(e[1])).toBe(false)
    expect(etapaInicial(e)).toBe(1)
  })
  it('todas feitas: a última', () => {
    expect(etapaInicial(montarEtapas([item('a', true), item('b', true)]))).toBe(1)
  })
  it('lista vazia', () => {
    expect(etapaInicial([])).toBe(0)
    expect(etapaAtual([], ['a'])).toBe(0)
  })
})

describe('etapaAtual (escolha por slotId, nunca por número)', () => {
  const base = [item('a', true), item('b'), item('c')]
  it('sem escolha, usa a inicial', () => {
    expect(etapaAtual(montarEtapas(base), undefined)).toBe(1)
  })
  it('mantém a escolha mesmo depois de concluir (não avança sozinho)', () => {
    expect(etapaAtual(montarEtapas(base), ['a'])).toBe(0)
  })
  it('exercício incluído antes não muda a etapa atual', () => {
    expect(etapaAtual(montarEtapas([item('novo'), ...base]), ['c'])).toBe(3)
  })
  it('exercício atual removido: volta para a inicial', () => {
    expect(etapaAtual(montarEtapas([item('a', true), item('b')]), ['c'])).toBe(1)
  })
  it('grupo que perdeu um membro continua sendo a etapa atual', () => {
    expect(etapaAtual(montarEtapas([item('a'), item('c')]), ['b', 'c'])).toBe(1)
  })
})

describe('vizinha e traços', () => {
  it('próxima e anterior não passam das pontas', () => {
    expect(vizinha(0, -1, 3)).toBe(0)
    expect(vizinha(0, 1, 3)).toBe(1)
    expect(vizinha(2, 1, 3)).toBe(2)
  })
  it('atual vence feita; o resto é feita ou falta', () => {
    const e = montarEtapas([item('a', true), item('b', true), item('c')])
    expect(e.map((x, i) => estadoTraco(x, i, 1))).toEqual(['feita', 'atual', 'falta'])
  })
})

describe('parcial e contagem (só OK real)', () => {
  it('parcial: tem OK mas falta; grupo com um feito e outro não é parcial', () => {
    const e = montarEtapas([item('a', false, null, 1), item('b', true, 'Biset|1'), item('c', false, 'Biset|1'), item('d'), item('e', true)])
    expect(e.map(etapaParcial)).toEqual([true, true, false, false])
    expect(e.map((x, i) => estadoTraco(x, i, 2))).toEqual(['parcial', 'parcial', 'atual', 'feita'])
  })
  it('conta etapas inteiras feitas', () => {
    expect(etapasFeitas(montarEtapas([item('a', true), item('b', false, null, 2), item('c', true, 'Biset|1'), item('d', true, 'Biset|1')]))).toBe(2)
  })
})

describe('proximoDaRodada', () => {
  const m = (slot: string, ...ok: boolean[]) => ({ slot, n: ok.length, ok })
  it('um exercício: primeira série sem OK', () => {
    expect(proximoDaRodada([m('a', true, false, false)])).toEqual({ slot: 'a', serie: 1 })
  })
  it('grupo: menor rodada incompleta, na ordem dos membros', () => {
    expect(proximoDaRodada([m('a', true, false), m('b', false, false)])).toEqual({ slot: 'b', serie: 0 })
    expect(proximoDaRodada([m('a', true, false), m('b', true, false)])).toEqual({ slot: 'a', serie: 1 })
  })
  it('séries desiguais não travam', () => {
    expect(proximoDaRodada([m('a', true), m('b', true, false, false)])).toEqual({ slot: 'b', serie: 1 })
  })
  it('tudo feito ou sem séries: nada', () => {
    expect(proximoDaRodada([m('a', true), m('b')])).toBeNull()
  })
  it('OK com buraco (lista esparsa) conta como não feito', () => {
    expect(proximoDaRodada([{ slot: 'a', n: 3, ok: [] }])).toEqual({ slot: 'a', serie: 0 })
  })
})

describe('serieEmDestaque', () => {
  const membros = [{ slot: 'a', n: 3, ok: [true, false, false] }, { slot: 'b', n: 2, ok: [false, false] }]
  it('sem escolha: a da vez', () => {
    expect(serieEmDestaque(membros, null)).toEqual({ slot: 'b', serie: 0 })
  })
  it('a tocada vale até receber OK', () => {
    expect(serieEmDestaque(membros, { slot: 'a', serie: 2 })).toEqual({ slot: 'a', serie: 2 })
    expect(serieEmDestaque(membros, { slot: 'a', serie: 0 })).toEqual({ slot: 'b', serie: 0 })
  })
  it('escolha de outra etapa ou fora das séries é ignorada', () => {
    expect(serieEmDestaque(membros, { slot: 'z', serie: 0 })).toEqual({ slot: 'b', serie: 0 })
    expect(serieEmDestaque(membros, { slot: 'b', serie: 5 })).toEqual({ slot: 'b', serie: 0 })
  })
})

describe('descansoAoConfirmar', () => {
  const m = (slot: string, n: number, ok: boolean[] = [], extra: Partial<MembroDescanso> = {}): MembroDescanso => ({ slot, n, ok, pausaS: 90, ...extra })

  it('um exercício: todas as séries menos a última', () => {
    expect(descansoAoConfirmar([m('a', 3)], { slot: 'a', serie: 0 }, false)).toEqual({ slot: 'a', pausaS: 90 })
    expect(descansoAoConfirmar([m('a', 3, [true, true])], { slot: 'a', serie: 2 }, false)).toBeNull()
  })
  it('grupo: só ao fechar a rodada, com a pausa do último', () => {
    const g = [m('a', 2), m('b', 2, [], { pausaS: 60 })]
    expect(descansoAoConfirmar(g, { slot: 'a', serie: 0 }, false)).toBeNull()
    expect(descansoAoConfirmar([m('a', 2, [true]), g[1]], { slot: 'b', serie: 0 }, false)).toEqual({ slot: 'b', pausaS: 60 })
  })
  it('grupo desigual: quem não tem a rodada não segura; a rodada final não descansa', () => {
    expect(descansoAoConfirmar([m('a', 3, [true]), m('b', 1, [true])], { slot: 'a', serie: 1 }, false)).toEqual({ slot: 'b', pausaS: 90 })
    expect(descansoAoConfirmar([m('a', 3, [true, true]), m('b', 1, [true])], { slot: 'a', serie: 2 }, false)).toBeNull()
  })
  it('sem pausa, drop/rest-pause ou isometria: não descansa', () => {
    expect(descansoAoConfirmar([m('a', 3, [], { pausaS: 0 })], { slot: 'a', serie: 0 }, false)).toBeNull()
    expect(descansoAoConfirmar([m('a', 3, [], { semDescanso: [0] })], { slot: 'a', serie: 0 }, false)).toBeNull()
    expect(descansoAoConfirmar([m('a', 3)], { slot: 'a', serie: 0 }, true)).toBeNull()
  })
})

describe('paraAoDesfazer', () => {
  const inicio = { slot: 'a', serie: 0, descanso: 'a', ciclo: 2 }
  it('só o descanso que aquele toque começou', () => {
    expect(paraAoDesfazer(inicio, { slot: 'a', serie: 0 }, { slot: 'a', ciclo: 2 })).toBe(true)
    expect(paraAoDesfazer(inicio, { slot: 'a', serie: 1 }, { slot: 'a', ciclo: 2 })).toBe(false)
    expect(paraAoDesfazer(inicio, { slot: 'a', serie: 0 }, { slot: 'a', ciclo: 3 })).toBe(false)
    expect(paraAoDesfazer(null, { slot: 'a', serie: 0 }, { slot: 'a', ciclo: 2 })).toBe(false)
  })
})
