import type { EstadoTreino } from './resumoSemana'

// Selo do estado de um treino na semana do coach: símbolo + palavra (nunca só cor), mesmas cores dos sinais da Evolução.
const ESTILO: Record<EstadoTreino, { simbolo: string; texto: string; chip: string }> = {
  feitoHoje: { simbolo: '✓', texto: 'Feito hoje', chip: 'bg-emerald-500/15 text-emerald-300' },
  feito: { simbolo: '✓', texto: 'Feito', chip: 'bg-emerald-500/15 text-emerald-300' },
  treinando: { simbolo: '●', texto: 'Treinando hoje', chip: 'bg-amber-500/15 text-amber-200' },
  aFazer: { simbolo: '○', texto: 'A fazer', chip: 'bg-slate-800 text-slate-300' },
  naoFeito: { simbolo: '–', texto: 'Não feito', chip: 'bg-slate-800 text-slate-400' },
}

export default function SeloEstado({ estado }: { estado: EstadoTreino }) {
  const e = ESTILO[estado]
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${e.chip}`}>
      <span aria-hidden>{e.simbolo}</span>
      <span>{e.texto}</span>
    </span>
  )
}
