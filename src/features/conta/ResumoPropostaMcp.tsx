import { useState } from 'react'
import { analisarProgressao } from '../../engine'
import { Botao, campoBase } from '../../ui'
import GraficoVolume from '../coach/meso/GraficoVolume'
import { letraTreino, type ResumoProposta } from './resumoProposta'

const MARCADOR = {
  entrou: ['+', 'Entra', 'text-emerald-300'],
  saiu: ['−', 'Sai', 'text-red-300'],
  moveu: ['~', 'Ordem', 'text-slate-300'],
  trocou: ['~', 'Troca', 'text-amber-300'],
  ajusta: ['~', 'Ajusta', 'text-slate-300'],
} as const

function Cartaozinho({ marca, titulo, apoio }: { marca: keyof typeof MARCADOR; titulo: string; apoio?: string }) {
  const [sinal, palavra, cor] = MARCADOR[marca]
  return <li className="flex gap-3 rounded-xl border border-slate-700 p-3">
    <span aria-hidden className={`w-4 shrink-0 text-center text-base font-bold ${cor}`}>{sinal}</span>
    <div className="min-w-0 space-y-0.5">
      <p className="text-sm font-semibold text-slate-100"><span className="sr-only">{palavra}: </span>{titulo}</p>
      {apoio && <p className="text-xs text-slate-400">{apoio}</p>}
    </div>
  </li>
}

const tituloMudanca = (m: ResumoProposta['mudancas'][number]) => {
  if (m.tipo === 'moveu') return `${m.nome}: ${m.detalhe}`
  if (m.tipo === 'trocou') return `${m.de} → ${m.nome}${m.detalhe ? ` (${m.detalhe})` : ''}${m.semanas ? ` · ${m.semanas}` : ''}`
  return m.semanas ? `${m.nome} — só ${m.semanas}` : m.nome
}

// Só o que mudou em relação ao treino atual; o motivo do assistente fica em texto menor.
export function OQueMudou({ r }: { r: ResumoProposta }) {
  const vazio = !r.mudancas.length && !r.prescricao.length && !r.metodos.length && !r.configuracao.length && !r.generico
  return <section className="space-y-2">
    <h3 className="text-base font-bold">O que mudou</h3>
    {vazio ? <p className="text-sm text-slate-300">Nenhuma mudança nos exercícios.</p> : <ul className="space-y-2">
      {r.mudancas.map((m, i) => <Cartaozinho key={`m${i}`} marca={m.tipo} titulo={tituloMudanca(m)} apoio={[`Treino ${letraTreino(m.treino)}`, m.motivo].filter(Boolean).join(' · ')} />)}
      {r.prescricao.map((p, i) => <Cartaozinho key={`p${i}`} marca="ajusta" titulo={`${p.nome}: ${p.texto}`} apoio={`Treino ${letraTreino(p.treino)}`} />)}
      {r.metodos.map((x, i) => <Cartaozinho key={`t${i}`} marca="ajusta" titulo={`${x.nome}: ${x.texto}`} apoio={`Treino ${letraTreino(x.treino)} · método`} />)}
      {r.generico && <Cartaozinho marca="ajusta" titulo="Outras alterações — veja semana a semana" />}
      {r.configuracao.map((c, i) => <Cartaozinho key={`c${i}`} marca="ajusta" titulo={c} />)}
    </ul>}
  </section>
}

export function Progressao({ r }: { r: ResumoProposta }) {
  const { antes, depois, frase } = r.progressao
  return <section className="space-y-1">
    <h3 className="text-base font-bold">Progressão</h3>
    <p className="text-sm text-slate-200">{frase}</p>
    <GraficoVolume antes={antes?.length === depois.length ? antes : depois} depois={depois} analise={analisarProgressao(depois)} />
  </section>
}

// Barras simples: cinza = treino atual, cor da marca = proposta; os números ficam escritos.
export function SeriesPorGrupo({ r }: { r: ResumoProposta }) {
  if (!r.grupos.length) return null
  const max = Math.max(1, ...r.grupos.flatMap((g) => [g.antes ?? 0, g.depois]))
  const comAntes = r.grupos.some((g) => g.antes !== null)
  return <section className="space-y-2">
    <div>
      <h3 className="text-base font-bold">Séries por músculo</h3>
      <p className="text-xs text-slate-400">Por semana, na semana {r.semanaGrupos}{comAntes && ' · cinza: atual · cor: proposta'}</p>
    </div>
    <ul className="space-y-2">{r.grupos.map((g) => <li key={g.musculo} className="space-y-1">
      <div className="flex justify-between gap-2 text-sm"><span>{g.musculo}</span><span className="font-semibold">{comAntes ? `${g.antes} → ${g.depois}` : g.depois}</span></div>
      {comAntes && <div className="h-1.5 rounded-full bg-slate-800"><div className="h-full rounded-full bg-slate-500" style={{ width: `${((g.antes ?? 0) / max) * 100}%` }} /></div>}
      <div className="h-1.5 rounded-full bg-slate-800"><div className="h-full rounded-full bg-marca-400" style={{ width: `${(g.depois / max) * 100}%` }} /></div>
    </li>)}</ul>
  </section>
}

export type Comentarios = Record<string, { nome: string; texto: string }>

// Lista compacta por treino. Tocar num exercício abre o comentário que vai no pedido de ajustes.
export function TreinoPorDia({ r, comentarios, onComentar }: { r: ResumoProposta; comentarios?: Comentarios; onComentar?: (slotId: string, nome: string, texto: string | null) => void }) {
  // Expandir é só visual: recolher não apaga o comentário (só o botão Remover ou o campo vazio).
  const [abertos, setAbertos] = useState<string[]>([])
  const alternar = (slotId: string) => setAbertos((a) => (a.includes(slotId) ? a.filter((x) => x !== slotId) : [...a, slotId]))
  return <section className="space-y-3">
    <div>
      <h3 className="text-base font-bold">Treino por dia</h3>
      {onComentar && <p className="text-xs text-slate-400">Toque num exercício para comentar e pedir ajuste.</p>}
    </div>
    {r.treinos.map((t) => <div key={t.treino} className="space-y-1">
      <h4 className="text-sm font-bold text-slate-100">Treino {t.letra}</h4>
      {t.exercicios.length === 0 && <p className="text-sm text-slate-400">Sem exercícios.</p>}
      <ul className="space-y-1">{t.exercicios.map((e) => {
        const texto = comentarios?.[e.slotId]?.texto ?? ''
        const aberto = abertos.includes(e.slotId)
        return <li key={e.slotId} className="rounded-lg border border-slate-800">
          <button type="button" disabled={!onComentar} aria-expanded={aberto} onClick={() => alternar(e.slotId)} className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-left text-sm">
            <span>{e.nome}</span>
            <span className="flex shrink-0 items-center gap-1.5 text-xs">
              {e.marca && <span className="rounded-full border border-slate-600 px-2 text-slate-200">{e.marca}</span>}
              {texto.trim() && <span className="text-amber-300">comentado</span>}
            </span>
          </button>
          {aberto && <div className="px-3 pb-3"><textarea aria-label={`Comentário sobre ${e.nome}`} maxLength={300} rows={2} value={texto} onChange={(ev) => onComentar?.(e.slotId, e.nome, ev.target.value)} placeholder="O que ajustar neste exercício?" className={`${campoBase} w-full p-2 text-sm`} />{texto && <Botao tipo="fantasma" className="mt-1" onClick={() => onComentar?.(e.slotId, e.nome, null)}>Remover comentário</Botao>}</div>}
        </li>
      })}</ul>
    </div>)}
  </section>
}
