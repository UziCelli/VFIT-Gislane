import { DIAS_CURTOS, DIAS_LONGOS, type Horario } from '../../lib/aulas'
import { PERIODOS, type PeriodoId } from '../../lib/painelHorarios'
import { classesOpcao } from '../../ui'

// ativo = marcado (cor da marca); livre = disponível; off = visível mas bloqueado; oculto = não aparece (vira "—" se a coluna fica vazia).
// recomendado = livre com destaque (ex.: perto da última avaliação).
export type EstadoHorario = 'ativo' | 'livre' | 'recomendado' | 'off' | 'oculto'

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// Painel estilo cartaz: um cartão por período (Manhã/Tarde/Noite), uma coluna por dia e os horários como botões grandes.
// `dias` na ordem das colunas; `linhas` = horas de cada período; sem `onToque` os botões são só leitura.
export default function PainelHorarios({ dias, linhas, estado, onToque, rotulo, mostrarVazios = false }: {
  dias: number[]
  linhas: Record<PeriodoId, string[]>
  estado: (h: Horario) => EstadoHorario
  onToque?: (h: Horario) => void
  rotulo?: (h: Horario) => string // texto do botão (padrão: a hora)
  mostrarVazios?: boolean // modo edição: mostra o período mesmo sem botão visível
}) {
  const curto = dias.length > 4
  return (
    <div className="space-y-3">
      {PERIODOS.map((p) => {
        const colunas = dias.map((dia) => linhas[p.id].map((hora) => ({ dia, hora })).filter((h) => estado(h) !== 'oculto'))
        if (!mostrarVazios && colunas.every((c) => c.length === 0)) return null
        return (
          <section key={p.id} aria-label={p.titulo} className="rounded-2xl border border-white/10 bg-white/5 p-3">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide text-slate-100">
              <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-red-500" />
              {p.titulo}
            </h3>
            <div className="overflow-x-auto">
              <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${dias.length}, minmax(${curto ? 3.75 : 4.5}rem, 1fr))` }}>
                {dias.map((dia, i) => (
                  <div key={dia} className="flex flex-col items-stretch gap-2">
                    <p className="text-center text-xs font-bold text-slate-300">{cap(curto ? DIAS_CURTOS[dia] : DIAS_LONGOS[dia])}</p>
                    {colunas[i].length === 0 ? (
                      <p className="py-2 text-center text-slate-500">—</p>
                    ) : (
                      colunas[i].map((h) => {
                        const e = estado(h)
                        const texto = rotulo ? rotulo(h) : h.hora
                        return (
                          <button
                            key={h.hora}
                            type="button"
                            aria-label={`${DIAS_LONGOS[dia]} ${h.hora}${e === 'recomendado' ? ' recomendado' : ''}`}
                            aria-pressed={onToque ? e === 'ativo' : undefined}
                            disabled={!onToque || e === 'off'}
                            className={`min-h-11 rounded-2xl px-1 text-sm tabular-nums ${e === 'recomendado' ? 'border-2 border-emerald-400 bg-emerald-500/20 font-bold text-emerald-100' : classesOpcao(e === 'ativo')} ${e === 'off' ? 'opacity-40' : ''}`}
                            onClick={() => onToque?.(h)}
                          >
                            {texto}
                          </button>
                        )
                      })
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>
        )
      })}
    </div>
  )
}
