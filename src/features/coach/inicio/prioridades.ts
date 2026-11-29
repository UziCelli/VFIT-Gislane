import type { Usuario } from '../../../lib/acesso'
import type { Meso } from '../../../engine'
import { fimDoMeso } from '../../../lib/fimMeso'
import { dataSP } from '../../aluno/mesoAtual'

type Ciclo = { id: string; alunoId: string; nome?: string; meso: Meso }
type Avaliacao = { alunoId: string; data: string }
type Sinal = { alunoId: string; motivo: string }

// Indícios para o coach conferir; não concluem que um treino precisa ser trocado.
// Fim de ciclo sem o próximo montado fica no aviso "Mesos acabando", no topo do Início (lib/fimMeso.ts).
export function prioridadesTreino(alunos: (Usuario & { id: string })[], ciclos: Ciclo[], avaliacoes: Avaliacao[], sinais: Sinal[], agora: Date) {
  const hoje = dataSP(agora)
  return alunos.filter((a) => a.status === 'ativo').flatMap((aluno) => {
    const f = fimDoMeso(aluno.id, ciclos, agora)
    const motivos: string[] = []
    let ordem = 3
    if (!f.mesoId && !f.proximo) { motivos.push('Sem mesociclo cadastrado'); ordem = 0 }
    const av = avaliacoes.filter((a) => a.alunoId === aluno.id && a.data <= hoje).sort((a, b) => b.data.localeCompare(a.data))[0]
    if (av) { motivos.push(`Avaliação recente em ${av.data.slice(8, 10)}/${av.data.slice(5, 7)} · conferir o treino`); ordem = Math.min(ordem, 2) }
    for (const sinal of sinais.filter((s) => s.alunoId === aluno.id)) if (!motivos.includes(sinal.motivo)) motivos.push(sinal.motivo)
    return motivos.length ? [{ alunoId: aluno.id, nome: aluno.nome, motivos, ordem }] : []
  }).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'))
}
