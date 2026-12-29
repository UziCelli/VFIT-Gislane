// Política do piloto, aprovada em 29/12 (#527, docs/epico-527/motor.md#política-do-piloto): só o coach, só leitura.
// São escolhas conservadoras de piloto, não verdade fisiológica. Mudou número ou regra: muda a versão.
import type { Politica } from './referencia'

export const POLITICA_PILOTO: Readonly<Politica> = {
  versao: 'piloto-coach-hipertrofia-v1',
  sessoesParaConsolidar: 2,
  janelaSemanas: 4, // hoje e os 27 dias antes
  tolerancia: 0,
  saltoMaximo: 0, // sobre o pico de RM estimado, não sobre a carga proposta
  soConsolidadaVigente: true,
}
