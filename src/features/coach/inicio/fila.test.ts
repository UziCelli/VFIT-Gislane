import { describe, expect, it } from 'vitest'
import { estadoFontes, filtrarFila, marcadasIsoladas, montarFila, visiveisDaFila, type EntradaFila } from './fila'

const aluno = (id: string, extra: Partial<EntradaFila['alunos'][number]> = {}) => ({ id, nome: id, status: 'ativo', ...extra })
const base = (e: Partial<EntradaFila>): EntradaFila => ({ alunos: [], planos: [], pausados: [], anamnesesNovas: [], anamnesesPendentes: [], semCiclo: [], acabando: [], pixAtivo: true, ...e })

describe('fila "O que fazer agora"', () => {
  it('ordena segurança → sem plano → ciclo acabando → Pix', () => {
    const f = montarFila(base({
      alunos: [aluno('Ana', { pagamentoInformadoEm: 1 }), aluno('Bia'), aluno('Caio'), aluno('Davi')],
      acabando: [{ alunoId: 'Bia', dias: 3, texto: 'Ciclo termina em 3 dias' }],
      semCiclo: ['Caio'],
      anamnesesPendentes: [{ alunoId: 'Davi', motivo: 'primeira' }],
    }))
    expect(f.map((l) => [l.nome, l.acoes[0].texto])).toEqual([
      ['Davi', 'Falta anamnese'], ['Caio', 'Sem treino ativo'], ['Bia', 'Ciclo termina em 3 dias'], ['Ana', 'Pix informado'],
    ])
  })
  it('agrupa por aluno, sem repetir, com a ação mais urgente primeiro e link para ela', () => {
    const f = montarFila(base({ alunos: [aluno('Ana')], semCiclo: ['Ana', 'Ana'], pausados: ['Ana'] }))
    expect(f).toHaveLength(1)
    expect(f[0].acoes.map((a) => a.texto)).toEqual(['Pausado por saúde', 'Sem treino ativo'])
    expect(f[0].acoes[0].href).toBe('#/aluno/Ana/anamnese')
  })
  it('falta anamnese vem antes de anamnese nova sem atenção', () => {
    const f = montarFila(base({ alunos: [aluno('Ana'), aluno('Bia')], anamnesesNovas: [{ alunoId: 'Ana', atencao: false }], anamnesesPendentes: [{ alunoId: 'Bia', motivo: 'primeira' }] }))
    expect(f.map((l) => l.nome)).toEqual(['Bia', 'Ana'])
  })
  it('ciclo vencido vem antes do que ainda vai vencer; anamnese com atenção antes da comum', () => {
    const f = montarFila(base({
      alunos: [aluno('Ana'), aluno('Bia'), aluno('Caio'), aluno('Davi')],
      acabando: [{ alunoId: 'Ana', dias: 5, texto: 'a' }, { alunoId: 'Bia', dias: -2, texto: 'b' }],
      anamnesesNovas: [{ alunoId: 'Caio', atencao: false }, { alunoId: 'Davi', atencao: true }],
    }))
    expect(f.map((l) => l.nome)).toEqual(['Davi', 'Caio', 'Bia', 'Ana'])
  })
  it('ignora quem não está ativo, Pix de presencial e Pix desligado', () => {
    const alunos = [aluno('Ana', { status: 'arquivado' }), aluno('Bia', { presencial: true, pagamentoInformadoEm: 1 }), aluno('Caio', { pagamentoInformadoEm: 1 })]
    expect(montarFila(base({ alunos, semCiclo: ['Ana'] })).map((l) => l.nome)).toEqual(['Caio'])
    expect(montarFila(base({ alunos, pixAtivo: false }))).toEqual([])
  })
  it('filtra Presencial e Online', () => {
    const f = montarFila(base({ alunos: [aluno('Ana', { presencial: true }), aluno('Bia')], semCiclo: ['Ana', 'Bia'] }))
    expect(filtrarFila(f, 'presencial').map((l) => l.nome)).toEqual(['Ana'])
    expect(filtrarFila(f, 'online').map((l) => l.nome)).toEqual(['Bia'])
    expect(filtrarFila(f, 'todos')).toHaveLength(2)
  })
  it('aluno do app com plano mensal conta como presencial', () => {
    const f = montarFila(base({ alunos: [aluno('Ana', { planoId: 'm' }), aluno('Bia', { planoId: 'o' })], planos: [{ id: 'm', tipo: 'mensal' }, { id: 'o', tipo: 'online' }], semCiclo: ['Ana', 'Bia'] }))
    expect(filtrarFila(f, 'presencial').map((l) => l.nome)).toEqual(['Ana'])
    expect(filtrarFila(f, 'online').map((l) => l.nome)).toEqual(['Bia'])
  })
  it('consultoria híbrida tem filtro próprio', () => {
    const f = montarFila(base({ alunos: [aluno('Ana', { planoId: 'h' }), aluno('Bia', { planoId: 'o' })], planos: [{ id: 'h', tipo: 'hibrida' }, { id: 'o', tipo: 'online' }], semCiclo: ['Ana', 'Bia'] }))
    expect(filtrarFila(f, 'hibrida').map((l) => l.nome)).toEqual(['Ana'])
    expect(filtrarFila(f, 'online').map((l) => l.nome)).toEqual(['Bia'])
    expect(filtrarFila(f, 'presencial')).toEqual([])
  })
})

describe('avaliação na fila', () => {
  const base = {
    alunos: ['ana', 'bia', 'caio'].map((id) => ({ id, nome: id, status: 'ativo' })),
    planos: [], pausados: [], anamnesesNovas: [], anamnesesPendentes: [], semCiclo: [], acabando: [], pixAtivo: false,
  }
  const av = (alunoId: string, nivel: 'urgente' | 'atrasada' | 'proxima') => ({ alunoId, nivel, texto: '16 semanas sem avaliar' })
  it('entra com o verbo Avaliar, urgente antes de atrasada e de em breve', () => {
    const f = montarFila({ ...base, avaliacoes: [av('ana', 'proxima'), av('bia', 'atrasada'), av('caio', 'urgente')] })
    expect(f.map((l) => l.alunoId)).toEqual(['caio', 'bia', 'ana'])
    expect(f[0].acoes[0]).toMatchObject({ rotulo: 'Avaliar', avaliacao: 'urgente', texto: '16 semanas sem avaliar', href: '#/aluno/caio/avaliacoes' })
  })
  it('não toma o lugar do ciclo acabando e não duplica a linha do aluno', () => {
    const f = montarFila({ ...base, acabando: [{ alunoId: 'ana', dias: 3, texto: 'Ciclo acaba em 3 dias' }], avaliacoes: [av('ana', 'urgente')] })
    expect(f).toHaveLength(1)
    expect(f[0].acoes.map((a) => a.rotulo)).toEqual(['Montar próximo', 'Avaliar'])
  })
  it('aluno com ação leva a própria data (a mais próxima), sem criar linha', () => {
    const marcadas = [{ id: 'a2', alunoId: 'ana', em: 20 }, { id: 'a1', alunoId: 'ana', em: 10 }, { id: 'b1', alunoId: 'bia', em: 5 }]
    const f = montarFila({ ...base, semCiclo: ['ana'], marcadas })
    expect(f).toHaveLength(1)
    expect(f[0].marcada).toBe(10)
  })
})

describe('seção "Avaliações marcadas"', () => {
  const e: EntradaFila = {
    alunos: [aluno('Ana'), aluno('Bia'), aluno('Caio', { presencial: true }), aluno('Davi', { status: 'arquivado' })],
    planos: [], pausados: [], anamnesesNovas: [], anamnesesPendentes: [], semCiclo: ['Ana'], acabando: [], pixAtivo: false,
    marcadas: [
      { id: 'bia-2', alunoId: 'Bia', em: 40 }, { id: 'bia-1', alunoId: 'Bia', em: 30 }, { id: 'bia-1', alunoId: 'Bia', em: 30 },
      { id: 'caio-1', alunoId: 'Caio', em: 20 }, { id: 'ana-1', alunoId: 'Ana', em: 10 }, { id: 'davi-1', alunoId: 'Davi', em: 1 },
    ],
  }
  const fila = montarFila(e)
  it('só quem não tem ação, em ordem de data, um por aluno e sem arquivado', () => {
    expect(marcadasIsoladas(e, fila).map((m) => m.id)).toEqual(['caio-1', 'bia-1'])
  })
  it('não entra na contagem de pendências', () => {
    expect(fila.map((l) => l.alunoId)).toEqual(['Ana'])
  })
  it('filtra pela mesma modalidade', () => {
    expect(filtrarFila(marcadasIsoladas(e, fila), 'presencial').map((m) => m.alunoId)).toEqual(['Caio'])
  })
  it('mostra no máximo 3 alunos no conjunto, ações primeiro; "Ver todas" abre os dois', () => {
    const l = ['a', 'b']
    const m = ['c', 'd']
    expect(visiveisDaFila(l, m, false)).toEqual({ linhas: ['a', 'b'], marcadas: ['c'] })
    expect(visiveisDaFila(['a', 'b', 'x', 'y'], m, false)).toEqual({ linhas: ['a', 'b', 'x'], marcadas: [] })
    expect(visiveisDaFila(l, m, true)).toEqual({ linhas: l, marcadas: m })
  })
})

describe('estado das fontes', () => {
  const ok = { carregando: false, erro: null, cache: false }
  it('só é "ok" com tudo lido e confirmado pelo servidor', () => {
    expect(estadoFontes([ok, ok])).toBe('ok')
    expect(estadoFontes([ok, { ...ok, cache: true }])).toBe('conferindo')
    expect(estadoFontes([ok, { ...ok, erro: new Error('x') }])).toBe('conferindo')
    expect(estadoFontes([{ ...ok, cache: true }, { ...ok, carregando: true }])).toBe('carregando')
  })
})
