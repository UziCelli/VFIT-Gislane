import { z } from 'zod'
import { prescreverSessao, type ExercicioPrescrito, type Slot } from '../engine'
import { semanaDeVolta } from './agenda'
import type { Checkin } from './checkin'
import { docParaMeso, type MesoSalvo } from './conversores'
import { alvoDaDica, dicaDe, dicaValeParaSlot, lerDicasCarga, MAX_KG_DICA, MAX_SERIES_DICA } from './dicaCarga'
import type { RegistroEvolucao } from './evolucao'
import { fonteDe, mesoAnterior } from './fonteAnterior'
import { chaveMaquina } from './maquinas'
import { sugestaoDoExercicio } from './sugestaoCarga'
import { semanaAtual } from './treino'

const dica = z.object({
  exercicio: z.string(), doisLados: z.boolean(), maquina: z.string().nullable(),
  kg: z.array(z.number().positive().max(MAX_KG_DICA)).min(1).max(MAX_SERIES_DICA),
  assinatura: z.string(), aceitou: z.literal(false),
})
const mapa = z.record(z.string(), dica)
const esquema = z.object({ alvo: z.string().min(1).max(160), treinos: z.record(z.string(), mapa) })
export type FocoCarga = z.infer<typeof esquema>
export function lerFoco(v: unknown, semana: number): FocoCarga | null {
  if (!v || typeof v !== 'object') return null
  const foco = esquema.safeParse((v as Record<string, unknown>)[`w${semana}`]).data
  return foco && Object.values(foco.treinos).some(t => Object.keys(t).length) ? foco : null
}

// Não levar a sugestão para outra prescrição, máquina, método ou escala.
const assinatura = (e: ExercicioPrescrito) => JSON.stringify([e.n, e.reps, e.rotulo, e.slot.passoKg, e.slot.maquina && chaveMaquina(e.slot.maquina)])
export function dicaAutomatica(foco: FocoCarga | null, treino: number, e: ExercicioPrescrito) {
  const d = foco?.treinos[`t${treino}`]?.[e.slot.slotId]
  return d && d.kg.length === e.n && d.assinatura === assinatura(e) && e.polimento == null && !e.drops.length
    ? dicaValeParaSlot(d, e.slot) : null
}

type Documento = MesoSalvo & { id: string }
export function preverFoco(doc: Documento, mesos: Documento[], registros: RegistroEvolucao[], checkins: Checkin[],
  semana: number, alvo: string, incluir: (s: Slot) => boolean, hoje: Date) {
  const docs = registros.filter(r => r.mesoId === doc.id)
  const atual = fonteDe(docParaMeso(doc), docs)
  const m = atual.meso
  const anterior = mesoAnterior(doc.id, m.inicio, mesos, registros)
  const manuais = lerDicasCarga(doc.dicasCarga)
  const foco: FocoCarga = { alvo, treinos: {} }
  const linhas: { nome: string; treino: number; motivo: string; kg?: number[]; dois?: boolean }[] = []
  const estado = semanaAtual(m, hoje)
  if (estado.estado === 'depois' || semana < estado.semana || semana > m.semanas || semanaDeVolta(m, docs, hoje, semana))
    return { foco, linhas, aviso: 'Semana encerrada ou de volta. Sem aumento automático.' }
  const ultimo = checkins.find(c => c.alunoId === doc.alunoId)
  if (ultimo?.dor24h === false) return { foco, linhas, aviso: 'Há relato de dor persistente. Revise o check-in antes de aumentar.' }
  for (let t = 1; t <= m.frequencia; t++) {
    const registro = docs.find(r => r.semana === semana && r.treino === t)
    if (registro?.realizado || registro?.inicioEm || registro?.realizadoEm) continue
    for (const e of prescreverSessao(m, semana, t)?.exercicios ?? []) {
      if (!incluir(e.slot)) continue
      const item = { nome: e.slot.nome, treino: t }
      const manter = (motivo: string) => linhas.push({ ...item, motivo })
      if (dicaDe(manuais, semana, t, e.slot)) {
        manter('Vale a dica do coach.')
        continue
      }
      const r = sugestaoDoExercicio({ atual, mesoId: doc.id, semana, treino: t, pos: e.pos, checkins, anterior, foco: true })
      if (!r || registro?.pc?.[e.slot.slotId] || registro?.cargas?.[e.slot.slotId]) {
        manter('Sem séries comparáveis para aumentar.')
        continue
      }
      const origem = r.origem.anterior ? anterior?.mesoId : doc.id
      const concluido = registros.some(d => d.mesoId === origem && d.semana === r.origem.semana && d.treino === r.origem.treino && d.realizado)
      const s = r.sugestao
      if (!concluido || s.tipo === 'manter' || s.degrauGrande) {
        manter(!concluido ? 'Treino de referência incompleto.' : s.tipo === 'manter' ? s.texto : 'Degrau grande. Ajuste com o coach.')
        continue
      }
      // Só no foco, o teto de cada série em vez do primeiro degrau. Nunca extrapolar a faixa.
      const kg = s.series.map(x => x.ate)
      const d = dica.safeParse({ ...alvoDaDica(e.slot), kg, assinatura: assinatura(e), aceitou: false })
      if (!d.success || kg.length !== e.n) {
        manter('Fora da faixa de carga.')
        continue
      }
      const treino = foco.treinos[`t${t}`] ??= {}
      treino[e.slot.slotId] = d.data
      linhas.push({ ...item, motivo: s.texto, kg, dois: r.dois })
    }
  }
  return { foco, linhas, aviso: linhas.length ? '' : 'Nenhum treino pendente com essa seleção.' }
}
