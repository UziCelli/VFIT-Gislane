import { describe, expect, it } from 'vitest'
import { alunosComApp, assinaturaMarca, cardEvidente, filtrar, montarFeedback, podeConvidar, porSemana, resumoNotas, textoDepoimento, textoParaCopiar, type Entrada } from './feedback'

const base: Entrada = { nota: 5, assunto: 'app', texto: '', anonimo: false, depoimento: false }

describe('montarFeedback', () => {
  it('anônimo não leva alunoId', () => {
    expect(montarFeedback({ ...base, anonimo: true }, 'u1')).toEqual({ nota: 5, assunto: 'app' })
  })
  it('com nome leva alunoId e não tem campo undefined', () => {
    const f = montarFeedback(base, 'u1')
    expect(f).toEqual({ nota: 5, assunto: 'app', alunoId: 'u1' })
    expect(Object.values(f).some((v) => v === undefined)).toBe(false)
  })
  it('apara e corta o texto em 1000', () => {
    expect(montarFeedback({ ...base, texto: '  oi  ' }, 'u1').texto).toBe('oi')
    expect(montarFeedback({ ...base, texto: 'x'.repeat(1500) }, 'u1').texto).toHaveLength(1000)
  })
  it('tipo só se vier', () => {
    expect(montarFeedback({ ...base, tipo: 'elogio' }, 'u1').tipo).toBe('elogio')
  })
  it('depoimento só se pode: nome, nota 5 e texto', () => {
    const ok = { ...base, texto: 'ótimo', depoimento: true }
    expect(montarFeedback(ok, 'u1').depoimento).toBe(true)
    expect(montarFeedback({ ...ok, anonimo: true }, 'u1').depoimento).toBeUndefined()
    expect(montarFeedback({ ...ok, nota: 4 }, 'u1').depoimento).toBeUndefined()
    expect(montarFeedback({ ...ok, texto: '  ' }, 'u1').depoimento).toBeUndefined()
  })
})

describe('podeConvidar', () => {
  const DIA = 86_400_000
  it('nunca convidado: pode', () => expect(podeConvidar(1e12, null)).toBe(true))
  it('6 dias: não; 7 dias: sim', () => {
    expect(podeConvidar(1e12, 1e12 - 6 * DIA)).toBe(false)
    expect(podeConvidar(1e12, 1e12 - 7 * DIA)).toBe(true)
  })
})

describe('cardEvidente', () => {
  const DIA = 86_400_000
  it('nunca respondeu: card grande', () => expect(cardEvidente(1e12, null)).toBe(true))
  it('respondeu há 29 dias: faixa pequena; há 30: card grande de novo', () => {
    expect(cardEvidente(1e12, 1e12 - 29 * DIA)).toBe(false)
    expect(cardEvidente(1e12, 1e12 - 30 * DIA)).toBe(true)
  })
})

describe('resumoNotas', () => {
  it('vazio: média 0', () => expect(resumoNotas([])).toMatchObject({ media: 0, total: 0 }))
  it('conta por nota e tira a média', () => {
    const r = resumoNotas([{ nota: 5 }, { nota: 5 }, { nota: 2 }])
    expect(r.total).toBe(3)
    expect(r.porNota[5]).toBe(2)
    expect(r.porNota[2]).toBe(1)
    expect(r.media).toBeCloseTo(4)
  })
})

describe('filtrar', () => {
  const l = [
    { id: 1, tipo: 'sugestao' as const, lido: true },
    { id: 2, tipo: 'critica' as const },
    { id: 3, tipo: 'problema' as const, lido: false },
    { id: 4, tipo: 'elogio' as const, depoimento: true as const },
  ]
  const ids = (f: Parameters<typeof filtrar>[1]) => filtrar(l, f).map((x) => x.id)
  it('todos', () => expect(ids('todos')).toEqual([1, 2, 3, 4]))
  it('novos (não lidos)', () => expect(ids('novos')).toEqual([2, 3, 4]))
  it('sugestões', () => expect(ids('sugestoes')).toEqual([1]))
  it('críticas inclui problemas', () => expect(ids('criticas')).toEqual([2, 3]))
  it('depoimentos', () => expect(ids('depoimentos')).toEqual([4]))
})

describe('depoimento pronto', () => {
  it('assinatura da marca', () => {
    expect(assinaturaMarca('do Studio Alfa')).toBe('treina com o Studio Alfa')
    expect(assinaturaMarca('da Gislane')).toBe('treina com a Gislane')
  })
  it('texto com primeiro nome', () => {
    expect(textoDepoimento(' Amei ', 'Maria Souza', 'da Gislane')).toBe('“Amei” — Maria, treina com a Gislane')
  })
})

describe('copiar feedback', () => {
  it('entre aspas, com nota, assunto e tipo, sem o nome do aluno', () => {
    expect(textoParaCopiar({ nota: 3, assunto: 'treinos', tipo: 'critica', texto: ' Treino B longo. ' })).toBe('Feedback de aluno (3/5 · Meus treinos · Crítica):\n"Treino B longo."')
  })
  it('sem tipo', () => {
    expect(textoParaCopiar({ nota: 5, assunto: 'app', texto: 'Amei' })).toBe('Feedback de aluno (5/5 · O app):\n"Amei"')
  })
})

describe('alunosComApp', () => {
  it('só aluno ativo e com app', () => {
    const lista = [{ id: 'a', status: 'ativo' }, { id: 'b', status: 'ativo', presencial: true }, { id: 'c', status: 'bloqueado' }, { id: 'd', status: 'arquivado' }]
    expect(alunosComApp(lista).map((a) => a.id)).toEqual(['a'])
  })
})

describe('porSemana', () => {
  const DIA = 86_400_000
  const agora = 1e12
  const em = (diasAtras: number) => ({ em: new Date(agora - diasAtras * DIA) })
  it('conta em blocos de 7 dias, do mais recente para o mais antigo', () => {
    expect(porSemana([em(0), em(6), em(7), em(13), em(14), em(20)], agora, 3)).toEqual([2, 2, 2])
  })
  it('ignora o que passa de n blocos e quem não tem data', () => {
    expect(porSemana([em(21), em(100), { em: null }], agora, 3)).toEqual([0, 0, 0])
  })
  it('hora do servidor um pouco à frente do relógio conta como agora', () => {
    expect(porSemana([{ em: new Date(agora + 5000) }], agora, 2)).toEqual([1, 0])
  })
})
