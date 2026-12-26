// Prazos dos vídeos privados (#253/#275). Puro e sem imports: o app testa a mesma regra de datas. Prazo é exclusivo:
// a partir dele o vídeo não toca.
export const DIA_MS = 86_400_000
// Upload que não terminou em 24 h é apagado (órfão). Vídeo pronto fica RETENCAO_DIAS e depois é apagado; o histórico
// (documento no Firestore, texto e marcações) continua.
export const ORFAO_MS = 24 * 3600_000
export const RETENCAO_DIAS = 60
export const SEM_RESPOSTA_MS = RETENCAO_DIAS * DIA_MS
export const RESPOSTA_MS = 168 * 3600_000 // vídeo do aluno depois da 1ª orientação

// Primeiro instante depois de 23:59:59 do último dia do ciclo em São Paulo (UTC−3 fixo; mesma regra de fimISO).
export function fimCiclo(inicio: unknown, semanas: unknown): number | null {
  if (typeof inicio !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return null
  if (!Number.isInteger(semanas) || (semanas as number) < 1 || (semanas as number) > 52) return null
  const t = Date.parse(`${inicio}T03:00:00Z`)
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== inicio) return null
  return t + 7 * (semanas as number) * DIA_MS
}

export type BasePrazo = { tipo: 'execucao' | 'orientacao'; criadoEm: number; completo: boolean; prontoEm?: number; primeiraRespostaEm?: number; fimCiclo?: number }

export function prazoDe(m: BasePrazo): number {
  if (!m.completo) return m.criadoEm + ORFAO_MS
  // Registro anterior a prontoEm: a hora da confirmação não foi guardada, então vale só o alarme gravado nela.
  if (m.prontoEm === undefined) return Infinity
  const corte = m.prontoEm + SEM_RESPOSTA_MS
  if (m.tipo === 'orientacao') return m.fimCiclo ?? corte
  const r = m.primeiraRespostaEm
  return r !== undefined && r < corte ? r + RESPOSTA_MS : corte
}

// Novo prazo da orientação quando o ciclo muda. `editadoEm` = updateTime do meso (servidor). Passado o prazo guardado,
// só vale edição gravada antes dele: reabrir depois nunca ressuscita o vídeo.
export function prazoDoCiclo(guardado: number, novo: number | null, editadoEm: number, agora: number): number {
  if (novo === null) return agora
  return agora < guardado || editadoEm < guardado ? novo : guardado
}

// Nova tentativa quando o Firestore não responde com clareza.
export const ESPERA_MAX = 6 * 3600_000
export const espera = (tentativa: number) => Math.min(60_000 * 2 ** tentativa, ESPERA_MAX)
