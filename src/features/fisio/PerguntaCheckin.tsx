import type { CampoCheckin } from '../../lib/checkin'
import { faixaNota, palavraFaixa } from '../../lib/historicoAluno'
import { COR_FAIXA, ICONE_CHECKIN, NEUTRO } from './visualCheckin'

// Uma pergunta do check-in na tela de RESPONDER (13/12/2026, pedido do Victor): o aluno vê na hora se a resposta é boa
// ou ruim. Notas 1–2 vermelhas, 3 amarela, 4–5 verdes (a mesma faixa da tela do coach). Antes de marcar, cada número já
// tem um toque da sua cor (a régua vai do vermelho ao verde); a marcada fica cheia e a palavra aparece embaixo, para a
// cor nunca falar sozinha. O nome acessível de cada botão continua "<pergunta> <nota>" (os testes e2e clicam por ele).
export default function PerguntaCheckin({ id, rotulo, legenda, ruim, bom, valor, escolher }: {
  id: CampoCheckin; rotulo: string; legenda: string; ruim: string; bom: string; valor: number | undefined; escolher: (v: number) => void
}) {
  const Ic = ICONE_CHECKIN[id]
  const f = valor == null ? null : faixaNota(valor)
  return <fieldset>
    <legend className="mb-1 text-sm"><span className="flex items-center gap-2">
      <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full ${f ? COR_FAIXA[f].fundo : NEUTRO.fundo}`}><Ic className="size-4" /></span>
      {legenda}
    </span></legend>
    <div className="grid grid-cols-5 gap-2">
      {[1, 2, 3, 4, 5].map((v) => {
        const cor = COR_FAIXA[faixaNota(v)]
        return <button key={v} type="button" aria-pressed={valor === v} aria-label={`${rotulo} ${v}`}
          className={`min-h-12 rounded-xl border px-0 text-base font-semibold ${valor === v ? cor.notaMarcada : cor.nota}`}
          onClick={() => escolher(v)}>{v}</button>
      })}
    </div>
    <div className="mt-1 flex justify-between text-xs"><span className={COR_FAIXA.baixa.texto}>1 · {ruim}</span><span className={COR_FAIXA.boa.texto}>5 · {bom}</span></div>
    <p aria-live="polite" className={`mt-1 min-h-4 text-xs font-semibold ${f ? COR_FAIXA[f].texto : ''}`}>{f ? `${valor}: ${palavraFaixa(id, f)}` : ''}</p>
  </fieldset>
}
