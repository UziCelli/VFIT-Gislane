import { useMemo, useState } from 'react'
import { cicloDaAvaliacao, dataBR, relatorioAvaliacao } from '../../../lib/avaliacao'
import { primeiroNome } from '../../../lib/contato'
import { historicoExercicios } from '../../../lib/evolucao'
import { TEXTO_SEM_INTERNET, useSemInternet } from '../../../lib/hooks'
import { relatorioCiclo } from '../../../lib/relatorio'
import { useAvaliacoesDoAluno } from '../../avaliacao/AvaliacoesCoach'
import Avaliacao from '../../avaliacao/Avaliacao'
import { useDadosAluno } from '../../relatorio/useDadosAluno'

// Aba Avaliação da ficha rápida (só leitura): carregada à parte, o relatório é a parte pesada.
export default function FichaAvaliacao({ uid, nome }: { uid: string; nome: string }) {
  const avs = useAvaliacoesDoAluno(uid)
  const dados = useDadosAluno(uid)
  const offline = useSemInternet()
  const [escolhida, setEscolhida] = useState<string | null>(null)
  const a = avs.dados.find((x) => x.id === escolhida) ?? avs.dados[0]
  const r = useMemo(() => {
    if (!a) return null
    const cicloId = cicloDaAvaliacao(dados.mesos, a.data)
    const ciclo = cicloId ? relatorioCiclo(dados.mesos, dados.registros, cicloId, new Date()) : null
    return relatorioAvaliacao(avs.dados, a.id, ciclo, historicoExercicios(dados.mesos, dados.registros))
  }, [a, avs.dados, dados.mesos, dados.registros])

  if (avs.carregando || (a && dados.carregando)) return <p className="py-6 text-center text-sm text-slate-400">Carregando…</p>
  if (!a || !r)
    return (
      <div className="space-y-2 py-6 text-center">
        <p className="text-sm text-slate-400">{offline ? TEXTO_SEM_INTERNET : 'Nenhuma avaliação física ainda.'}</p>
        <a href={`#/aluno/${uid}/avaliacao/nova`} className="inline-flex min-h-11 items-center text-sm text-marca-300 underline">Fazer avaliação</a>
      </div>
    )
  return (
    <div className="space-y-3">
      {avs.dados.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Escolher avaliação">
          {avs.dados.map((x) => (
            <button key={x.id} type="button" aria-pressed={x.id === a.id} onClick={() => setEscolhida(x.id)}
              className={`min-h-11 shrink-0 rounded-full border px-4 text-sm ${x.id === a.id ? 'border-marca-400 bg-marca-600 font-semibold text-white' : 'border-slate-600 bg-slate-800 text-slate-300'}`}>{dataBR(x.data)}</button>
          ))}
        </div>
      )}
      {!a.liberado && <span className="inline-block rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300">Rascunho</span>}
      <Avaliacao r={r} aluno={primeiroNome(nome)} comentario={a.comentario} />
      <a href={`#/aluno/${uid}/avaliacao/${a.id}`} className="inline-flex min-h-11 items-center text-sm text-marca-300 underline">Abrir avaliação</a>
    </div>
  )
}
