import { isometrico, limparMetodo, metodosDaSessao, prescreverSessao, type AplicacaoMetodo } from '../../engine'
import { docParaMeso, type MesoDoc } from '../../lib/conversores'
import { fimISO } from '../../lib/relatorio'

const data = (s: string) => s.slice(0, 10).split('-').reverse().join('/')
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

// Só os campos que valem para o método (limparMetodo): dado legado fica de fora.
function detalheMetodo(bruto: AplicacaoMetodo) {
  const m = limparMetodo(bruto)
  return [m.metodo, m.escopo, m.serie != null && `série ${m.serie}`, m.grupo != null && `grupo ${m.grupo}`,
    m.reducaoCarga != null && `redução de carga ${m.reducaoCarga}%`, m.pausaInternaS != null && `pausa interna ${m.pausaInternaS} s`,
    m.blocos != null && `${m.blocos} blocos`, m.repsPorBloco != null && `${m.repsPorBloco} reps por bloco`,
    m.etapas != null && `${m.etapas} etapas`, m.repsPadrao != null && `${m.repsPadrao} reps padrão`,
    m.repsEtapa?.length && `reps por etapa: ${m.repsEtapa.map((v) => v ?? '—').join(', ')}`].filter(Boolean).join(' · ')
}

export function PreviaTreinoMcp({ dados }: { dados: MesoDoc }) {
  const meso = docParaMeso(dados)
  return <div className="space-y-3 text-sm text-slate-200">
    {Object.values(meso.prescricoesRegistradas ?? {}).some((p) => p?.referenciaHistorica) && <p role="status" className="text-amber-200">Há registros antigos sem versão: a prescrição anterior é uma referência. Confira cargas e repetições registradas.</p>}
    <p className="text-sm font-semibold text-slate-100">{meso.frequencia} treinos por semana · {meso.semanas} semanas · {data(meso.inicio)} a {data(fimISO(meso))}</p>
    <p className="text-xs text-slate-400">{[
      meso.dias?.length ? `Dias: ${meso.dias.map((d) => DIAS[d]).join(', ')}` : 'Dias livres: o app sugere o próximo treino.',
      `Pausa padrão: ${meso.pausaS} s${meso.pausaPrincipaisS != null ? ` · Pausa dos principais: ${meso.pausaPrincipaisS} s` : ''}`,
      meso.progressaoPct != null && `Progressão de volume: ${meso.progressaoPct}% por semana`,
      meso.limiteReps != null && `Limite: ${meso.limiteReps} repetições por série`,
      meso.tetoSeries != null && `Teto: ${meso.tetoSeries} séries por exercício`,
      meso.tempoLimiteMin != null && (meso.tempoTrava ? `Limite de duração: ${meso.tempoLimiteMin} minutos (trava a progressão)` : `Aviso de duração: ${meso.tempoLimiteMin} minutos`),
    ].filter(Boolean).join(' · ')}</p>
    {Array.from({ length: meso.semanas }, (_, i) => i + 1).map((semana) => <details key={semana} className="rounded-xl border border-slate-700 p-3" open={semana === 1}>
      <summary className="flex min-h-11 cursor-pointer items-center text-base font-bold">Semana {semana}</summary>
      {Array.from({ length: meso.frequencia }, (_, i) => i + 1).map((treino) => {
        const sessao = prescreverSessao(meso, semana, treino)!
        const metodos = metodosDaSessao(meso, semana, treino).filter((m) => m.ativo)
        return <section key={treino} className="mt-4 space-y-2">
          <h3 className="text-sm font-bold text-slate-100">Treino {treino}{meso.dias?.[treino - 1] != null && ` · ${DIAS[meso.dias[treino - 1]]}`}</h3>
          {sessao.exercicios.length === 0 && <p>Sem exercícios.</p>}
          <ol className="list-decimal space-y-3 pl-5">{sessao.exercicios.map((ex) => <li key={`${ex.pos}-${ex.slot.slotId}`}>
            <strong className="text-slate-100">{ex.slot.nome}</strong>{ex.slot.doisLados != null && <span className="text-xs text-slate-400">{` · ${ex.slot.doisLados ? 'carga por lado' : 'carga total'}`}</span>}
            <p className="text-slate-300">{ex.reps.slice(0, ex.n).map((r, i) => `S${i + 1}: ${r} ${isometrico(ex.slot) ? 's' : 'reps'}`).join(' · ') || 'Sem séries'} · Pausa: {ex.pausaS} s</p>
            {metodos.filter((m) => m.exercicio === ex.pos).map((m, i) => <p key={i} className="text-xs text-slate-400">{detalheMetodo(m)}</p>)}
            {ex.drops.map((drop, i) => <p key={i} className="text-xs text-slate-400">Série {drop.serie}, etapa {drop.etapa}: {ex.reps[ex.n + i]} reps{ex.cargaSugerida[ex.n + i] != null && ` · ${ex.cargaSugerida[ex.n + i]} kg`}</p>)}
          </li>)}</ol>
        </section>
      })}
    </details>)}
  </div>
}
