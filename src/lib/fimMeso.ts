// Fim do mesociclo de cada aluno: quanto falta e se o próximo já está montado. Funções puras.
// Usado no aviso do Início do coach e na etiqueta/filtros da lista de alunos.
import type { Meso } from '../engine'
import { diaSP, type Usuario } from './acesso'
import { fimISO } from './relatorio'
import { semanaAtual } from './treino'

const DIA = 86400_000

// Avisa com 14 dias: dá tempo de montar e revisar o próximo ciclo sem correria.
export const JANELA_FIM_MESO = 14

type Ciclo = { id: string; alunoId: string; meso: Meso }

export interface FimMeso {
  mesoId: string | null // ciclo atual (null = nenhum começou)
  fim: string | null // último dia do ciclo atual (YYYY-MM-DD)
  dias: number | null // dias até o fim: 0 = termina hoje, negativo = já terminou
  proximo: boolean // já há um ciclo montado para começar depois do atual
}

// Início do próximo ciclo: o dia seguinte ao fim do atual, mas nunca antes de hoje (ciclo vencido = começa hoje,
// e o aluno já vê). Mesmo critério de salvarProximoMeso (acoes.ts), que confere a data antes de gravar.
export function inicioDoProximo(fim: string, hoje: string) {
  const depois = new Date(Date.parse(`${fim}T12:00Z`) + DIA).toISOString().slice(0, 10)
  return depois > hoje ? depois : hoje
}

const hojeISO = (agora: Date) => new Date(diaSP(agora.getTime()) * DIA).toISOString().slice(0, 10)
const entre = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / DIA)

// Ciclo atual: o em andamento de início mais recente; sem nenhum, o último que já começou.
// Próximo: um ciclo que começa depois de hoje e depois do atual.
export function fimDoMeso(alunoId: string, ciclos: Ciclo[], agora: Date): FimMeso {
  const hoje = hojeISO(agora)
  const lista = ciclos.filter((c) => c.alunoId === alunoId).sort((a, b) => b.meso.inicio.localeCompare(a.meso.inicio))
  const atual = lista.find((c) => semanaAtual(c.meso, agora).estado === 'durante') ?? lista.find((c) => c.meso.inicio.slice(0, 10) <= hoje)
  const proximo = lista.some((c) => c.meso.inicio.slice(0, 10) > hoje && (!atual || c.meso.inicio.slice(0, 10) > atual.meso.inicio.slice(0, 10)))
  if (!atual) return { mesoId: null, fim: null, dias: null, proximo }
  const fim = fimISO(atual.meso)
  return { mesoId: atual.id, fim, dias: entre(hoje, fim), proximo }
}

// Filtros da lista de alunos. Valem só para aluno ativo.
export type FiltroMeso = 'vencendo' | 'vencido' | 'semProximo'
export function filtrosMeso(a: Pick<Usuario, 'status'>, f: FimMeso): Record<FiltroMeso, boolean> {
  const ativo = a.status === 'ativo'
  const semProximo = ativo && !f.proximo
  return {
    vencendo: semProximo && f.dias != null && f.dias >= 0 && f.dias <= JANELA_FIM_MESO,
    vencido: semProximo && f.dias != null && f.dias < 0,
    semProximo,
  }
}

// Etiqueta curta para a linha do aluno: só quando o próximo ainda não está montado e o fim está perto ou passou.
export function textoFimMeso(f: FimMeso): string | null {
  if (f.proximo || f.dias == null || f.dias > JANELA_FIM_MESO) return null
  if (f.dias === 0) return 'Meso termina hoje'
  if (f.dias > 0) return `Meso termina em ${f.dias} dia${f.dias === 1 ? '' : 's'}`
  return `Meso terminou há ${-f.dias} dia${f.dias === -1 ? '' : 's'}`
}

// Aviso do Início: alunos ativos cujo ciclo termina em até 14 dias (ou já terminou) sem o próximo montado.
// Primeiro quem já passou do fim, depois quem termina antes.
export function mesosAcabando(alunos: (Pick<Usuario, 'status' | 'nome'> & { id: string })[], ciclos: Ciclo[], agora: Date) {
  return alunos
    .filter((a) => a.status === 'ativo')
    .flatMap((a) => {
      const f = fimDoMeso(a.id, ciclos, agora)
      const texto = textoFimMeso(f)
      return texto && f.mesoId && f.fim && f.dias != null ? [{ alunoId: a.id, nome: a.nome, mesoId: f.mesoId, fim: f.fim, dias: f.dias, texto }] : []
    })
    .sort((a, b) => a.dias - b.dias || a.nome.localeCompare(b.nome, 'pt-BR'))
}
