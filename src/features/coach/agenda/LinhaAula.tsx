import type { ReactNode } from 'react'
import { IcChevron } from '../../../icones'
import { horarioDe } from '../../../lib/aulas'
import type { Compromisso } from '../../../lib/agendaCoach'

// Linha de uma aula da agenda do coach (Início e Agenda): horário, ponto, nome + tipo, situação à direita e seta.
// Tipo (Treino, Reposição, Avaliação) fica sob o nome; a situação (Próxima, Agendada, Faltou...) fica à direita.
// Uma remarcação, por si só, não comprova presença: aula passada sem marca = "Sem registro".

export const SELO_AULA = 'rounded-full px-2 py-1 text-xs font-semibold'

export type Situacao = { texto: string; classe: string }

export function situacaoAula(x: Compromisso, agora: number, proxima: boolean): Situacao {
  if (x.riscada) return { texto: x.desm?.tipo === 'cancelada' ? 'Cancelada' : 'Desmarcou', classe: 'bg-white/10 text-slate-300' }
  if (x.desm?.tipo === 'falta') return { texto: 'Faltou', classe: 'bg-red-500/20 text-red-300' }
  if (proxima) return { texto: 'Próxima', classe: 'bg-amber-500/20 text-amber-300' }
  if (x.inicio < agora) return { texto: 'Sem registro', classe: 'bg-sky-500/15 text-sky-300' }
  return { texto: 'Agendada', classe: 'bg-sky-500/20 text-sky-300' }
}

export const tipoAula = (x: Compromisso) =>
  `${x.tipo === 'avaliacao' ? 'Avaliação' : x.reposicao ? 'Reposição' : 'Treino'}${x.remarcada && !x.riscada ? ' · Remarcada' : ''}`

// Próxima aula de hoje: a primeira que ainda não passou e não foi desmarcada.
export const proximaAula = (lista: Compromisso[], agora: number) => lista.find((x) => !x.riscada && x.inicio >= agora)

type Props = { x: Compromisso; nome: string; agora: number; proxima: boolean; extra?: ReactNode; onAbrir?: () => void; href?: string }

export function LinhaAula({ x, nome, agora, proxima, extra, onAbrir, href }: Props) {
  const s = situacaoAula(x, agora, proxima)
  const classe = 'flex min-h-14 w-full items-center gap-3 py-2 text-left text-sm'
  const miolo = (
    <>
      <span className={`w-12 shrink-0 text-base font-semibold tabular-nums ${proxima ? 'text-amber-300' : ''} ${x.riscada ? 'line-through opacity-60' : ''}`}>{horarioDe(x.inicio).hora}</span>
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${proxima ? 'bg-amber-300' : 'bg-slate-500'}`} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{nome}</span>
        <span className="block truncate text-xs text-slate-400">{tipoAula(x)}</span>
        {extra}
      </span>
      <span className={`${SELO_AULA} shrink-0 ${s.classe}`}>{s.texto}</span>
      <IcChevron className="size-4 shrink-0 text-slate-400" />
    </>
  )
  return href ? <a href={href} className={classe}>{miolo}</a> : <button type="button" onClick={onAbrir} className={classe}>{miolo}</button>
}
