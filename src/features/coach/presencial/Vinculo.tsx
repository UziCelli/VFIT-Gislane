// Vínculo do presencial com a aula da agenda (#546). Guarda na sessão, por aluno, qual ocorrência está sendo atendida: sobrevive
// a trocar de treino, voltar e recarregar; sai com "Tirar"/"Encerrar". Não desenha nada e não grava no banco.
import { doc } from 'firebase/firestore'
import { useEffect, useMemo } from 'react'
import { diaSP, type Usuario } from '../../../lib/acesso'
import { lerAtualizadoEm } from '../../../lib/agendaCoach'
import { DURACAO_PADRAO, lerFixos } from '../../../lib/aulas'
import { db } from '../../../lib/firebase'
import { useDoc } from '../../../lib/hooks'
import { lerOcorrencia, ocorrenciaDoAluno, serializarOcorrencia, type Ocorrencia } from '../../../lib/ocorrencia'
import { useAgendamentosDoAluno, useDesmarcacoes, useHorariosCoach, useRemarcacoesDoAluno, useReposicoes } from '../../../lib/useAgenda'
import { usePlanos } from '../../../lib/usePlanos'

const AULAS = 'forca-presencial-aulas'

function lerTudo(): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(sessionStorage.getItem(AULAS) ?? '{}')
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  } catch { return {} }
}
function gravar(uid: string, texto: string | undefined) {
  try { sessionStorage.setItem(AULAS, JSON.stringify({ ...lerTudo(), [uid]: texto })) } catch { /* sem armazenamento: sem vínculo */ }
}
export const lerVinculo = (uid: string): Ocorrencia | null => lerOcorrencia(lerTudo()[uid], uid)
export const tirarVinculo = (uid: string) => gravar(uid, undefined)
export const limparVinculos = () => {
  try { sessionStorage.removeItem(AULAS) } catch { /* ok */ }
}

export default function Vinculo({ uid, rota }: { uid: string; rota: string }) {
  const aluno = useDoc<Usuario>(doc(db, 'usuarios', uid))
  const agenda = useDoc<object>(useMemo(() => doc(db, 'agenda', uid), [uid]))
  const horarios = useHorariosCoach()
  const planos = usePlanos()
  const remarcacoes = useRemarcacoesDoAluno(uid)
  const desmarcacoes = useDesmarcacoes(uid)
  const reposicoes = useReposicoes(uid)
  const avaliacoes = useAgendamentosDoAluno(uid)

  // Ao abrir, a cada troca de tela do presencial e quando a agenda chega.
  useEffect(() => {
    const leituras = [aluno, agenda, horarios, planos, remarcacoes, desmarcacoes, reposicoes, avaliacoes]
    // Com internet, espera o servidor: o cache pode não ter a desmarcação. Sem internet, vale o que está no aparelho.
    if (!aluno.dados || leituras.some((l) => l.carregando || l.erro || (l.cache && navigator.onLine))) return
    const agora = Date.now()
    const antes = lerVinculo(uid)
    // O vínculo de hoje não muda. O de outro dia só dá lugar a uma aula em andamento agora.
    if (antes && diaSP(antes.inicioEm) === diaSP(agora)) return
    const atualizadoEm = agenda.dados ? lerAtualizadoEm(agenda.dados) : undefined
    const o = ocorrenciaDoAluno({
      alunos: [{ ...aluno.dados, id: uid }],
      planos: planos.dados,
      fixos: new Map([[uid, agenda.dados ? lerFixos(agenda.dados) : []]]),
      juntos: new Map(),
      atualizados: new Map(atualizadoEm === undefined ? [] : [[uid, atualizadoEm]]),
      remarcacoes: remarcacoes.dados,
      desmarcacoes: desmarcacoes.dados,
      reposicoes: reposicoes.dados,
      avaliacoes: avaliacoes.dados,
      duracaoMin: horarios.dados?.duracaoMin ?? DURACAO_PADRAO,
    }, uid, agora)
    if (o) gravar(uid, serializarOcorrencia(o))
  }, [uid, rota, aluno, agenda, horarios, planos, remarcacoes, desmarcacoes, reposicoes, avaliacoes])
  return null
}
