import { useState } from 'react'
import { notaVolume } from '../../../lib/evolucao'
import { grupoSeletor, PilulaSeletora, segmento } from '../../../ui'
import type { BlocoHistorico } from './resumoVolume'

// Histórico por semana de todos os mesos do aluno. Uma unidade por aba: reps (prescrito x feito) ou kg × reps feitos.
const H = 190
const M = { e: 53, d: 16, c: 22, b: 24 }
const fmt = (n: number) => Math.round(n).toLocaleString('pt-BR')

function passo(faixa: number) {
  const bruto = faixa / 3 || 1
  const p = 10 ** Math.floor(Math.log10(bruto))
  return ([1, 2, 5, 10].find((m) => m * p >= bruto) ?? 10) * p
}

type Ponto = { v: number | null; bloco: number }

// "M…L…" com quebra onde falta valor.
const caminho = (pts: Ponto[], x: (i: number) => number, y: (v: number) => number, liga: (i: number) => boolean = () => true) => {
  let d = ''
  let anterior = false
  pts.forEach((p, i) => {
    if (p.v == null) return void (anterior = false)
    d += `${anterior && liga(i) ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`
    anterior = true
  })
  return d
}

export default function GraficoVolumeHistorico({ blocos, carga = false }: { blocos: BlocoHistorico[]; carga?: boolean }) {
  const [aba, setAba] = useState<'reps' | 'kg'>(carga ? 'kg' : 'reps')
  const [selecao, setSel] = useState<number | null>(null)
  const semanas = blocos.flatMap((b, bi) => b.prescrito.map((_, w) => ({ bloco: bi, semana: w + (b.primeira ?? 1) })))
  const n = semanas.length
  if (!n) return null
  const W = Math.max(360, n * 22 + 60)
  const sel = selecao !== null && selecao < n ? selecao : carga ? n - 1 : null

  const prescrito: Ponto[] = blocos.flatMap((b, bi) => b.prescrito.map((v) => ({ v, bloco: bi })))
  const feito: Ponto[] = blocos.flatMap((b, bi) => b.feito.map((v) => ({ v, bloco: bi })))
  const kg: Ponto[] = blocos.flatMap((b, bi) => b.kg.map((v) => ({ v, bloco: bi })))
  const principal = aba === 'reps' ? feito : kg
  // #528: em kg, a linha só liga semanas comparáveis (completas, sem série de fora e na mesma escala).
  const cobertura = blocos.flatMap(b => b.kg.map((_, w) => ({ parcial: !!(b.faltaTreino?.[w] || b.lacunas?.[w]?.length || b.sem?.[w]), aberta: !!(b.faltaTreino?.[w] || b.sem?.[w]), lacunas: [...(b.lacunas?.[w] ?? [])].sort().join(), estimado: b.estimado?.[w] ?? 0, escalas: [...(b.escalas?.[w] ?? [])].sort().join() })))
  const liga = (i: number) => aba === 'reps' || (!!cobertura[i - 1] && !cobertura[i].aberta && !cobertura[i - 1].aberta && cobertura[i].lacunas === cobertura[i - 1].lacunas &&
    (!(cobertura[i].estimado || cobertura[i - 1].estimado) || cobertura[i].escalas === cobertura[i - 1].escalas))
  const todos = [...principal, ...(aba === 'reps' ? prescrito : [])].flatMap((p) => (p.v == null ? [] : [p.v]))
  const max = Math.max(1, ...todos)
  const p = passo(max)
  const y1 = Math.ceil(max / p) * p
  const ticks = Array.from({ length: Math.round(y1 / p) + 1 }, (_, i) => i * p)
  const x = (i: number) => (n === 1 ? (M.e + W - M.d) / 2 : M.e + (i * (W - M.e - M.d)) / (n - 1))
  const y = (v: number) => M.c + ((y1 - v) * (H - M.c - M.b)) / y1
  const coluna = (W - M.e - M.d) / Math.max(n - 1, 1)
  const inicios = blocos.reduce<number[]>((a, b, i) => [...a, i ? a[i - 1] + blocos[i - 1].prescrito.length : 0], [])

  // Prescrito: um traço por meso; o do rascunho (atual) fica tracejado.
  const tracosPrescrito = blocos.map((b, bi) => {
    const pts = prescrito.map((q) => (q.bloco === bi ? q : { v: null, bloco: bi }))
    return <path key={bi} d={caminho(pts, x, y)} fill="none" className="stroke-slate-400" strokeWidth={2} strokeLinejoin="round" strokeDasharray={b.atual ? '4 4' : undefined} />
  })

  const detalhe = (i: number) => {
    const { bloco, semana } = semanas[i]
    const rot = `${blocos[bloco].rotulo} S${semana}`
    const b = blocos[bloco], w = semana - (b.primeira ?? 1)
    const nota = notaVolume(b.estimado?.[w], b.sem?.[w], (kg[i].v ?? 0) - (b.estimado?.[w] ?? 0))
    const valor = kg[i].v == null ? (b.sem?.[w] ? '— sem equivalência' : 'sem registro') : `${b.estimado?.[w] ? '≈ ' : ''}${fmt(kg[i].v!)} kg`
    if (aba === 'kg') return `${rot}: ${valor}${nota ? ` · ${nota}` : ''}${b.faltaTreino?.[w] || b.lacunas?.[w]?.length ? ' · semana parcial ou em andamento' : ''}`
    return `${rot}: prescrito ${fmt(prescrito[i].v ?? 0)} · feito ${feito[i].v == null ? '—' : fmt(feito[i].v!)}`
  }

  return (
    <div className="mt-3 space-y-2" data-testid="grafico-historico">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold">Histórico por semana</span>
        <div className={`${grupoSeletor} grid-cols-2`}>
          <PilulaSeletora indice={aba === 'reps' ? 0 : 1} />
          <button type="button" className={segmento} aria-pressed={aba === 'reps'} onClick={() => setAba('reps')}>Reps</button>
          <button type="button" className={segmento} aria-pressed={aba === 'kg'} onClick={() => setAba('kg')}>Vol. (kg)</button>
        </div>
      </div>
      <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Selecionar semana com as setas" onKeyDown={e => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') setSel(Math.max(0, Math.min(n - 1, (sel ?? 0) + (e.key === 'ArrowRight' ? 1 : -1))))
      }}>
        <svg style={{ minWidth: W > 360 ? W : undefined }} key={aba} viewBox={`0 0 ${W} ${H}`} className="entra-conteudo mx-auto w-full max-w-lg select-none" role="img" aria-label={aba === 'reps' ? 'Reps prescritas e feitas por semana' : 'Volume em kg feito por semana'}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.e} x2={W - M.d} y1={y(t)} y2={y(t)} className="stroke-slate-800" strokeWidth={1} />
              <text x={M.e - 6} y={y(t) + 3} textAnchor="end" className="fill-slate-400 text-[12px]">{fmt(t)}</text>
            </g>
          ))}
          {inicios.map((ini, bi) => (
            <g key={bi}>
              {bi > 0 && <line x1={x(ini) - coluna / 2} x2={x(ini) - coluna / 2} y1={M.c - 4} y2={H - M.b} className="stroke-slate-600" strokeWidth={1} strokeDasharray="2 3" />}
              <text x={Math.min(x(ini), W - 26)} y={M.c - 8} className="fill-slate-400 text-[12px]">{blocos[bi].rotulo}</text>
            </g>
          ))}
          {semanas.map((s, i) => (
            <text key={i} x={x(i)} y={H - 6} textAnchor="middle" className={`text-[12px] ${sel === i ? 'fill-slate-200' : 'fill-slate-400'}`}>{s.semana}</text>
          ))}
          {sel !== null && <line x1={x(sel)} x2={x(sel)} y1={M.c} y2={H - M.b} className="stroke-slate-600" strokeWidth={1} />}
          {aba === 'reps' && tracosPrescrito}
          <path d={caminho(principal, x, y, liga)} fill="none" stroke="var(--color-marca-400)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
          {principal.map((q, i) => q.v != null && <circle key={i} cx={x(i)} cy={y(q.v)} r={sel === i ? 6 : 4.5} {...(aba === 'kg' && cobertura[i]?.parcial
            ? { fill: 'var(--color-slate-900)', stroke: 'var(--color-marca-400)' } : { fill: 'var(--color-marca-400)', className: 'stroke-slate-900' })} strokeWidth={2} />)}
          {semanas.map((_, i) => (
            <rect key={i} x={x(i) - coluna / 2} y={0} width={coluna} height={H} fill="transparent" onPointerEnter={() => setSel(i)} onClick={() => setSel(i)} />
          ))}
        </svg>
      </div>
      {aba === 'kg' && cobertura.some(c => c.parcial || c.estimado) && <p className="text-xs text-slate-400">≈ inclui nível estimado. Ponto vazado = semana parcial. A linha só liga semanas comparáveis.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span aria-live="polite" className="min-h-4 text-slate-200">{sel !== null ? detalhe(sel) : 'Toque numa semana para ver os números.'}</span>
        <span className="flex items-center gap-3">
          {aba === 'reps' && (
            <span className="flex items-center gap-1">
              <svg width="18" height="4" aria-hidden><line x1="0" x2="18" y1="2" y2="2" className="stroke-slate-400" strokeWidth={2} /></svg>
              Prescrito
            </span>
          )}
          <span className="flex items-center gap-1">
            <svg width="18" height="4" aria-hidden><line x1="0" x2="18" y1="2" y2="2" stroke="var(--color-marca-400)" strokeWidth={2} /></svg>
            {aba === 'reps' ? 'Feito' : 'Kg × reps feitos'}
          </span>
        </span>
      </div>
    </div>
  )
}
