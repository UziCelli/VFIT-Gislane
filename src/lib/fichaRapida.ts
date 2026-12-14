export type AbaFicha = 'anamnese' | 'avaliacao' | 'evolucao' | 'historico'
export const ABAS_FICHA: { id: AbaFicha; rotulo: string }[] = [
  { id: 'anamnese', rotulo: 'Anamnese' },
  { id: 'avaliacao', rotulo: 'Avaliação' },
  { id: 'evolucao', rotulo: 'Evolução' },
  { id: 'historico', rotulo: 'Histórico' },
]

// Aba em que a ficha abre da primeira vez: sinais de atenção primeiro; senão a avaliação, se houver.
export const abaInicial = (temSinais: boolean, temAvaliacao: boolean): AbaFicha => (temSinais ? 'anamnese' : temAvaliacao ? 'avaliacao' : 'anamnese')
