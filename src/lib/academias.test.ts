import { describe, expect, it } from 'vitest'
import { mesoPadrao } from '../features/coach/meso/mesoPadrao'
import type { Meso } from '../engine/tipos'
import { academiasDosLocais, candidatosAoVinculo, contarVinculos, juntarResumos, locaisSemAcademia, maquinaUnica, planoDeMaquinas, possiveisDuplicatas, rotuloAcademia, validarAcademia, vinculosAluno } from './academias'
import { paraSlot, validarMaquina, type EntradaMaquina, type Maquina } from './maquinas'

const EXT = 'Cadeira Extensora Tradicional'
const LEG = 'Leg Press 45'
const SUP = 'Supino Reto Barra'
const maq = (id: string, academiaId: string | undefined, exercicios: string[], extra: Partial<Maquina> = {}): Maquina => ({
  id, ref: `mq-${id.padEnd(20, 'x')}`, nome: `Máq ${id}`, local: academiaId ?? 'Condomínio', academiaId, tipo: 'maquina', unidade: 'nivel', niveis: 10, porLado: false, exercicios, ...extra,
}) as Maquina
const A = 'a-centro'
const B = 'a-bairro'
const EXT_A = maq('exta', A, ['cadeira-extensora-tradicional'])
const EXT_B = maq('extb', B, ['cadeira-extensora-tradicional'])
const LEG_A1 = maq('lega1', A, ['leg-press-45'])
const LEG_A2 = maq('lega2', A, ['leg-press-45'])
const SUP_B = maq('supb', B, ['supino-reto-barra'])
const todas = [EXT_A, EXT_B, LEG_A1, LEG_A2, SUP_B]

const meso = (): Meso => ({
  ...mesoPadrao(),
  divisao: [
    [{ slotId: 's1', nome: EXT, maquina: paraSlot(EXT_B)! }, { slotId: 's2', nome: LEG }, { slotId: 's3', nome: SUP, maquina: paraSlot(SUP_B)! }, { slotId: 's4', nome: 'Prancha' }],
    [{ slotId: 's5', nome: LEG }],
    [],
  ],
  trocas: { '2-1-1': { slotId: 's6', nome: EXT } },
  adicoes: { '3-2': [{ slotId: 's7', nome: LEG }] },
})

describe('planoDeMaquinas', () => {
  it('1 máquina: associa (divisão, troca); a de outra academia sai', () => {
    const r = planoDeMaquinas(meso(), A, todas)
    expect(r.meso.divisao[0][0].maquina?.ref).toBe(EXT_A.ref)
    expect(r.meso.trocas!['2-1-1'].maquina?.ref).toBe(EXT_A.ref)
    expect(r.associadas).toEqual([{ exercicioId: 'cadeira-extensora-tradicional', exercicio: EXT, maquina: EXT_A.nome }])
  })

  it('2+ máquinas: pede escolha (um item por exercício) e deixa o slot sem máquina até escolher', () => {
    const r = planoDeMaquinas(meso(), A, todas)
    expect(r.escolher).toHaveLength(1)
    expect(r.escolher[0]).toMatchObject({ exercicioId: 'leg-press-45', exercicio: LEG })
    expect(r.escolher[0].opcoes.map((m) => m.id)).toEqual(['lega1', 'lega2'])
    expect(r.meso.divisao[0][1].maquina).toBeUndefined()
  })

  it('escolha vale para todos os slots do mesmo exercício (divisão, outro treino e adição)', () => {
    const r = planoDeMaquinas(meso(), A, todas, { 'leg-press-45': 'lega2' })
    expect(r.escolher).toEqual([])
    expect(r.meso.divisao[0][1].maquina?.ref).toBe(LEG_A2.ref)
    expect(r.meso.divisao[1][0].maquina?.ref).toBe(LEG_A2.ref)
    expect(r.meso.adicoes!['3-2'][0].maquina?.ref).toBe(LEG_A2.ref)
  })

  it('0 máquinas: tira a de outra academia, mantém o exercício e lista; sem máquina em lugar nenhum não lista', () => {
    const r = planoDeMaquinas(meso(), A, todas)
    expect(r.meso.divisao[0][2]).toEqual({ slotId: 's3', nome: SUP })
    expect(r.semMaquina).toEqual([SUP])
    expect(r.semMaquina).not.toContain('Prancha')
  })

  it('máquina atual já da academia: mantém (mesmo objeto)', () => {
    const m = meso()
    m.divisao[0][0] = { slotId: 's1', nome: EXT, maquina: paraSlot(EXT_A)! }
    const r = planoDeMaquinas(m, A, todas)
    expect(r.meso.divisao[0][0]).toBe(m.divisao[0][0])
    expect(r.associadas).toEqual([{ exercicioId: 'cadeira-extensora-tradicional', exercicio: EXT, maquina: EXT_A.nome }]) // só a troca da semana 2
  })

  it('não muda o meso original nem outros campos; máquina sem ref não é opção', () => {
    const m = meso()
    const antes = JSON.stringify(m)
    const r = planoDeMaquinas(m, A, [maq('antiga', A, ['cadeira-extensora-tradicional'], { ref: undefined })])
    expect(JSON.stringify(m)).toBe(antes)
    expect(r.associadas).toEqual([])
    expect(r.meso.frequencia).toBe(m.frequencia)
    expect(r.meso.divisao[0][0].maquina).toBeUndefined()
  })

  it('máquina atual sem academia (cadastro antigo): mantém, salvo 1 máquina da academia para o exercício', () => {
    const antiga = maq('antiga', undefined, ['leg-press-45', 'supino-reto-barra'])
    const m = meso()
    m.divisao[0][1] = { slotId: 's2', nome: LEG, maquina: paraSlot(antiga)! } // 2 na academia: mantém
    m.divisao[0][2] = { slotId: 's3', nome: SUP, maquina: paraSlot(antiga)! } // 0 na academia: mantém
    m.divisao[0][0] = { slotId: 's1', nome: EXT, maquina: paraSlot(maq('antiga2', undefined, ['cadeira-extensora-tradicional']))! } // 1: troca
    const r = planoDeMaquinas(m, A, [...todas, antiga, maq('antiga2', undefined, ['cadeira-extensora-tradicional'])])
    expect(r.meso.divisao[0][1].maquina?.ref).toBe(antiga.ref)
    expect(r.meso.divisao[0][2].maquina?.ref).toBe(antiga.ref)
    expect(r.meso.divisao[0][0].maquina?.ref).toBe(EXT_A.ref)
    expect(r.escolher.map((x) => x.exercicioId)).toEqual(['leg-press-45']) // 2+: a antiga fica, mas a escolha é oferecida
    // Escolha explícita do coach substitui a antiga.
    const c = planoDeMaquinas(m, A, [...todas, antiga], { 'leg-press-45': 'lega2' })
    expect(c.meso.divisao[0][1].maquina?.ref).toBe(LEG_A2.ref)
    expect(c.escolher.map((x) => x.exercicioId)).toEqual([])
  })

  it('escolha explícita vale para todos os slots, inclusive o que já tem máquina da academia', () => {
    const m = meso()
    m.divisao[0][1] = { slotId: 's2', nome: LEG, maquina: paraSlot(LEG_A1)! } // já com a 1ª da academia; o do treino 2 está vazio
    const r = planoDeMaquinas(m, A, todas, { 'leg-press-45': 'lega2' })
    expect(r.meso.divisao[0][1].maquina?.ref).toBe(LEG_A2.ref)
    expect(r.meso.divisao[1][0].maquina?.ref).toBe(LEG_A2.ref)
    // Sem escolha, a atual da academia fica.
    expect(planoDeMaquinas(m, A, todas).meso.divisao[0][1].maquina?.ref).toBe(LEG_A1.ref)
    // Proposta do agente (somenteSemMaquina) não mexe em slot com máquina.
    expect(planoDeMaquinas(m, A, todas, { 'leg-press-45': 'lega2' }, true).meso.divisao[0][1].maquina?.ref).toBe(LEG_A1.ref)
  })

  it('escolher e voltar para "Sem máquina" (valor vazio explícito) tira de todos os slots; chave ausente mantém', () => {
    const m = meso()
    const a = planoDeMaquinas(m, A, todas, { 'leg-press-45': 'lega2' }).meso
    expect([a.divisao[0][1], a.divisao[1][0], a.adicoes!['3-2'][0]].map((x) => x.maquina?.ref)).toEqual([LEG_A2.ref, LEG_A2.ref, LEG_A2.ref])
    const b = planoDeMaquinas(a, A, todas, { 'leg-press-45': '' })
    expect([b.meso.divisao[0][1], b.meso.divisao[1][0], b.meso.adicoes!['3-2'][0]].map((x) => x.maquina)).toEqual([undefined, undefined, undefined])
    expect(planoDeMaquinas(a, A, todas).meso.divisao[0][1].maquina?.ref).toBe(LEG_A2.ref) // sem chave: mantém
    expect(planoDeMaquinas(a, A, todas, { 'leg-press-45': '' }, true).meso.divisao[0][1].maquina?.ref).toBe(LEG_A2.ref) // agente: não mexe
  })

  it('somenteSemMaquina: preenche só slot sem máquina com 1 opção; não remove nem resolve 2+', () => {
    const r = planoDeMaquinas(meso(), A, todas, {}, true)
    expect(r.meso.divisao[0][0].maquina?.ref).toBe(EXT_B.ref) // já tinha (de outra academia): intocada
    expect(r.meso.divisao[0][2].maquina?.ref).toBe(SUP_B.ref)
    expect(r.meso.trocas!['2-1-1'].maquina?.ref).toBe(EXT_A.ref) // sem máquina, 1 opção
    expect(r.meso.divisao[0][1].maquina).toBeUndefined()
    expect(r.escolher.map((x) => x.exercicioId)).toEqual(['leg-press-45'])
    expect(r.semMaquina).toEqual([])
  })

  it('juntarResumos: um item por exercício entre vários mesos', () => {
    const r = planoDeMaquinas(meso(), A, todas)
    const j = juntarResumos([r, r])
    expect(j.associadas).toHaveLength(1)
    expect(j.escolher).toHaveLength(1)
    expect(j.semMaquina).toEqual([SUP])
  })
})

describe('maquinaUnica', () => {
  it('só com exatamente 1 máquina da academia', () => {
    expect(maquinaUnica(todas, A, EXT)?.ref).toBe(EXT_A.ref)
    expect(maquinaUnica(todas, A, LEG)).toBeNull()
    expect(maquinaUnica(todas, A, SUP)).toBeNull()
    expect(maquinaUnica(todas, undefined, EXT)).toBeNull()
    expect(maquinaUnica(todas, A, 'Texto livre')).toBeNull()
  })
})

describe('academias', () => {
  it('validarAcademia: nome obrigatório, limite, duplicata (sem acento/caixa) e obs enxuta', () => {
    const ex = [{ id: 'a-1', nome: 'Academia Centro' }]
    expect(validarAcademia({ nome: '  ' }, [])).toHaveProperty('erro')
    expect(validarAcademia({ nome: 'x'.repeat(61) }, [])).toHaveProperty('erro')
    expect(validarAcademia({ nome: 'academia  CENTRO' }, ex)).toHaveProperty('erro')
    expect(validarAcademia({ nome: 'Academia Centro' }, ex, 'a-1')).toHaveProperty('id', 'a-1') // editar a própria
    const r = validarAcademia({ nome: ' Bairro ', obs: '  Rua A ' }, ex, undefined, () => 'a-novo')
    expect(r).toEqual({ id: 'a-novo', dados: { nome: 'Bairro', obs: 'Rua A' } })
  })

  it('locais antigos: um grupo por local distinto; reaproveita academia de mesmo nome', () => {
    const l = [
      maq('1', undefined, [], { local: 'Condomínio X' }), maq('2', undefined, [], { local: ' condominio  x ' }),
      maq('3', undefined, [], { local: 'Academia Y' }), maq('4', A, [], { local: 'Já tem' }),
    ]
    expect(locaisSemAcademia(l).map((g) => [g.local, g.maquinas.length])).toEqual([['Condomínio X', 2], ['Academia Y', 1]])
    let n = 0
    const g = academiasDosLocais(l, [{ id: 'a-y', nome: 'academia y' }], () => `a-n${++n}`)
    expect(g.map((x) => [x.id, 'dados' in x, x.maquinas.length])).toEqual([['a-n1', true, 2], ['a-y', false, 1]])
  })

  it('validarMaquina com academiaId: grava o campo; duplicata considera a academia; id ruim é recusado', () => {
    const e: EntradaMaquina = { nome: 'Extensora', local: 'Centro', academiaId: A, tipo: 'maquina', unidade: 'nivel', niveis: 10, porLado: false, exercicios: [] }
    const r = validarMaquina(e, [], 'G')
    expect(r).toHaveProperty('dados.academiaId', A)
    expect(validarMaquina({ ...e, academiaId: 'centro' }, [], 'G')).toHaveProperty('erro')
    // Mesma máquina em outra academia, ainda que com o mesmo texto de local: permitida; na mesma academia: duplicata.
    const existente = maq('x', A, [], { nome: 'Extensora', local: 'Centro' })
    expect(validarMaquina({ ...e, academiaId: B }, [existente], 'G')).not.toHaveProperty('erro')
    expect(validarMaquina(e, [existente], 'G')).toHaveProperty('erro')
    // Sem academia, vale o local antigo.
    expect(validarMaquina({ ...e, academiaId: undefined }, [maq('y', undefined, [], { nome: 'Extensora', local: 'Centro' })], 'G')).toHaveProperty('erro')
  })
})

describe('vínculos e filiais (#530)', () => {
  it('cadastro antigo (só academiaId) vale como vínculo e principal; sem repetir', () => {
    expect(vinculosAluno({ academiaId: A })).toEqual([A])
    expect(vinculosAluno({ academiaId: A, academiaIds: [B, A, B] })).toEqual([A, B])
    expect(vinculosAluno({ academiaIds: [B] })).toEqual([B]) // vinculada sem principal
    expect(vinculosAluno({})).toEqual([])
  })

  it('contarVinculos: alunos ligados e quantos a têm como principal', () => {
    const alunos = [{ academiaId: A }, { academiaIds: [A, B], academiaId: B }, {}]
    expect(contarVinculos(alunos, A)).toEqual({ ligados: 2, principal: 1 })
  })

  it('filial distingue a unidade; mesmo nome e filial é duplicata (inclusive arquivada)', () => {
    const ex = [{ id: 'a-1', nome: 'Smart', filial: 'Centro' }, { id: 'a-2', nome: 'Velha', arquivada: true }]
    expect(validarAcademia({ nome: 'Smart', filial: 'Bairro' }, ex, undefined, () => 'a-n')).toEqual({ id: 'a-n', dados: { nome: 'Smart', filial: 'Bairro' } })
    expect(validarAcademia({ nome: 'smart', filial: ' CENTRO ' }, ex)).toHaveProperty('erro', 'Já existe: Smart · Centro.')
    expect(validarAcademia({ nome: 'Velha' }, ex)).toHaveProperty('erro', 'Já existe: Velha (arquivada: reative).')
    expect(validarAcademia({ nome: 'Smart', filial: 'x'.repeat(41) }, ex)).toHaveProperty('erro')
  })

  it('possiveisDuplicatas: mesmo nome, ou um contido no outro; ignora a própria', () => {
    const ex = [{ id: 'a-1', nome: 'Smart Fit', filial: 'Centro' }, { id: 'a-2', nome: 'Outra' }]
    expect(possiveisDuplicatas('smart', ex).map(rotuloAcademia)).toEqual(['Smart Fit · Centro'])
    expect(possiveisDuplicatas('Smart Fit', ex, 'a-1')).toEqual([])
    expect(possiveisDuplicatas('sm', ex)).toEqual([]) // curto demais para sugerir
  })

  it('locais antigos: não adivinha entre duas filiais de mesmo nome nem usa arquivada', () => {
    const l = [maq('1', undefined, [], { local: 'Smart' }), maq('2', undefined, [], { local: 'Velha' }), maq('3', undefined, [], { local: 'Smart · Centro' })]
    const ex = [{ id: 'a-c', nome: 'Smart', filial: 'Centro' }, { id: 'a-b', nome: 'Smart', filial: 'Bairro' }, { id: 'a-v', nome: 'Velha', arquivada: true }]
    expect(academiasDosLocais(l, ex).map((g) => [g.id, g.maquinas.map((m) => m.id)])).toEqual([['a-c', ['3']]])
  })
})

describe('candidatos a vincular numa academia (#530)', () => {
  it('fora os já vinculados (inclusive principal antiga), os arquivados e os cheios; por nome', () => {
    const cheio = Array.from({ length: 20 }, (_, i) => `a-${i}`)
    const alunos = [
      { nome: 'Zeca', status: 'ativo' },
      { nome: 'Legado', status: 'ativo', academiaId: 'a-x' },
      { nome: 'Ligado', status: 'ativo', academiaIds: ['a-x'] },
      { nome: 'Saiu', status: 'arquivado' },
      { nome: 'Cheio', status: 'ativo', academiaIds: cheio },
      { nome: 'Ana', status: 'pendente', academiaId: 'a-y' },
    ]
    expect(candidatosAoVinculo(alunos, 'a-x').map((a) => a.nome)).toEqual(['Ana', 'Zeca'])
  })
})
