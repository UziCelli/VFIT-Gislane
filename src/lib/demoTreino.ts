// Treino demo com a checagem de dor ligada à anatomia do catálogo (o motor em src/engine não importa de src/lib).
import { gerarTreinoDemo as gerar, type EntradaDemo } from '../engine/demo'
import type { Meso } from '../engine/tipos'
import { articulacoesDo } from './anatomia'

export type { EntradaDemo } from '../engine/demo'
export const gerarTreinoDemo = (entrada: EntradaDemo): Meso => gerar(entrada, articulacoesDo)
