import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { EQUIPAMENTOS } from '../data/catalogo'
import { buscarExercicios } from './busca'
import { doisLados } from './lados'
import { atributosDoCadastro, cargaPadrao, deDoc, definirProprios, idDoProprio, proprioPorNome, resumoDoProprio, validarProprio, type DadosProprio } from './catalogoProprio'
import { isometrico, prescreverSessao, trocarExercicio, adicionarExercicio, type Meso } from '../engine'
import { resumoSlotSchema } from './prescricaoSchema'
import { pilulasDo } from './pilulas'

const d = (extra: Partial<DadosProprio> = {}): DadosProprio => ({
  base: 'Remada Pronada Unilateral', grupo: 'Dorsais', equipamento: 'maquina_articulada', sufixo: true,
  lateralidade: 'unilateral', modo: [], carga: 'total', ...extra,
})
const salvar = (x: DadosProprio) => {
  const r = validarProprio(x, [], 'Gislane')
  if ('erro' in r) throw new Error(r.erro)
  return deDoc({ ...r.dados, id: r.id })
}
afterEach(() => definirProprios([]))

describe('validarProprio', () => {
  it('gera o nome com o equipamento no fim e um id estável', () => {
    const r = validarProprio(d({ base: '  Remada   Pronada Unilateral ' }), [], 'Gislane')
    expect(r).toMatchObject({ nome: 'Remada Pronada Unilateral Articulada', id: 'p-remada-pronada-unilateral-articulada' })
  })
  it('máquina com nome próprio não repete o equipamento', () => {
    expect(validarProprio(d({ base: 'Remada Hammer Iso', sufixo: false }), [], 'x')).toMatchObject({ nome: 'Remada Hammer Iso' })
  })
  it('Halter e Halteres são exercícios diferentes', () => {
    const um = validarProprio(d({ base: 'Remada Serrote Apoiada', equipamento: 'halter' }), [], 'x')
    const dois = validarProprio(d({ base: 'Remada Serrote Apoiada', equipamento: 'halteres' }), [], 'x')
    expect(um).toMatchObject({ nome: 'Remada Serrote Apoiada Halter' })
    expect(dois).toMatchObject({ nome: 'Remada Serrote Apoiada Halteres' })
  })
  it('recusa duplicata do catálogo pelo nome novo e pelo antigo, sem ligar para acento e caixa', () => {
    expect(validarProprio(d({ base: 'supino reto', equipamento: 'barra' }), [], 'x')).toMatchObject({ erro: expect.stringContaining('Já existe') })
    expect(validarProprio(d({ base: 'Rosca Direta', equipamento: 'polia' }), [], 'x')).toMatchObject({ erro: expect.stringContaining('Já existe') })
  })
  it('recusa duplicata do que o coach já cadastrou', () => {
    const ja = salvar(d())
    expect(validarProprio(d({ base: 'REMADA PRONADA UNILATERAL' }), [ja], 'x')).toMatchObject({ erro: expect.stringContaining('já cadastrou') })
  })
  it('recusa nome que só muda a pontuação (mesmo id)', () => {
    const ja = salvar(d({ base: 'Remada (Hammer)', lateralidade: 'bilateral' }))
    expect(validarProprio(d({ base: 'Remada Hammer', lateralidade: 'bilateral' }), [ja], 'x')).toMatchObject({ erro: expect.stringContaining('já cadastrou') })
  })
  it('recusa movimento curto/longo, grupo e equipamento fora da lista; modo fora da lista sai', () => {
    expect(validarProprio(d({ base: 'ab' }), [], 'x')).toHaveProperty('erro')
    expect(validarProprio(d({ base: 'x'.repeat(61) }), [], 'x')).toHaveProperty('erro')
    expect(validarProprio(d({ grupo: 'Pernas' }), [], 'x')).toHaveProperty('erro')
    expect(validarProprio(d({ equipamento: 'maquina' as never }), [], 'x')).toHaveProperty('erro')
    expect(validarProprio(d({ modo: ['concentrico' as never, 'excentrico'] }), [], 'x')).toMatchObject({ dados: { modo: ['excentrico'] } })
  })
  it('isométrico ou excêntrico, um só; repetido conta uma vez (#257)', () => {
    expect(validarProprio(d({ modo: ['isometrico'] }), [], 'x')).toMatchObject({ dados: { modo: ['isometrico'] } })
    expect(validarProprio(d({ modo: ['excentrico', 'excentrico'] }), [], 'x')).toMatchObject({ dados: { modo: ['excentrico'] } })
    expect(validarProprio(d({ modo: ['isometrico', 'excentrico'] }), [], 'x')).toMatchObject({ erro: expect.stringContaining('não os dois') })
    // Doc antigo ou torto: lê no máximo um modo válido.
    expect(deDoc({ ...d({ modo: ['excentrico', 'isometrico', 'x' as never] }), id: 'p-x' }).modo).toEqual(['excentrico'])
  })
  it('carga padrão: halteres por lado, peso do corpo corporal, o resto total', () => {
    expect([cargaPadrao('halteres'), cargaPadrao('peso_do_corpo'), cargaPadrao('halter'), cargaPadrao('maquina_articulada')]).toEqual(['por_lado', 'corporal', 'total', 'total'])
  })
  it('id sempre no formato da regra do Firestore', () => {
    expect(idDoProprio('Elevação ÚNICA (teste) #2')).toMatch(/^p-[a-z0-9-]{1,78}$/)
    expect(idDoProprio('x'.repeat(200)).length).toBeLessThanOrEqual(80)
  })
})

describe('lista carregada: busca e pílulas', () => {
  it('cadastrado aparece na busca (marcado) e ganha pílulas; antes de carregar, não', () => {
    const p = salvar(d({ modo: ['excentrico'] }))
    expect(buscarExercicios('pronada unilateral articulada').filter((x) => x.nome === p.nome)).toEqual([])
    expect(pilulasDo(p.nome)).toEqual([])
    definirProprios([p])
    expect(buscarExercicios('pronada unilateral articulada').filter((x) => x.nome === p.nome)).toEqual([{ nome: p.nome, grupo: 'Dorsais', proprio: true }])
    expect(pilulasDo('remada pronada unilateral articulada').map((x) => x.id)).toEqual(['maquina_articulada', 'unilateral', 'excentrico'])
    expect(proprioPorNome(' Remada Pronada Unilateral Articulada ')).toBe(p)
  })
  it('o catálogo base vem antes do cadastrado no empate', () => {
    definirProprios([salvar(d({ base: 'Supino Reto Pegada Fechada Pausado', equipamento: 'barra', grupo: 'Peitorais', lateralidade: 'bilateral' }))])
    const r = buscarExercicios('supino reto', 50)
    expect(r[0].proprio).toBeUndefined()
    expect(r.some((x) => x.proprio)).toBe(true)
  })
})

describe('atributosDoCadastro', () => {
  it('cadastrado entra no slot com lados explícitos e resumo (o aluno não lê o cadastro); o resto não muda', () => {
    const p = salvar(d({ base: 'Supino Inclinado Pegada Neutra', grupo: 'Peitorais', equipamento: 'halteres', lateralidade: 'bilateral', carga: 'por_lado' }))
    expect(atributosDoCadastro(p.nome)).toEqual({}) // lista ainda não carregada
    definirProprios([p, salvar(d())])
    expect(atributosDoCadastro(p.nome)).toEqual({ doisLados: true, resumo: { equipamento: 'halteres', lateralidade: 'bilateral', modo: [], unidade: 'reps' } })
    expect(doisLados({ nome: p.nome, ...atributosDoCadastro(p.nome) })).toBe(true)
    // Cadastrado com carga total: lados explícitos em false.
    expect(atributosDoCadastro('Remada Pronada Unilateral Articulada')).toMatchObject({ doisLados: false, resumo: { lateralidade: 'unilateral' } })
    expect(atributosDoCadastro('Supino Reto Halteres')).toEqual({}) // catálogo base: padrão do catálogo, como antes
    expect(atributosDoCadastro('Texto livre')).toEqual({})
  })
  it('resumo só com atributos públicos e válido no contrato do slot', () => {
    const r = resumoDoProprio(salvar(d({ modo: ['isometrico'] })))
    expect(Object.keys(r).sort()).toEqual(['equipamento', 'lateralidade', 'modo', 'unidade'])
    expect(r.unidade).toBe('tempo')
    expect(resumoSlotSchema.safeParse(r).success).toBe(true)
    expect(resumoSlotSchema.safeParse({ ...r, unidade: 'reps' }).success).toBe(false)
    expect(resumoSlotSchema.safeParse({ ...r, grupo: 'Dorsais' }).success).toBe(false)
  })
})

describe('isometria pelo atributo (#257)', () => {
  const prancha = () => salvar(d({ base: 'Prancha Alta com Toque', grupo: 'Abdome e Lombar', equipamento: 'peso_do_corpo', lateralidade: 'bilateral', modo: ['isometrico'], carga: 'corporal' }))
  it('isométrico cadastrado vira segundos sem depender do nome; o nome sozinho não muda nada', () => {
    const p = prancha()
    definirProprios([p])
    const slot = { slotId: 'x', nome: p.nome, ...atributosDoCadastro(p.nome) }
    expect(isometrico(slot)).toBe(true)
    expect(isometrico({ nome: p.nome })).toBe(false) // ficha sem resumo: não infere pelo texto
    expect(isometrico({ nome: 'Remada Isométrica Inventada', resumo: { equipamento: 'polia', lateralidade: 'bilateral', modo: [], unidade: 'reps' } })).toBe(false)
    const m: Meso = { frequencia: 1, semanas: 1, inicio: '2026-11-13', pausaS: 60, divisao: [[slot]], progressao: { principais: [[8, 8, 8]], auxiliares: [[8, 8, 8]] }, metodos: [] }
    expect(prescreverSessao(m, 1, 1)!.exercicios[0].reps).toEqual([30, 30, 30])
  })
  it('catálogo base vence o resumo; dinâmicos seguem em reps', () => {
    const resumo = { equipamento: 'barra', lateralidade: 'bilateral', modo: ['isometrico'], unidade: 'tempo' } as const
    expect(isometrico({ nome: 'Supino Reto Barra', resumo: { ...resumo, modo: [...resumo.modo] } })).toBe(false)
    expect(isometrico({ nome: 'Prancha Frontal Isométrica (cotovelos)' })).toBe(true)
  })
  it('presencial: troca nos dois sentidos leva o resumo novo e solta o antigo', () => {
    const p = prancha()
    definirProprios([p])
    const s = { semana: 1, treino: 1, metodos: [], exercicios: [{ slotId: 'a', nome: 'Supino Reto Barra', maquina: { ref: 'mq-aaaaaaaaaaaaaaaaaaaa', nome: 'A', tipo: 'maquina', unidade: 'kg' } as never }] }
    const ida = trocarExercicio(s, 1, p.nome, 'b', atributosDoCadastro(p.nome))
    expect(ida.exercicios[0]).toMatchObject({ slotId: 'b', nome: p.nome, doisLados: false, resumo: { unidade: 'tempo' } })
    expect(ida.exercicios[0]).not.toHaveProperty('maquina')
    expect(isometrico(ida.exercicios[0])).toBe(true)
    const volta = trocarExercicio(ida, 1, 'Remada Baixa com Triângulo', 'c', atributosDoCadastro('Remada Baixa com Triângulo'))
    expect(volta.exercicios[0]).not.toHaveProperty('resumo')
    expect(volta.exercicios[0]).not.toHaveProperty('doisLados') // lados do próprio não passam para o base
    expect(doisLados(trocarExercicio(ida, 1, 'Supino Reto Halteres', 'e').exercicios[0])).toBe(true) // padrão do catálogo: por lado
    expect(isometrico(volta.exercicios[0])).toBe(false)
    expect(adicionarExercicio(s, p.nome, 'd', atributosDoCadastro(p.nome)).exercicios[1]).toMatchObject({ resumo: { modo: ['isometrico'] } })
  })
})

describe('regra do Firestore', () => {
  it('lista de equipamentos igual à do catálogo', () => {
    const regras = readFileSync('firestore.rules', 'utf8')
    const bloco = regras.slice(regras.indexOf('match /exerciciosProprios/'), regras.indexOf('match /midias/'))
    const lista = bloco.match(/equipamento in \[([^\]]+)\]/)![1].match(/'([a-z_]+)'/g)!.map((s) => s.slice(1, -1))
    expect(lista.sort()).toEqual(Object.keys(EQUIPAMENTOS).sort())
  })
})
