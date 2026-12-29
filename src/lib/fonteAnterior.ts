// Registros de um meso já convertidos (Fonte) e o meso anterior do aluno. Funções puras, usadas pelo treino do aluno
// (carga em cinza da 1ª semana de um ciclo novo, modelo de RM) e pela sugestão de carga na semana do coach (#425).
import type { Meso } from '../engine'
import { docParaMesoSeguro, docsParaLados, docsParaRegistros, docsParaRegistrosReps, lerPc, type MesoDoc, type RegistroDoc } from './conversores'
import { comPrescricoesRegistradas } from './prescricaoRegistrada'
import { seriesDe } from './maquinaSerie'
import type { Fonte } from './treino'

// Fonte de um meso com os registros DELE (o meso volta com as prescrições registradas aplicadas).
export function fonteDe(meso: Meso, docs: readonly RegistroDoc[]): Fonte {
  const m = comPrescricoesRegistradas(meso, [...docs])
  const lista = [...docs]
  return {
    meso: m,
    registros: docsParaRegistros(lista, m),
    reps: docsParaRegistrosReps(lista),
    lados: docsParaLados(lista),
    series: seriesDe(lista),
    pcs: Object.fromEntries(lista.map((r) => [`${r.semana}-${r.treino}`, lerPc(r.pc)])),
  }
}

// Meso anterior do aluno: o de maior início antes do início do atual (doc malformado fica de fora).
export function anteriorDe(mesoId: string, inicioAtual: string, mesos: readonly (MesoDoc & { id: string })[]): { id: string; meso: Meso } | null {
  const inicio = inicioAtual.slice(0, 10)
  const ant = mesos
    .filter((x) => x.id !== mesoId)
    .flatMap((x) => { const m = docParaMesoSeguro(x); return m ? [{ id: x.id, meso: m }] : [] })
    .filter(({ meso }) => meso.inicio.slice(0, 10) < inicio)
    .sort((a, b) => b.meso.inicio.localeCompare(a.meso.inicio))[0]
  return ant ?? null
}

// O meso anterior já convertido. Sem registro nele: null (nada para comparar; sem registro também não há check-in daquele
// ciclo). `registros` pode ter os de outros mesos: só os do anterior contam.
export function mesoAnterior(
  mesoId: string,
  inicioAtual: string, // YYYY-MM-DD do meso atual
  mesos: readonly (MesoDoc & { id: string })[],
  registros: readonly (RegistroDoc & { mesoId: string })[],
): { mesoId: string; fonte: Fonte } | null {
  const ant = anteriorDe(mesoId, inicioAtual, mesos)
  const docs = ant ? registros.filter((r) => r.mesoId === ant.id) : []
  if (!ant || !docs.length) return null
  return { mesoId: ant.id, fonte: fonteDe(ant.meso, docs) }
}
