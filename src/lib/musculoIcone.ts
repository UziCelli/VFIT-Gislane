// Ícone do músculo principal do exercício (#444): o mesmo desenho da avaliação física, com o músculo em laranja.
// Músculo principal = 1º de `principais` na anatomia do catálogo. Fora do catálogo: null (sem ícone). Funções puras.
import { REGIOES, REGIOES_EXTRA, type Vista } from '../features/avaliacao/corpoPaths'
import { anatomiaDo, MUSCULOS, type MusculoId } from './anatomia'

export type DesenhoMusculo = { vista: Vista; d: string }

// Cada músculo aponta para a região do corpo e a vista em que aparece melhor.
const DESENHO: Record<MusculoId, DesenhoMusculo> = {
  peitoral: { vista: 'frente', d: REGIOES.peito.frente! },
  'deltoide-anterior': { vista: 'frente', d: REGIOES.ombros.frente! },
  'deltoide-lateral': { vista: 'frente', d: REGIOES.ombros.frente! },
  'deltoide-posterior': { vista: 'costas', d: REGIOES.ombros.costas! },
  manguito: { vista: 'costas', d: REGIOES.ombros.costas! },
  dorsal: { vista: 'costas', d: REGIOES.costas.costas! },
  trapezio: { vista: 'costas', d: REGIOES_EXTRA.trapezio.costas },
  lombar: { vista: 'costas', d: REGIOES_EXTRA.lombar.costas },
  biceps: { vista: 'frente', d: REGIOES.bracos.frente! },
  triceps: { vista: 'costas', d: REGIOES.bracos.costas! },
  antebraco: { vista: 'frente', d: REGIOES.antebracos.frente! },
  abdomen: { vista: 'frente', d: REGIOES.abdomen.frente! },
  obliquos: { vista: 'frente', d: REGIOES.abdomen.frente! },
  gluteos: { vista: 'costas', d: REGIOES.quadril.costas! },
  abdutores: { vista: 'costas', d: REGIOES.quadril.costas! },
  quadriceps: { vista: 'frente', d: REGIOES.coxas.frente! },
  isquiotibiais: { vista: 'costas', d: REGIOES.coxas.costas! },
  adutores: { vista: 'frente', d: REGIOES_EXTRA.adutores.frente },
  panturrilha: { vista: 'costas', d: REGIOES.panturrilhas.costas! },
}

// Quadrado centrado na região, com folga de 25% (igual ao desenho do canvas). Caminhos só têm M/L com x y absolutos.
export function quadroDaRegiao(d: string): string {
  const n = d.match(/-?\d+(\.\d+)?/g)!.map(Number)
  const xs = n.filter((_, i) => i % 2 === 0)
  const ys = n.filter((_, i) => i % 2 === 1)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const lado = Math.round(Math.max(x1 - x0, y1 - y0) * 1.25)
  return `${Math.round((x0 + x1) / 2 - lado / 2)} ${Math.round((y0 + y1) / 2 - lado / 2)} ${lado} ${lado}`
}

export type IconeMusculo = DesenhoMusculo & { id: MusculoId; rotulo: string; quadro: string; outros: string[] }

export function iconeMusculo(nome: string): IconeMusculo | null {
  const a = anatomiaDo(nome)
  const id = a?.principais[0]
  if (!a || !id) return null
  const outros = [...new Set([...a.principais.slice(1), ...a.secundarios])].filter((m) => m !== id).map((m) => MUSCULOS[m])
  const des = DESENHO[id]
  return { id, rotulo: MUSCULOS[id], ...des, quadro: quadroDaRegiao(des.d), outros }
}
