import { useSyncExternalStore } from 'react'
import { numeroNaTela } from './descanso'

// Treinos iniciados e ainda não concluídos neste aparelho: o aluno tem 1; o coach, 1 por aluno do presencial.
// Alimenta a bolha flutuante (BolhaTreino) quando a pessoa sai da tela do treino.
export type Andamento = {
  uid: string // aluno dono do treino
  nome: string
  rota: string // rota para voltar ao treino
  fimEm: number | null // descanso rodando: instante do fim (ms)
  pausadoRestante: number | null // descanso pausado: segundos que faltam
  total: number // duração do descanso (s), para o anel de progresso
  iso?: boolean // a contagem é a série isométrica, não o descanso (a bolha diz "Isometria")
  exata?: boolean // treino em foco: a isometria só mostra 0 no prazo (ver `numeroNaTela`)
}

export function criarEmAndamento() {
  let lista: Andamento[] = []
  const ouvintes = new Set<() => void>()
  const emitir = () => ouvintes.forEach((o) => o())
  return {
    ler: () => lista,
    assinar: (o: () => void) => {
      ouvintes.add(o)
      return () => { ouvintes.delete(o) }
    },
    registrar: (a: Andamento) => {
      const atual = lista.find((x) => x.uid === a.uid)
      if (atual && (Object.keys(a) as (keyof Andamento)[]).every((k) => atual[k] === a[k])) return
      lista = [...lista.filter((x) => x.uid !== a.uid), a]
      emitir()
    },
    remover: (uid: string) => {
      if (!lista.some((x) => x.uid === uid)) return
      lista = lista.filter((x) => x.uid !== uid)
      emitir()
    },
  }
}

const global = criarEmAndamento()
export const registrarAndamento = global.registrar
export const removerAndamento = global.remover
export const useEmAndamento = () => useSyncExternalStore(global.assinar, global.ler, global.ler)

// Segundos que faltam do descanso (null = sem descanso): pausado vale o que ficou; rodando, o relógio.
export const restanteDe = (a: Andamento, agora: number) => {
  const falta = a.pausadoRestante ?? (a.fimEm != null ? (a.fimEm - agora) / 1000 : null)
  const r = falta == null ? 0 : numeroNaTela(falta, !!(a.exata && a.iso))
  return r > 0 ? r : null
}
// Nome da contagem na bolha: isometria e descanso são ações diferentes (#362).
export const nomeContagem = (a: Pick<Andamento, 'iso'>) => (a.iso ? 'Isometria' : 'Descanso')
