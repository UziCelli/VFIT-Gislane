// Desconectar por falta de uso: coach 7 dias, aluno 30 dias (04/11/2026, pedido do Victor).
// Antes: coach 20 min e aluno 4 h; fechar o app e voltar depois pedia login (e o 2FA do coach) de novo.
// O 2FA só volta a ser pedido em aparelho novo, depois de "Sair" ou de uma semana sem abrir o app.
import { useEffect, useRef, useState } from 'react'
import { waitForPendingWrites } from 'firebase/firestore'
import { db } from './firebase'
import { sair } from './acoes'

export const LIMITE_MIN = { coach: 7 * 24 * 60, aluno: 30 * 24 * 60 } as const
const ATIVIDADE = 'forca-ultima-atividade'
export const AVISO_SAIU = 'forca-saiu-inatividade'

// Sem marca (0: navegador sem armazenamento) não conta como expirado: antes derrubava o login na hora.
export const expirou = (ultima: number, agora: number, papel: keyof typeof LIMITE_MIN) =>
  ultima > 0 && agora - ultima >= LIMITE_MIN[papel] * 60_000

const lerUltima = () => {
  try {
    return Number(localStorage.getItem(ATIVIDADE)) || 0
  } catch {
    return 0
  }
}
// Também chamado ao enviar o login: sem isso, a marca velha da sessão anterior derrubava o login novo na hora.
export const marcar = (t = Date.now()) => {
  try {
    localStorage.setItem(ATIVIDADE, String(t))
  } catch {
    /* sem armazenamento */
  }
}

// Cronômetro de descanso rodando (fimEm no futuro) conta como uso.
const cronometroRodando = () => {
  try {
    // Chave única antiga ou uma por aluno ('forca-descanso:<id>', presencial).
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k !== 'forca-descanso' && !k?.startsWith('forca-descanso:')) continue
      const s = JSON.parse(localStorage.getItem(k) ?? 'null')
      if (typeof s?.fimEm === 'number' && s.fimEm > Date.now()) return true
    }
    return false
  } catch {
    return false
  }
}

// Treino em andamento neste aparelho conta como uso, com teto de 3 h (treino esquecido não segura o login para sempre).
const TREINO = 'forca-treino-andamento'
const TETO_TREINO_MS = 3 * 60 * 60_000
type Armazem = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
export function treinoEmAndamento(agora: number, arm?: Armazem) {
  try {
    const s = JSON.parse((arm ?? localStorage).getItem(TREINO) ?? 'null')
    return typeof s?.ate === 'number' && agora < s.ate
  } catch {
    return false
  }
}
export function marcarTreino(inicio = Date.now(), arm?: Armazem) {
  try {
    ;(arm ?? localStorage).setItem(TREINO, JSON.stringify({ inicio, ate: inicio + TETO_TREINO_MS }))
  } catch {
    /* sem armazenamento */
  }
}
export function limparTreino(arm?: Armazem) {
  try {
    ;(arm ?? localStorage).removeItem(TREINO)
  } catch {
    /* sem armazenamento */
  }
}

// Devolve true se há aviso "conecte-se" na tela.
export function useInatividade(papel: keyof typeof LIMITE_MIN) {
  const [aviso, setAviso] = useState(false)
  const saindo = useRef(false)
  useEffect(() => {
    if (!lerUltima() || !expirou(lerUltima(), Date.now(), papel)) marcar() // 1ª vez ou ainda válido
    const atividade = () => marcar()
    const volta = () => {
      if (document.visibilityState === 'visible') conferir(true)
    }
    async function conferir(voltou = false) {
      if (cronometroRodando() || treinoEmAndamento(Date.now())) marcar()
      if (saindo.current) return
      if (!expirou(lerUltima(), Date.now(), papel)) {
        if (voltou) marcar() // voltar ao app conta como uso (só se ainda não expirou)
        setAviso(false)
        return
      }
      saindo.current = true
      // Só sai com tudo enviado; sem internet, avisa e tenta de novo na próxima conferência.
      const ok = await Promise.race([
        waitForPendingWrites(db).then(() => true, () => false),
        new Promise<boolean>((r) => setTimeout(() => r(false), 5000)),
      ])
      if (!ok) {
        saindo.current = false
        setAviso(true)
        return
      }
      try {
        localStorage.setItem(AVISO_SAIU, '1')
      } catch {
        /* ignora */
      }
      sair().catch(() => { saindo.current = false; setAviso(true) })
    }
    const ev = ['pointerdown', 'keydown', 'scroll'] as const
    ev.forEach((e) => addEventListener(e, atividade, { passive: true, capture: true }))
    document.addEventListener('visibilitychange', volta)
    const t = setInterval(() => conferir(), 30_000)
    conferir()
    return () => {
      ev.forEach((e) => removeEventListener(e, atividade, true))
      document.removeEventListener('visibilitychange', volta)
      clearInterval(t)
    }
  }, [papel])
  return aviso
}
