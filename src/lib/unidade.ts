// Carga em kg ou lb (#450). A carga SEMPRE fica gravada em kg: comparação, recorde, sugestão do coach e calculadora
// continuam iguais. A unidade só muda o que aparece e o que se digita:
// - aluno: escolhe kg ou lb por exercício, na hora de anotar (a máquina dele pode ser em lb). Fica no registro do dia,
//   em `unidades.<slotId>` ('lb' ou 'kg'; sem o campo = kg). Na sessão seguinte o app repete a última escolha do exercício.
// - coach: chave "Ver cargas em lb" no próprio perfil (`cargasEmLb`); vê e digita tudo convertido.

export type Unidade = 'kg' | 'lb'
export const KG_POR_LB = 0.45359237

// lb na tela com 1 casa (50 lb gravado vira 22,68 kg e volta como 50). kg guardado com 3 casas: ida e volta sem perder.
export const kgParaLb = (kg: number) => Math.round((kg / KG_POR_LB) * 10) / 10
export const lbParaKg = (lb: number) => Math.round(lb * KG_POR_LB * 1000) / 1000

// Da unidade de gravação (kg) para a da tela, e de volta. Em kg não mexe no número.
export const paraUnidade = (kg: number, u: Unidade) => (u === 'lb' ? kgParaLb(kg) : kg)
export const deUnidade = (v: number, u: Unidade) => (u === 'lb' ? lbParaKg(v) : v)
export const paraUnidadeOuNulo = (kg: number | null | undefined, u: Unidade) => (kg == null ? null : paraUnidade(kg, u))

// Número lido no campo → kg para gravar. Se é o mesmo número que a tela mostrava (tocou e saiu sem mudar),
// devolve o kg original: reconverter o lb arredondado mudaria a carga (100 kg → 220,5 lb → 100,017 kg).
export function kgDoCampo(v: number | null, u: Unidade, mostrado: number | null, kgOriginal: number | null): number | null {
  if (v == null || u === 'kg') return v
  return v === mostrado ? kgOriginal : lbParaKg(v)
}

// Setinhas ▲▼ em lb: 5 lb (pino da máquina em lb, halteres de 5 em 5, 2,5 lb de cada lado da barra).
export const DEGRAU_LB = 5

// Máquina de "Nível (pino)": o número anotado é o nível do pino, não kg, e não tem lb. Ali a tela fica sempre no
// número do pino, mesmo com o aluno em lb ou o coach com "Ver cargas em lb" (#473).
export const emNivelDoPino = (slot: { maquina?: { unidade?: string } | null }) => slot.maquina?.unidade === 'nivel'
export const unidadeNoExercicio = (u: Unidade, slot: { maquina?: { unidade?: string } | null }): Unidade => (emNivelDoPino(slot) ? 'kg' : u)

// Nome da unidade para tela e leitor de tela: em máquina de nível o número não é kg.
export const rotuloUnidade = (u: Unidade, emNiveis: boolean) => (emNiveis ? 'nível' : u)

type RegistroComUnidade = { semana: number; treino: number; unidades?: Record<string, unknown> | null }
const lerUnidade = (v: unknown): Unidade | null => (v === 'lb' || v === 'kg' ? v : null)

// Unidade do exercício nesta sessão: a escolhida hoje; sem escolha, a da última sessão anterior em que foi escolhida
// (mesmo meso, mesmo slot); sem nenhuma, kg.
export function unidadeDoExercicio(registros: readonly RegistroComUnidade[], slotId: string, semana: number, treino: number): Unidade {
  const ordem = (r: RegistroComUnidade) => r.semana * 1000 + r.treino
  const hoje = semana * 1000 + treino
  let melhor: { o: number; u: Unidade } | null = null
  for (const r of registros) {
    const u = lerUnidade(r.unidades?.[slotId])
    const o = ordem(r)
    if (u && o <= hoje && (!melhor || o > melhor.o)) melhor = { o, u }
  }
  return melhor?.u ?? 'kg'
}
