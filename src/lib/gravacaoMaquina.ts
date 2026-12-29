// O único caminho que liga a escrita do aparelho por série (#533/#527) às gravações de carga do treino.
// DESLIGADO: só VITE_MAQUINA_POR_SERIE='1' liga. Gates para ligar: docs/epico-527/escrita.md.
import { deleteField, type FieldValue } from 'firebase/firestore'
import type { Meso } from '../engine/tipos'
import type { RegistroDoc } from './conversores'
import { escritaDaMaquina } from './escritaMaquina'
import { maquinaUsada } from './maquinas'
import { registrarErro } from './log'

export const MAQUINA_POR_SERIE = import.meta.env.VITE_MAQUINA_POR_SERIE === '1'

type Trecho = { maquinas: Record<string, Record<string, string | FieldValue>> }
// Recebe as cargas que vão numa gravação ([coluna 0-based, total ou null = apagar]) e devolve o pedaço de `maquinas` dela.
export type AparelhoNaGravacao = (slotId: string, escritas: [coluna: number, carga: number | null][]) => Trecho | undefined

// Um por treino e por render: guarda o que já mandou, para uma gravação seguida de outra (antes do próximo snapshot)
// não desfazer a anterior. `registro` é o do aparelho (com a fila offline). Nunca lê nem grava nada por conta própria.
export function acompanharMaquinas(meso: Pick<Meso, 'prescricoesRegistradas' | 'sessoes'>, semana: number, treino: number, registro: Pick<RegistroDoc, 'cargas' | 'maquinas'> | undefined): AparelhoNaGravacao {
  if (!MAQUINA_POR_SERIE) return () => undefined
  const cargas: NonNullable<RegistroDoc['cargas']> = { ...registro?.cargas }
  const maquinas: NonNullable<RegistroDoc['maquinas']> = { ...registro?.maquinas }
  return (slotId, escritas) => {
    // O aparelho é extra: qualquer falha aqui e a carga segue como sem ele.
    try {
      const aparelho = maquinaUsada(meso, semana, treino, slotId) // o do treino, nunca o do plano
      const campos: Record<string, string | FieldValue> = {}
      for (const [coluna, carga] of escritas) {
        const r = escritaDaMaquina({ cargas, maquinas }, slotId, coluna, carga, aparelho)
        cargas[slotId] = { ...cargas[slotId], [`s${coluna + 1}`]: carga }
        if (!('maquinas' in r)) continue
        const estado: Record<string, unknown> = { ...maquinas[slotId] }
        for (const [campo, valor] of Object.entries(r.maquinas[slotId])) {
          campos[campo] = valor ?? deleteField()
          if (valor == null) delete estado[campo]
          else estado[campo] = valor
        }
        maquinas[slotId] = estado as (typeof maquinas)[string]
      }
      return Object.keys(campos).length ? { maquinas: { [slotId]: campos } } : undefined // mapa vazio no merge apagaria o campo inteiro
    } catch (e) {
      registrarErro('gravacao', `aparelho: ${e}`, e)
      return undefined
    }
  }
}
