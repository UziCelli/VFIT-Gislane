// #361: Dropset em "Todas as semanas", série 3, no Terra Romeno Barra. Percorre cada caminho entre a folha do
// método e o que o aluno vê (prévia do editor e execução), para mostrar onde a semana 1 fica sem o método.
import { describe, expect, it } from 'vitest'
import { alternarSerieDropset, copiaDoDia, iniciarEdicao, linhasDoExercicio, metodosDaSessao, padraoMetodo, prescreverSessao, salvarLinha, seriesDoExercicio, type Meso, type Slot } from '../../../engine'
import { comVolta } from '../../../lib/agenda'
import { docParaMeso, mesoParaDoc, type MesoDoc } from '../../../lib/conversores'
import { comPrescricoesRegistradas } from '../../../lib/prescricaoRegistrada'
import { mesoSchema } from '../../../lib/prescricaoSchema'
import { limitarPlanejamento, semanasCongeladas } from './util'

const slot = (slotId: string, nome = slotId): Slot => ({ slotId, nome })
const linha = (n: number) => [...Array(n).fill(10), ...Array(6 - n).fill(null)]
const SEMANAS = 5
const TERRA = 3 // posição do Terra Romeno Barra no Treino 1
// Séries do Terra por semana (progressão própria): 3 na semana 1, 4 depois. A série 3 existe em todas.
const base: Meso = {
  frequencia: 2,
  semanas: SEMANAS,
  inicio: '2026-12-07',
  pausaS: 60,
  divisao: [[slot('Agachamento'), slot('Supino'), slot('terra', 'Terra Romeno Barra'), slot('Rosca')], [slot('Remada'), slot('Leg')]],
  progressao: { principais: Array.from({ length: SEMANAS }, () => linha(4)), auxiliares: Array.from({ length: SEMANAS }, () => linha(3)) },
  progressaoExercicio: { terra: [linha(3), linha(4), linha(4), linha(4), linha(4)] },
  metodos: [],
}
const todas = Array.from({ length: SEMANAS }, (_, i) => i + 1)

// Como a FolhaMetodo grava: "Todas" (1..N), Dropset com o padrão (última série), toca S3 e tira a última.
function comDropset(meso: Meso): Meso {
  const n = seriesDoExercicio(meso, 1, TERRA, todas)
  let modelo = [padraoMetodo('Dropset', 1, 1, TERRA, n)]
  const folha = (k: number) => (modelo = alternarSerieDropset({ semana: 0, treino: 1, exercicios: [], metodos: modelo }, TERRA, k, n).metodos)
  folha(3)
  if (n !== 3) folha(n)
  return { ...meso, metodos: salvarLinha(meso.metodos, { treino: 1, pos: TERRA, metodo: 'Dropset', semanas: todas, modelo, parceiros: [] }) }
}
// Firestore descarta undefined: JSON faz o mesmo na ida e volta.
const salvarEReabrir = (meso: Meso) => docParaMeso(JSON.parse(JSON.stringify(mesoParaDoc(limitarPlanejamento(meso)))) as MesoDoc)
// Drop e selo do Terra numa sessão; outros exercícios não podem ganhar drop.
function terra(meso: Meso, w: number) {
  const s = prescreverSessao(meso, w, 1)!
  expect(s.exercicios.filter((e) => e.pos !== TERRA).every((e) => e.drops.length === 0 && e.rotulo === '')).toBe(true)
  const e = s.exercicios[TERRA - 1]
  return { n: e.n, rotulo: e.rotulo, drops: e.drops.map((d) => d.serie) }
}
const esperado = (w: number) => ({ n: w === 1 ? 3 : 4, rotulo: 'Dropset [S3]', drops: [3] })
// Execução (Treino.tsx): comVolta(docParaMeso) → comPrescricoesRegistradas(registros) → prescreverSessao.
type Reg = { semana: number; treino: number; prescricaoRegistrada?: string; realizado?: boolean; inicioEm?: unknown; cargas?: Record<string, unknown> }
const execucao = (meso: Meso, registros: Reg[], hoje = new Date('2026-12-08T12:00:00-03:00')) =>
  comPrescricoesRegistradas(comVolta(meso, registros, hoje), registros)
// Cópia gravada ao tocar "Iniciar treino" (Treino.tsx, iniciou), com o plano daquele momento.
const copiaAoIniciar = (meso: Meso, w: number, t: number) =>
  JSON.stringify({ versao: 1, sessao: prescreverSessao(meso, w, t), metodos: metodosDaSessao(meso, w, t) })

describe('Dropset em todas as semanas, série 3, aparece na semana 1 (#361)', () => {
  const plano = comDropset(base)

  it('a folha grava "Todas" como semanas 1 a N, uma entrada por semana, só na série 3', () => {
    const drops = plano.metodos.filter((m) => m.metodo === 'Dropset')
    expect(drops.map((m) => m.semana)).toEqual(todas)
    expect(drops.every((m) => m.treino === 1 && m.exercicio === TERRA && m.escopo === 'Série específica' && m.serie === 3)).toBe(true)
    expect(linhasDoExercicio(plano.metodos, 1, TERRA).map((l) => l.semanas)).toEqual([todas])
  })

  it('prévia do editor: semana 1 tem o drop na série 3, como as outras, em qualquer ordem de troca de semana', () => {
    expect(terra(plano, 1)).toEqual(esperado(1)) // primeira coisa vista, sem passar pela semana 2
    for (const w of [2, 1, 3, 1, 5]) expect(terra(plano, w)).toEqual(esperado(w))
  })

  it('salvar e reabrir mantém semana 1, série 3 e escopo; nada entra em outra série ou exercício', () => {
    expect(mesoSchema.safeParse(limitarPlanejamento(plano)).success).toBe(true)
    const reaberto = salvarEReabrir(plano)
    expect(reaberto.metodos).toEqual(JSON.parse(JSON.stringify(plano.metodos)))
    for (const w of todas) expect(terra(reaberto, w)).toEqual(esperado(w))
    // Reabrir na folha: a mesma linha, Todas, série 3.
    expect(linhasDoExercicio(reaberto.metodos, 1, TERRA)).toMatchObject([{ metodo: 'Dropset', semanas: todas, modelo: [{ serie: 3 }] }])
  })

  it('execução sem histórico (aluno no 1º dia): semana 1 com o drop', () => {
    const meso = execucao(salvarEReabrir(plano), [])
    for (const w of todas) expect(terra(meso, w)).toEqual(esperado(w))
  })

  it('execução com a semana 1 já feita depois do método: semana de volta e cópia não tiram o drop', () => {
    const reaberto = salvarEReabrir(plano)
    const feito: Reg = { semana: 1, treino: 1, realizado: true, inicioEm: 1, prescricaoRegistrada: copiaAoIniciar(reaberto, 1, 1) }
    const meso = execucao(reaberto, [feito], new Date('2026-12-22T12:00:00-03:00'))
    for (const w of todas) expect(terra(meso, w).drops).toEqual([3])
  })

  it('série 3 numa semana com só 2 séries: o drop não cai em outra série (fica na última existente, como o motor sempre fez)', () => {
    // Registro do comportamento: serieDoDrop limita a série à última existente (min(série, n)).
    const curta = comDropset({ ...base, progressaoExercicio: { terra: [linha(2), linha(4), linha(4), linha(4), linha(4)] } })
    expect(terra(curta, 1)).toEqual({ n: 2, rotulo: 'Dropset [S3]', drops: [2] })
  })

  describe('caminhos que congelam a semana 1 (causa reproduzida)', () => {
    // A semana 1 é a primeira executada no perfil de teste: se ela foi iniciada ANTES do Dropset ser prescrito,
    // fica com a cópia daquele momento. As semanas 2+ seguem o plano e mostram o método.
    const antes = salvarEReabrir(base) // plano sem o Dropset
    const depois = salvarEReabrir(plano)

    it('treino iniciado antes do método: a cópia do registro (prescricaoRegistrada) vence o plano só na semana 1', () => {
      const iniciado: Reg = { semana: 1, treino: 1, inicioEm: 1, prescricaoRegistrada: copiaAoIniciar(antes, 1, 1) }
      const meso = execucao(depois, [iniciado])
      expect(terra(meso, 1)).toEqual({ n: 3, rotulo: '', drops: [] })
      for (const w of [2, 3, 4, 5]) expect(terra(meso, w)).toEqual(esperado(w))
      // A prévia do editor não lê registros: mostra o drop na semana 1. Prévia e execução divergem.
      expect(terra(depois, 1)).toEqual(esperado(1))
    })

    it('"Cancelar treino" não desfaz: o registro fica sem início e sem cargas, mas a cópia continua valendo', () => {
      // cancelarTreino apaga inicioEm e os campos anotados; as regras não deixam trocar nem apagar prescricaoRegistrada.
      const cancelado: Reg = { semana: 1, treino: 1, prescricaoRegistrada: copiaAoIniciar(antes, 1, 1) }
      expect(terra(execucao(depois, [cancelado]), 1)).toEqual({ n: 3, rotulo: '', drops: [] })
    })

    it('ajuste presencial da semana 1 (meso.sessoes) feito antes do método: prévia e execução sem o drop', () => {
      const ajustada = { ...depois, sessoes: { '1-1': iniciarEdicao(antes, 1, 1) } }
      expect(terra(ajustada, 1)).toEqual({ n: 3, rotulo: '', drops: [] })
      for (const w of [2, 3]) expect(terra(ajustada, w)).toEqual(esperado(w))
    })

    it('cópia preservada no meso (conector, sessão com registro): prévia e execução sem o drop', () => {
      const s = prescreverSessao(antes, 1, 1)!
      const preservada = { ...depois, prescricoesRegistradas: { '1-1': { versao: 1 as const, sessao: s, metodos: metodosDaSessao(antes, 1, 1) } } }
      expect(copiaDoDia(preservada, 1, 1)).toBeTruthy()
      expect(terra(preservada, 1)).toEqual({ n: 3, rotulo: '', drops: [] })
      expect(terra(preservada, 2)).toEqual(esperado(2))
    })

    it('a folha do método avisa quais semanas escolhidas ficam como estão (semanasCongeladas)', () => {
      const copia = copiaAoIniciar(antes, 1, 1)
      expect(semanasCongeladas(depois, [], 1)).toEqual([])
      expect(semanasCongeladas(depois, [{ semana: 2, treino: 1 }], 1)).toEqual([]) // registro sem cópia nem cargas: segue o plano
      expect(semanasCongeladas(depois, [{ semana: 1, treino: 1, prescricaoRegistrada: copia }], 1)).toEqual([1]) // iniciado ou cancelado
      expect(semanasCongeladas(depois, [{ semana: 1, treino: 1, prescricaoRegistrada: copia }], 2)).toEqual([]) // outro treino
      expect(semanasCongeladas({ ...depois, sessoes: { '3-1': iniciarEdicao(antes, 3, 1) } }, [], 1)).toEqual([3])
    })
  })
})
