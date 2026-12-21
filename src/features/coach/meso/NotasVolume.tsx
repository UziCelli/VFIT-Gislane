import { collection, query, where, Timestamp } from 'firebase/firestore'
import { useState } from 'react'
import { anotarVolume, apagarNotaVolume } from '../../../lib/acoes'
import { db } from '../../../lib/firebase'
import { useLista } from '../../../lib/hooks'
import { Botao, campoBase } from '../../../ui'

type Nota = { alunoId: string; texto: string; recorte: string; em?: Timestamp }

export default function NotasVolume({ uid, recorte }: { uid: string; recorte: string }) {
  const lista = useLista<Nota>(query(collection(db, 'notasVolume'), where('alunoId', '==', uid)))
  const [texto, setTexto] = useState('')
  const [contexto, setContexto] = useState('')
  const [erro, setErro] = useState('')
  const notas = lista.dados.filter(n => n.alunoId === uid && typeof n.texto === 'string' && typeof n.recorte === 'string')
    .sort((a, b) => (b.em instanceof Timestamp ? b.em.toMillis() : Infinity) - (a.em instanceof Timestamp ? a.em.toMillis() : Infinity))
  const salvar = () => {
    const conteudo = texto.trim()
    setErro('')
    setTexto('')
    anotarVolume(uid, contexto, conteudo).catch(() => {
      setErro('Não foi possível salvar a nota.')
      setTexto(t => t || conteudo)
    })
  }
  return (
    <div className="space-y-2 text-sm">
      <p className="text-xs text-slate-400">Só para o coach · {texto ? contexto : recorte}</p>
      <textarea aria-label="Nota de progressão" className={`${campoBase} w-full p-2`} maxLength={500} rows={2}
        placeholder="O que ajustar no próximo treino?" value={texto}
        onChange={e => { if (!texto) setContexto(recorte); setTexto(e.target.value) }} />
      <Botao disabled={!texto.trim()} onClick={salvar}>Salvar nota</Botao>
      {erro && <p role="alert">{erro}</p>}
      {lista.erro ? <p role="alert">Não foi possível ler as notas.</p> : lista.carregando ? <p>Carregando notas…</p>
        : lista.pendente ? <p role="status">Aguardando sincronização…</p> : !notas.length && <p>Sem notas ainda.</p>}
      {notas.map(n => (
        <div key={n.id} className="pt-2 [overflow-wrap:anywhere]">
          <p className="text-xs text-slate-400">{n.em instanceof Timestamp ? n.em.toDate().toLocaleDateString('pt-BR') : 'Pendente'} · {n.recorte}</p>
          <p className="whitespace-pre-wrap">{n.texto}</p>
          <button type="button" className="min-h-11 text-slate-400" onClick={() => {
            if (confirm('Excluir esta nota de progressão?')) apagarNotaVolume(n.id).catch(() => setErro('Não foi possível excluir.'))
          }}>Excluir nota</button>
        </div>
      ))}
    </div>
  )
}
