// #527/#533 A1: a sugestão de tempo dos Alertas com a mesma proteção do passado do editor (#549). Puro, sem Firebase.
import type { Meso } from '../../../engine'
import type { RegistroDoc } from '../../../lib/conversores'
import { protegerPassado, type Protecao } from '../meso/protegerPassado'

export const NADA_EDITAVEL = 'Nada mudou: as semanas marcadas já passaram ou o treino já começou.'

// `novo` é `antes` com métodos a mais (aplicarSugestao só acrescenta): se sobrou a mesma quantidade, não há o que gravar.
export function sugestaoProtegida(antes: Meso, novo: Meso, registros: RegistroDoc[], hoje: Date): Protecao {
  const r = protegerPassado(antes, novo, registros, hoje)
  return 'meso' in r && r.meso.metodos.length === antes.metodos.length ? { bloqueio: NADA_EDITAVEL } : r
}
