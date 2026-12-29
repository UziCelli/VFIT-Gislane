// Ranking visível aos alunos (docs/plano-evolucao.md, "Ranking dos alunos"): ranking/{uid}, um doc por aluno que
// ligou "Aparecer no ranking" (usuarios/{uid}.rankingPublico). Só o app do coach grava, a partir das métricas que
// ele já calcula (xp.ts); aqui ficam as funções puras: o que entra no doc e o que mudou.
// Privacidade: só primeiro nome e números de treino. Nada de saúde, check-in, dor, cardio, e-mail ou sobrenome.
import { nivelDe, semPosicaoVolume, type LinhaXp } from './xp'

export type DocRanking = {
  nome: string // primeiro nome apenas
  xpSemana: number
  xp4: number
  nivel: number // nivelDe(xp4)
  treinos4: number
  volume4: number // kg, inteiro; 0 quando parcial (kg incompleto nunca é publicado)
  volumeParcial?: boolean // ausente = completo; `false` só em doc que já teve a marca (as regras não a deixam sumir)
  sequencia: number // semanas seguidas
  recordes4: number
}
export type LinhaPublica = DocRanking & { id: string; atualizadoEm?: { toMillis: () => number } | null }
export type AbaPublica = 'xpSemana' | 'xp4' | 'volume4'

export const primeiroNome = (nome: string) => (nome.trim().split(/\s+/)[0] ?? '').slice(0, 30) || 'Aluno'

// `semana` e `quatro` = a mesma linha de rankingXp nas janelas de 1 e de 4 semanas.
export function docRanking(nome: string, semana: LinhaXp, quatro: LinhaXp): DocRanking {
  return {
    nome: primeiroNome(nome),
    xpSemana: semana.xp,
    xp4: quatro.xp,
    nivel: nivelDe(quatro.xp).nivel,
    treinos4: quatro.treinos,
    volume4: semPosicaoVolume(quatro) ? 0 : Math.round(quatro.volumeKg),
    ...(semPosicaoVolume(quatro) && { volumeParcial: true as const }),
    sequencia: quatro.semanasSeguidas,
    recordes4: quatro.recordes,
  }
}

const CHAVES: (keyof DocRanking)[] = ['nome', 'xpSemana', 'xp4', 'nivel', 'treinos4', 'volume4', 'volumeParcial', 'sequencia', 'recordes4']
// `false` e ausente dizem a mesma coisa.
export const mesmoRanking = (a: DocRanking, b: DocRanking) => CHAVES.every((k) => (k === 'volumeParcial' ? !a[k] === !b[k] : a[k] === b[k]))

// O que gravar e apagar para o ranking ficar igual ao desejado. `atuais` = docs que já existem em ranking/.
export function mudancasRanking(desejado: Map<string, DocRanking>, atuais: (DocRanking & { id: string })[]) {
  const por = new Map(atuais.map((d) => [d.id, d]))
  const gravar = [...desejado]
    .filter(([id, d]) => { const a = por.get(id); return !a || !mesmoRanking(a, d) })
    // Doc que já tem o campo precisa continuar com ele.
    .map(([id, d]): [string, DocRanking] => [id, por.get(id)?.volumeParcial !== undefined && !d.volumeParcial ? { ...d, volumeParcial: false } : d])
  const apagar = atuais.filter((d) => !desejado.has(d.id)).map((d) => d.id)
  return { gravar, apagar }
}

// Parcial fica atrás de todos (até de 0 kg) no quadro de volume, como no do coach.
export const valorAba = (l: DocRanking, aba: AbaPublica) => (aba === 'volume4' ? (l.volumeParcial ? -1 : l.volume4) : l[aba])
