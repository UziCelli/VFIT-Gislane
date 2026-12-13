import { IcBateria, IcFisio, IcLua, IcMaca, IcRaio, type Icone } from '../../icones'
import type { Faixa, LinhaResumo } from '../../lib/historicoAluno'

// Cores e ícones do check-in, os mesmos na tela do coach e no formulário do aluno (13/12/2026, pedido do Victor).
// Verde = bom, amarelo = atenção, vermelho = ruim, sempre com a palavra junto (nunca só cor).
// `nota*` são do formulário: a opção marcada fica cheia e as outras só com um toque da cor, para mostrar a régua.
export const COR_FAIXA: Record<Faixa, { chip: string; texto: string; fundo: string; barra: string; nota: string; notaMarcada: string }> = {
  baixa: { chip: 'bg-red-500/20 text-red-300', texto: 'text-red-300', fundo: 'bg-red-500/15 text-red-300', barra: 'bg-red-400', nota: 'border-red-500/40 bg-slate-950 text-red-200', notaMarcada: 'border-red-400 bg-red-600 text-white' },
  media: { chip: 'bg-amber-500/20 text-amber-200', texto: 'text-amber-200', fundo: 'bg-amber-500/15 text-amber-200', barra: 'bg-amber-300', nota: 'border-amber-400/40 bg-slate-950 text-amber-100', notaMarcada: 'border-amber-300 bg-amber-400 text-slate-950' },
  boa: { chip: 'bg-emerald-500/20 text-emerald-300', texto: 'text-emerald-300', fundo: 'bg-emerald-500/15 text-emerald-300', barra: 'bg-emerald-400', nota: 'border-emerald-500/40 bg-slate-950 text-emerald-200', notaMarcada: 'border-emerald-400 bg-emerald-700 text-white' },
}
export const NEUTRO = { texto: 'text-slate-400', fundo: 'bg-slate-800 text-slate-400' }
export const ICONE_CHECKIN: Record<LinhaResumo['id'], Icone> = { recuperacao: IcFisio, sono: IcLua, estresse: IcRaio, cansaco: IcBateria, alimentacao: IcMaca }
