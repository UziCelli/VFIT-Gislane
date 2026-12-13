// #366: reorganizar trocas e adições na ordem efetiva do treino (motor + editor + gravação).
import { describe, expect, it } from 'vitest'
import { aplicarSugestao, iniciarEdicao, metodosDaSessao, prescreverSessao, sugerirMetodos, type AplicacaoMetodo, type Meso } from '../../../engine'
import { docParaMeso, mesoParaDoc } from '../../../lib/conversores'
import { mesoSchema } from '../../../lib/prescricaoSchema'
import { agruparTrocas, limitarPlanejamento, moverEditado, posicoesDoGrupo, removerGrupo } from './util'

const linha = (n: number) => Array.from({ length: 3 }, () => [n, n, n, null, null, null])
const base: Meso = {
  frequencia: 1,
  semanas: 3,
  inicio: '2026-01-05',
  pausaS: 60,
  pausaPrincipaisS: 120,
  divisao: [[
    { slotId: 'a1', nome: 'Agachamento Livre Halter' },
    { slotId: 'a2', nome: 'Leg Press 45' },
    { slotId: 'a3', nome: 'Cadeira Extensora' },
  ]],
  progressao: { principais: linha(8), auxiliares: linha(12) },
  // Linha própria do 1º exercício (a troca dele segue essa progressão pelo vínculo `de`).
  progressaoExercicio: { a1: linha(5) },
  // Dropset no exercício 3 (Cadeira) e na adição (posição do plano 4), na semana 2.
  metodos: [
    { ativo: true, semana: 2, treino: 1, exercicio: 3, metodo: 'Dropset', escopo: 'Todas as séries', etapas: 1 },
    { ativo: true, semana: 2, treino: 1, exercicio: 4, metodo: 'Dropset', escopo: 'Todas as séries', etapas: 2 },
  ] as AplicacaoMetodo[],
  // Troca do 1º exercício nas semanas 2–3 e adição nas semanas 2–3.
  trocas: { '2-1-1': { slotId: 't1', nome: 'Hack Machine' }, '3-1-1': { slotId: 't1', nome: 'Hack Machine' } },
  adicoes: { '2-1': [{ slotId: 'n1', nome: 'Panturrilha em Pé' }], '3-1': [{ slotId: 'n1', nome: 'Panturrilha em Pé' }] },
}

const nomes = (m: Meso, w: number) => prescreverSessao(m, w, 1)!.exercicios.map((e) => e.slot.slotId)
const grupo = (m: Meso, slotId: string) => agruparTrocas(m).find((g) => g.slot.slotId === slotId)!
const mover = (m: Meso, slotId: string, passo: -1 | 1): Meso => ({ ...m, ...moverEditado(m, grupo(m, slotId), passo) })

describe('ordem de trocas e adições', () => {
  it('sem ordem gravada nada muda: adição no fim', () => {
    expect(nomes(base, 2)).toEqual(['t1', 'a2', 'a3', 'n1'])
    expect(posicoesDoGrupo(base, grupo(base, 'n1'))).toEqual([{ w: 2, pos: 4, total: 4 }, { w: 3, pos: 4, total: 4 }])
  })

  it('move a adição para entre dois planejados só nas semanas dela', () => {
    const m = mover(mover(base, 'n1', -1), 'n1', -1)
    expect(m.ordens).toEqual({ '2-1': ['t1', 'n1', 'a2', 'a3'], '3-1': ['t1', 'n1', 'a2', 'a3'] })
    expect(nomes(m, 2)).toEqual(['t1', 'n1', 'a2', 'a3'])
    expect(nomes(m, 3)).toEqual(['t1', 'n1', 'a2', 'a3'])
    expect(nomes(m, 1)).toEqual(['a1', 'a2', 'a3']) // semana fora da edição
    expect(posicoesDoGrupo(m, grupo(m, 'n1')).map((x) => x.pos)).toEqual([2, 2])
  })

  it('métodos seguem o exercício (posição do plano) depois de reordenar', () => {
    const m = mover(mover(base, 'n1', -1), 'n1', -1)
    const s = prescreverSessao(m, 2, 1)!
    const porId = Object.fromEntries(s.exercicios.map((e) => [e.slot.slotId, e]))
    expect(porId.n1.drops).toHaveLength(2)
    expect(porId.a3.drops).toHaveLength(1)
    expect(porId.a2.drops).toHaveLength(0)
    // Lista do dia e métodos do dia usam a mesma posição (prévia, ficha, presencial e cópia ao iniciar).
    const metodos = metodosDaSessao(m, 2, 1)
    expect(metodos.map((x) => [x.exercicio, x.etapas])).toEqual([[4, 1], [2, 2]])
    expect(m.metodos).toBe(base.metodos) // o plano não é regravado
    const edicao = iniciarEdicao(m, 2, 1)
    expect(edicao.exercicios.map((x) => x.slotId)).toEqual(['t1', 'n1', 'a2', 'a3'])
    expect(edicao.metodos.map((x) => x.exercicio)).toEqual([4, 2])
  })

  it('move a troca e preserva o vínculo com o exercício original', () => {
    const m = mover(mover(base, 't1', 1), 't1', 1)
    expect(nomes(m, 2)).toEqual(['a2', 'a3', 't1', 'n1'])
    expect(m.trocas).toBe(base.trocas)
    const t1 = prescreverSessao(m, 2, 1)!.exercicios.find((e) => e.slot.slotId === 't1')!
    expect(t1.pos).toBe(3)
    expect(t1.reps.slice(0, t1.n)).toEqual([5, 5, 5]) // progressão própria do Agachamento (de = 1)
    expect(t1.pausaS).toBe(120) // pausa dos principais (posição 1 do plano)
    expect(nomes(m, 1)).toEqual(['a1', 'a2', 'a3'])
  })

  it('não altera treino já registrado nem sessão presencial', () => {
    const copia = { versao: 1 as const, sessao: prescreverSessao(base, 2, 1)!, metodos: metodosDaSessao(base, 2, 1) }
    const m = mover({ ...base, prescricoesRegistradas: { '2-1': copia } }, 'n1', -1)
    expect(nomes(m, 2)).toEqual(['t1', 'a2', 'a3', 'n1'])
    expect(nomes(m, 3)).toEqual(['t1', 'a2', 'n1', 'a3'])
  })

  it('voltar ao lugar apaga a ordem; remover a adição deixa a ordem sem efeito e o salvar a limpa', () => {
    const ida = mover(base, 'n1', -1)
    expect(mover(ida, 'n1', 1).ordens).toEqual({})
    const semAdicao = { ...ida, ...removerGrupo(ida, grupo(ida, 'n1')) }
    expect(nomes(semAdicao, 2)).toEqual(['t1', 'a2', 'a3'])
    expect(limitarPlanejamento(semAdicao).ordens).toEqual({})
    expect(limitarPlanejamento(ida).ordens).toEqual(ida.ordens)
  })

  it('a ordem da divisão continua valendo com a lista gravada', () => {
    const m = mover(base, 'n1', -1) // t1, a2, n1, a3
    const divisao = [[base.divisao[0][2], base.divisao[0][1], base.divisao[0][0]]] // a3, a2, a1
    expect(m.ordens).toEqual({ '2-1': ['a2', 'n1', 'a3'], '3-1': ['a2', 'n1', 'a3'] }) // a troca não movida fica de fora
    // A troca não movida acompanha o exercício original (agora na posição 3); a adição continua depois do Leg Press.
    expect(nomes({ ...m, divisao, trocas: { '2-1-3': { slotId: 't1', nome: 'Hack Machine' } } }, 2)).toEqual(['a3', 'a2', 'n1', 't1'])
  })

  it('sugestão de métodos grava a posição do plano', () => {
    const divisao = [[{ slotId: 'a1', nome: 'Agachamento Livre Halter' }, { slotId: 'a2', nome: 'Leg Press 45' }, { slotId: 's1', nome: 'Supino Reto Barra' }]]
    const adicoes = { '2-1': [{ slotId: 'r1', nome: 'Rosca Direta Barra' }] }
    const inicial: Meso = { ...base, divisao, adicoes, trocas: {}, metodos: [], progressaoExercicio: {}, tempoLimiteMin: 1 }
    const m = mover(mover(mover(inicial, 'r1', -1), 'r1', -1), 'r1', -1) // r1, a1, a2, s1
    expect(nomes(m, 2)).toEqual(['r1', 'a1', 'a2', 's1'])
    const [p] = sugerirMetodos(m, 2, 1, 1, { incluirPrincipais: true })
    expect(p).toBeDefined()
    const plano = [...divisao[0], ...adicoes['2-1']]
    const emBiset = prescreverSessao(aplicarSugestao(m, p, [2]), 2, 1)!.exercicios.filter((e) => e.rotulo.includes('Biset')).map((e) => e.slot.slotId)
    expect(emBiset.sort()).toEqual(p.posicoes.map((pos) => plano[pos - 1].slotId).sort())
  })

  it('salvar e reabrir mantém a ordem (conversores e esquema)', () => {
    const m = mover(mover(base, 'n1', -1), 'n1', -1)
    const doc = mesoParaDoc(m)
    expect(doc.ordens).toEqual(m.ordens)
    expect(docParaMeso(doc).ordens).toEqual(m.ordens)
    expect(nomes(docParaMeso(doc), 2)).toEqual(['t1', 'n1', 'a2', 'a3'])
    expect(mesoSchema.safeParse(m).success).toBe(true)
    // Sem ordem: o campo não existe (meso demo e documentos antigos ficam iguais).
    expect(mesoParaDoc(base)).not.toHaveProperty('ordens')
    expect(mesoParaDoc({ ...base, ordens: {} })).not.toHaveProperty('ordens')
    expect(docParaMeso(mesoParaDoc(base))).not.toHaveProperty('ordens')
  })
})
