// Semana à vista na lista de treinos (Hoje), lembrada para o Voltar do treino cair nela (pedido do Victor, 13/12/2026).
// A lista desmonta ao abrir um treino (aluno e presencial) e, ao voltar, abria de novo na semana padrão
// (`semanaParaAbrir`, em geral a 1ª pendente): quem olhava a semana 12 caía na semana 1.
// Só na memória desta aba, por aluno + meso, e vale 3 h: o app aberto de um dia para o outro volta à semana padrão.
const VALIDADE_MS = 3 * 3600_000
const vistas = new Map<string, { semana: number; em: number }>()
const chave = (uid: string, mesoId: string) => `${uid}|${mesoId}`

export function lembrarSemana(uid: string, mesoId: string, semana: number, agora = Date.now()) {
  if (!uid || !mesoId || !Number.isInteger(semana) || semana < 1) return
  vistas.set(chave(uid, mesoId), { semana, em: agora })
}

// Semana lembrada que ainda vale e cabe no meso (1..total); senão null (a tela usa a semana padrão).
export function semanaLembrada(uid: string, mesoId: string, total: number, agora = Date.now()): number | null {
  const v = vistas.get(chave(uid, mesoId))
  if (!v || agora - v.em > VALIDADE_MS || v.semana > total) return null
  return v.semana
}

export const esquecerSemanas = () => vistas.clear() // testes
