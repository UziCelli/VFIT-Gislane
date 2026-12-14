// Atalho "Evolução → Editor" do coach (#395): para qual meso o botão leva e como dizer isso.
// O editor sempre abre o meso atual do aluno (o que mesoAtual escolhe), mesmo com "Tudo" selecionado.
export type EstadoMeso = 'antes' | 'durante' | 'depois'
export type Atalho =
  | { tipo: 'editar'; href: string; rotulo: string; apoio: string }
  | { tipo: 'sem-meso'; href: string; rotulo: string; apoio: string }

const dataCurta = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

export function atalhoEditor(
  uid: string,
  atual: { id: string; nome: string; inicio: string; estado: EstadoMeso } | null,
  soMeso: boolean,
): Atalho {
  if (!atual) return { tipo: 'sem-meso', href: `#/aluno/${uid}`, rotulo: 'Ver mesos', apoio: 'Este aluno ainda não tem meso para editar. Crie o primeiro em Mesos.' }
  const href = `#/meso/${atual.id}`
  const nome = atual.nome || 'sem nome'
  if (atual.estado === 'antes') return { tipo: 'editar', href, rotulo: 'Editar próximo meso', apoio: `Começa em ${dataCurta(atual.inicio)} · ${nome}` }
  if (atual.estado === 'depois') return { tipo: 'editar', href, rotulo: 'Editar último meso', apoio: `Já terminou · ${nome}. Para um ciclo novo, crie em Mesos.` }
  return { tipo: 'editar', href, rotulo: 'Editar treino', apoio: soMeso ? `Abre este meso · ${nome}` : `Abre o meso atual, não o período todo · ${nome}` }
}
