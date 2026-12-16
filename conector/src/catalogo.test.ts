// Paridade do catálogo no conector (#263): mesmo catálogo do painel por conta, sem vazar entre contas.
import { describe, expect, it } from 'vitest'
import { mesoPadrao } from '../../src/features/coach/meso/mesoPadrao'
import { mesoParaDoc } from '../../src/lib/conversores'
import { catalogoDaConta, maquinasDoAluno } from './catalogo'
import { aplicarAlteracoes } from './edicao'
import { catalogoExercicios } from './ferramentas'
import { Firestore } from './firestore'
import { prepararPrescricao, type EntradaPrescricao } from './prescricao'
import { paraRest } from './rest'
import { definirAjustes, exercicioPorId } from '../../src/data/catalogo'
import { atributosDoCadastro, deDoc, definirProprios, type DocProprio } from '../../src/lib/catalogoProprio'

const base = 'projects/forca--app/databases/(default)/documents'
function banco(colecoes: Record<string, Record<string, object>>) {
  const buscar = (async (url: string, init: RequestInit = {}) => {
    const campos = (o: object) => (paraRest(o) as { mapValue: { fields: object } }).mapValue.fields
    if (url.endsWith(':batchGet')) return Response.json((JSON.parse(String(init.body)).documents as string[]).map((missing) => ({ missing })))
    if (url.endsWith(':runQuery')) {
      const q = JSON.parse(String(init.body)).structuredQuery
      const f = q.where?.fieldFilter
      const docs = Object.entries(colecoes[q.from[0].collectionId] ?? {}).filter(([, d]) => !f || (d as Record<string, unknown>)[f.field.fieldPath] === f.value.stringValue)
      return Response.json(docs.length ? docs.map(([id, d]) => ({ document: { name: `${base}/${q.from[0].collectionId}/${id}`, fields: campos(d) } })) : [{ readTime: 'x' }])
    }
    const [col, id] = url.split('/documents/')[1].split('/')
    const d = colecoes[col]?.[id]
    return d ? Response.json({ name: `${base}/${col}/${id}`, fields: campos(d), updateTime: '2026-12-01T00:00:00Z' }) : new Response('{}', { status: 404 })
  }) as typeof fetch
  return new Firestore('forca--app', 'tok', buscar)
}

const REF = 'mq-aaaaaaaaaaaaaaaaaaaa'
const proprio = { base: 'Segura Teste', grupo: 'Ombros', equipamento: 'halter', sufixo: true, lateralidade: 'unilateral', modo: ['isometrico'], carga: 'por_lado' }
// Duas contas (cada marca tem o próprio Firebase): o mesmo nome de próprio só existe na conta A.
const contaA = {
  usuarios: { al1: { papel: 'aluno', nome: 'Ana', academiaId: 'a-centro' }, al2: { papel: 'aluno', nome: 'Bia' } },
  exerciciosProprios: { 'p-segura-teste-halter': proprio, 'p-ruim': { base: 3 } },
  ajustesCatalogo: { 'cadeira-extensora-tradicional': { lateralidade: 'unilateral', carga: 'por_lado' } },
  maquinas: {
    'm-1': { nome: 'Extensora Azul', rotuloAluno: 'Extensora', academiaId: 'a-centro', local: 'LOCAL-SECRETO', obs: 'OBS-SECRETA', fabricante: 'MARCA', ref: REF, tipo: 'maquina', unidade: 'kg', incremento: 5, minimo: 5, exercicios: ['cadeira-extensora-tradicional'] },
    'm-2': { nome: 'Leg Press', academiaId: 'a-outra', ref: 'mq-bbbbbbbbbbbbbbbbbbbb', tipo: 'maquina', unidade: 'kg', incremento: 5, exercicios: ['cadeira-extensora-tradicional'] },
  },
}
const contaB = { usuarios: { al1: { papel: 'aluno', nome: 'Ana' } } }

describe('catálogo da conta', () => {
  it('resolve nome atual, nome antigo e id para o nome atual; próprio só na conta dele', async () => {
    const [a, b] = await Promise.all([catalogoDaConta(banco(contaA)), catalogoDaConta(banco(contaB))])
    expect(a.resolver('Agachamento Livre Barra')).toMatchObject({ id: 'agachamento-livre-barra', nome: 'Agachamento Livre Barra' })
    expect(a.resolver('agachamento-livre-barra')?.nome).toBe('Agachamento Livre Barra')
    expect(a.resolver('Segura Teste Halter')).toMatchObject({ id: 'p-segura-teste-halter' })
    expect(a.resolver('p-segura-teste-halter')?.nome).toBe('Segura Teste Halter')
    expect(b.resolver('Segura Teste Halter')).toBeNull()
    expect(a.resolver('Supino da Lua')).toBeNull()
  })
  it('atributos efetivos: ajuste do coach no base e resumo do próprio; documento fora do formato fica de fora', async () => {
    const a = await catalogoDaConta(banco(contaA))
    expect(a.buscar('cadeira extensora')[0]).toMatchObject({ lateralidade: 'unilateral', carga: 'por_lado' })
    expect(a.buscar('segura')).toEqual([expect.objectContaining({ nome: 'Segura Teste Halter', proprio: true, modo: ['isometrico'], unidade: 'tempo' })])
    expect(a.atributos(a.resolver('Segura Teste Halter')!)).toEqual({ doisLados: true, resumo: { equipamento: 'halter', lateralidade: 'unilateral', modo: ['isometrico'], unidade: 'tempo' } })
    expect(a.itens().some((i) => i.id === 'p-ruim')).toBe(false)
  })
  it('mesmos atributos que o painel com a mesma conta carregada', async () => {
    const a = await catalogoDaConta(banco(contaA))
    definirAjustes(contaA.ajustesCatalogo as Parameters<typeof definirAjustes>[0])
    definirProprios([deDoc({ ...(proprio as unknown as DocProprio), id: 'p-segura-teste-halter' })])
    try {
      const painel = exercicioPorId('cadeira-extensora-tradicional')!
      expect(a.resolver('cadeira-extensora-tradicional')?.base).toMatchObject({ lateralidade: painel.lateralidade, carga: painel.carga, equipamento: painel.equipamento })
      expect(a.atributos(a.resolver('Segura Teste Halter')!)).toEqual(atributosDoCadastro('Segura Teste Halter'))
    } finally {
      definirAjustes({})
      definirProprios([])
    }
  })
  it('chamadas alternadas e concorrentes não misturam contas', async () => {
    const r = await Promise.all([0, 1, 2, 3].map((i) => catalogoExercicios(banco(i % 2 ? contaB : contaA), { busca: 'Segura' })))
    expect(r.map((x) => ('itens' in x ? x.itens!.length : -1))).toEqual([1, 0, 1, 0])
  })
})

describe('catalogo_exercicios', () => {
  it('sem parâmetros mantém o formato agrupado e inclui o próprio no grupo dele', async () => {
    const c = await catalogoExercicios(banco(contaA))
    expect(c.grupos?.[0].exercicios).toContain('Agachamento Livre Barra')
    expect(c.grupos?.find((g) => g.grupo === 'Ombros')?.exercicios).toContain('Segura Teste Halter')
    expect(c.metodos).toContain('Rest-pause')
  })
  it('com alunoId: só máquinas da academia do aluno, só ref e rótulo', async () => {
    const c = await catalogoExercicios(banco(contaA), { busca: 'cadeira-extensora-tradicional', alunoId: 'al1' })
    const item = 'itens' in c ? c.itens!.find((i) => i.id === 'cadeira-extensora-tradicional') : undefined
    expect(item).toMatchObject({ maquinas: [{ ref: REF, nome: 'Extensora' }] })
    expect(JSON.stringify(c)).not.toMatch(/SECRET|MARCA|a-centro|m-1|mq-bbbb/)
    const semAcademia = await catalogoExercicios(banco(contaA), { busca: 'cadeira-extensora-tradicional', alunoId: 'al2' })
    expect('itens' in semAcademia && semAcademia.itens![0]).toMatchObject({ maquinas: [] })
  })
})

describe('edição pelo catálogo da conta', () => {
  const m = () => ({ ...mesoPadrao(), inicio: '2026-12-01' })
  it('adicionar aceita id e próprio, grava o nome atual e o resumo do cadastro', async () => {
    const catalogo = await catalogoDaConta(banco(contaA))
    const r = aplicarAlteracoes(m(), [{ tipo: 'adicionar', treino: 1, nome: 'p-segura-teste-halter' }, { tipo: 'adicionar', treino: 1, nome: 'agachamento-livre-barra' }], { catalogo })
    const novos = r.divisao[0].slice(-2)
    expect(novos[0]).toMatchObject({ nome: 'Segura Teste Halter', doisLados: true, resumo: { modo: ['isometrico'] } })
    expect(novos[1]).toMatchObject({ nome: 'Agachamento Livre Barra' })
    expect(novos[1]).not.toHaveProperty('resumo')
  })
  it('próprio de outra conta é recusado', async () => {
    const catalogo = await catalogoDaConta(banco(contaB))
    expect(() => aplicarAlteracoes(m(), [{ tipo: 'adicionar', treino: 1, nome: 'Segura Teste Halter' }], { catalogo })).toThrow('catálogo')
  })
  it('máquina só por escolha explícita da academia do aluno; trocar o exercício não herda máquina, lados nem resumo', async () => {
    const fs = banco(contaA)
    const [catalogo, maquinas] = await Promise.all([catalogoDaConta(fs), maquinasDoAluno(fs, 'al1')])
    const meso = m()
    meso.divisao[0] = [{ slotId: 'ext', nome: 'Cadeira Extensora Tradicional' }]
    const com = aplicarAlteracoes(meso, [{ tipo: 'maquina', slotId: 'ext', ref: REF }], { catalogo, maquinas })
    expect(com.divisao[0][0].maquina).toMatchObject({ ref: REF, nome: 'Extensora', unidade: 'kg' })
    expect(JSON.stringify(com.divisao[0][0].maquina)).not.toMatch(/SECRET|MARCA|a-centro/)
    expect(() => aplicarAlteracoes(meso, [{ tipo: 'maquina', slotId: 'ext', ref: 'mq-bbbbbbbbbbbbbbbbbbbb' }], { catalogo, maquinas })).toThrow('Máquina não disponível')
    const proprioComLados = { ...com, divisao: [[{ ...com.divisao[0][0], doisLados: true, resumo: { equipamento: 'halter' as const, lateralidade: 'unilateral' as const, modo: [], unidade: 'reps' as const } }], ...com.divisao.slice(1)] }
    const trocado = aplicarAlteracoes(proprioComLados, [{ tipo: 'substituir', slotId: 'ext', nome: 'Leg Press 45' }], { catalogo, maquinas })
    expect(trocado.divisao[0][0]).not.toHaveProperty('maquina')
    expect(trocado.divisao[0][0]).not.toHaveProperty('doisLados')
    expect(trocado.divisao[0][0]).not.toHaveProperty('resumo')
    const sem = aplicarAlteracoes(com, [{ tipo: 'maquina', slotId: 'ext', ref: null }], { catalogo, maquinas })
    expect(sem.divisao[0][0]).not.toHaveProperty('maquina')
  })
})

describe('preparar_treino com o catálogo da conta', () => {
  const doc = (divisao: { slotId: string; nome: string }[][]) => ({ ...mesoParaDoc({ ...mesoPadrao(), inicio: '2027-01-04', divisao }), alunoId: 'al1', nome: 'Ciclo' })
  it('meso inteiro: exercício novo pelo nome antigo ou id vira o nome atual; máquina enviada no pedido é descartada', async () => {
    const fs = banco(contaA)
    const meso = { ...mesoPadrao(), inicio: '2027-01-04' }
    meso.divisao[0] = [{ slotId: 'n1', nome: 'p-segura-teste-halter', maquina: { ref: REF, nome: 'Falsa', tipo: 'maquina', unidade: 'kg', incremento: 5 } }]
    const p = await prepararPrescricao(fs, { acao: 'criar', alunoId: 'al1', meso, objetivo: 'teste' } as EntradaPrescricao, Date.parse('2026-12-16T12:00:00Z'))
    const slot = (p.dados.divisao as Record<string, { nome: string; maquina?: unknown; resumo?: unknown }[]>)
    const primeiro = Object.values(slot)[0][0]
    expect(primeiro).toMatchObject({ nome: 'Segura Teste Halter', resumo: { unidade: 'tempo' } })
    expect(primeiro).not.toHaveProperty('maquina')
  })
  it('edição por alterações escolhe a máquina na academia do aluno; nada é gravado antes da confirmação', async () => {
    const dados = { ...contaA, mesos: { ciclo: doc([[{ slotId: 'ext', nome: 'Cadeira Extensora Tradicional' }], ...mesoPadrao().divisao.slice(1)]) } }
    const fs = banco(dados)
    const p = await prepararPrescricao(fs, { acao: 'editar', alunoId: 'al1', mesoId: 'ciclo', alteracoes: [{ tipo: 'maquina', slotId: 'ext', ref: REF }], objetivo: 'teste' } as EntradaPrescricao, Date.parse('2026-12-16T12:00:00Z'))
    expect(JSON.stringify(p.dados)).toContain(REF)
    expect(JSON.stringify(p)).not.toMatch(/SECRET|MARCA/)
  })
})
