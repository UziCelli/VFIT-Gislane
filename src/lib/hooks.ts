import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import {
  doc,
  onSnapshot,
  queryEqual,
  refEqual,
  type DocumentReference,
  type FirestoreError,
  type Query,
} from 'firebase/firestore'
import type { Usuario } from './acesso'
import { aoVoltar } from './voltar'
import { auth, db } from './firebase'

interface Estado<T> {
  dados: T
  carregando: boolean
  erro: FirestoreError | null
  pendente: boolean // há gravação local ainda não confirmada pelo servidor
  cache: boolean // dados só do aparelho (o servidor ainda não confirmou)
  de?: unknown // consulta que trouxe `dados`: trocou o alvo, o que está aqui ainda é da anterior (ou de nenhuma)
}

// Veio inteiro do servidor, da consulta de agora. Sem consulta (null) ou ainda não iniciada: não.
export const confirmada = (e: Estado<unknown>, alvo: unknown) => !!alvo && e.de === alvo && !e.carregando && !e.erro && !e.cache && !e.pendente

// Mantém a mesma referência enquanto o alvo for igual: evita reinscrever a cada render
// quando a tela cria doc()/query() sem useMemo.
function useEstavel<T>(v: T | null, igual: (a: T, b: T) => boolean) {
  const r = useRef(v)
  if (v !== r.current && !(v && r.current && igual(v, r.current))) r.current = v
  return r.current
}

export function useDoc<T>(ref: DocumentReference | null): Estado<T | null> & { confirmada: boolean } {
  const alvo = useEstavel(ref, refEqual)
  const [e, setE] = useState<Estado<T | null>>({ dados: null, carregando: !!alvo, erro: null, pendente: false, cache: false })
  useEffect(() => {
    if (!alvo) return setE({ dados: null, carregando: false, erro: null, pendente: false, cache: false })
    setE((x) => ({ ...x, carregando: true }))
    return onSnapshot(
      alvo,
      { includeMetadataChanges: true },
      (s) => setE({ dados: s.exists() ? (s.data() as T) : null, carregando: false, erro: null, pendente: s.metadata.hasPendingWrites, cache: s.metadata.fromCache, de: alvo }),
      (erro) => setE({ dados: null, carregando: false, erro, pendente: false, cache: false }),
    )
  }, [alvo])
  return useMemo(() => ({ ...e, confirmada: confirmada(e, alvo) }), [e, alvo])
}

// `recarregar`: depois de um erro de leitura, inscreve de novo (botão "Tentar de novo").
export function useLista<T>(q: Query | null): Estado<(T & { id: string })[]> & { confirmada: boolean; recarregar: () => void } {
  const alvo = useEstavel<Query>(q, (a, b) => queryEqual(a, b))
  const [e, setE] = useState<Estado<(T & { id: string })[]>>({ dados: [], carregando: !!alvo, erro: null, pendente: false, cache: false })
  const [tentativa, setTentativa] = useState(0)
  useEffect(() => {
    if (!alvo) return setE({ dados: [], carregando: false, erro: null, pendente: false, cache: false })
    setE((x) => ({ ...x, carregando: true }))
    return onSnapshot(
      alvo,
      { includeMetadataChanges: true },
      (s) =>
        setE((x) => {
          // Só a confirmação do servidor mudou (nenhum documento mudou): mantém a mesma lista, senão todo
          // useMemo que depende dela recalcula à toa (relatório, avaliação, evolução: o dobro de trabalho ao abrir).
          // Mudou um documento: os outros mantêm o mesmo objeto (o treino só refaz o que depende do que mudou, #237).
          // A 1ª leitura de cada inscrição traz todos como "added": nada é reaproveitado de outra consulta.
          const mudou = s.docChanges()
          let dados = x.dados
          if (x.carregando || mudou.length > 0) {
            const ids = new Set(mudou.map((c) => c.doc.id))
            const antes = new Map(x.dados.map((d) => [d.id, d]))
            dados = s.docs.map((d) => (!ids.has(d.id) && antes.get(d.id)) || { ...(d.data() as T), id: d.id })
          }
          return { dados, carregando: false, erro: null, pendente: s.metadata.hasPendingWrites, cache: s.metadata.fromCache, de: alvo }
        }),
      (erro) => setE({ dados: [], carregando: false, erro, pendente: false, cache: false }),
    )
  }, [alvo, tentativa])
  // Mesmo objeto enquanto o estado não muda: quem guarda o retorno inteiro num useMemo não recalcula à toa.
  return useMemo(() => ({ ...e, confirmada: confirmada(e, alvo), recarregar: () => setTentativa((n) => n + 1) }), [e, alvo])
}

// Aparelho sem conexão (modo avião, sem sinal): tela vazia diz "sem internet" em vez de "nada aqui".
export const TEXTO_SEM_INTERNET = 'Sem internet. Conecte-se para carregar.'
const assinarRede = (cb: () => void) => {
  addEventListener('online', cb)
  addEventListener('offline', cb)
  return () => {
    removeEventListener('online', cb)
    removeEventListener('offline', cb)
  }
}
export const useSemInternet = () => useSyncExternalStore(assinarRede, () => !navigator.onLine)

export function useUsuarioAtual() {
  const [user, setUser] = useState<User | null | undefined>(undefined) // undefined = ainda verificando
  useEffect(() => onAuthStateChanged(auth, setUser), [])
  const perfil = useDoc<Usuario>(user ? doc(db, 'usuarios', user.uid) : null)
  return { user: user ?? null, perfil: perfil.dados, carregando: user === undefined || perfil.carregando }
}

// Data de agora; renderiza de novo quando o app volta a ficar visível (PWA aberto depois da meia-noite).
// Só depois que a tela voltou a aparecer (aoVoltar): renderizar a tela inteira no primeiro quadro atrasava o desenho.
// `cadaMs`: também renderiza a cada tantos ms, só com a tela visível (telas que mostram "próxima aula", "agora").
export function useHoje(cadaMs?: number): Date {
  const [, atualizar] = useState(0)
  useEffect(() => aoVoltar(() => atualizar((n) => n + 1)), [])
  useEffect(() => {
    if (!cadaMs) return
    const id = setInterval(() => { if (document.visibilityState === 'visible') atualizar((n) => n + 1) }, cadaMs)
    return () => clearInterval(id)
  }, [cadaMs])
  return new Date()
}

// Valor que só muda depois de `ms` sem novas mudanças (ex.: busca enquanto digita). O campo responde na hora;
// a lista filtra e anima uma vez quando a pessoa para de digitar, em vez de recomeçar a animação a cada letra.
export function useValorAtrasado<T>(valor: T, ms: number): T {
  const [atrasado, setAtrasado] = useState(valor)
  useEffect(() => {
    const t = setTimeout(() => setAtrasado(valor), ms)
    return () => clearTimeout(t)
  }, [valor, ms])
  return atrasado
}
