import { useMemo, useState } from 'react'
import { collection, doc } from 'firebase/firestore'
import { Chave } from '../conta/ChavesAvisos'
import type { Usuario } from '../../lib/acesso'
import { salvarRankingPublico } from '../../lib/acoes'
import { db } from '../../lib/firebase'
import { TEXTO_SEM_INTERNET, useLista, useSemInternet } from '../../lib/hooks'
import { primeiroNome, valorAba, type AbaPublica, type LinhaPublica } from '../../lib/rankingPublico'
import { IcMedalha } from '../../icones'
import { Quadro } from '../../vidro'
import { Aviso, Msg, grupoSeletor, PilulaSeletora, segmento } from '../../ui'
import { BotaoVoltar } from '../../voltar'

const ABAS: [AbaPublica, string][] = [
  ['xpSemana', 'XP da semana'],
  ['xp4', 'XP 4 semanas'],
  ['volume4', 'Volume'],
]
const MEDALHA = ['text-amber-400', 'text-slate-300', 'text-orange-400']
const kgTexto = (kg: number) =>
  kg >= 1000 ? `${(kg / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} t` : `${kg.toLocaleString('pt-BR')} kg`
const semPosicao = (l: LinhaPublica, aba: AbaPublica) => aba === 'volume4' && !!l.volumeParcial
const valorTexto = (l: LinhaPublica, aba: AbaPublica) =>
  semPosicao(l, aba) ? 'Volume indisponível' : aba === 'volume4' ? kgTexto(l.volume4) : `${valorAba(l, aba).toLocaleString('pt-BR')} XP`
const atualizado = (ms: number) =>
  new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })

export function ListaRanking({ linhas, aba, uid }: { linhas: LinhaPublica[]; aba: AbaPublica; uid: string }) {
  const ordem = [...linhas].sort((a, b) => valorAba(b, aba) - valorAba(a, aba) || a.nome.localeCompare(b.nome, 'pt-BR'))
  return (
    <ol className="entra-conteudo divide-y divide-white/10">
      {ordem.map((l, i) => (
        <li key={l.id} aria-current={l.id === uid ? 'true' : undefined} className={`flex min-w-0 items-center gap-3 py-3 ${l.id === uid ? 'rounded-lg bg-marca-500/15 px-2 ring-1 ring-marca-400/40' : ''}`}>
          <span className="w-8 shrink-0 text-center text-lg">
            {semPosicao(l, aba) ? (
              <span className="text-slate-500">—</span>
            ) : i < 3 ? (
              <>
                <IcMedalha className={`inline size-5 align-[-3px] ${MEDALHA[i]}`} />
                <span className="sr-only">{i + 1}º</span>
              </>
            ) : (
              `${i + 1}º`
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{l.nome}{l.id === uid && ' (você)'}</p>
            <p className="text-sm text-slate-400">Nível {l.nivel}</p>
          </div>
          <span className="shrink-0 font-display font-bold text-marca-300">{valorTexto(l, aba)}</span>
        </li>
      ))}
    </ol>
  )
}

// Ranking entre alunos. Só aparece quem ligou "Aparecer no ranking"; a lista traz primeiro nome e números de treino.
// O coach atualiza os números quando abre o ranking dele, então a lista pode estar um pouco defasada.
export default function RankingAluno({ uid, perfil }: { uid: string; perfil: Usuario }) {
  const ligado = perfil.rankingPublico === true
  const [aba, setAba] = useState<AbaPublica>('xpSemana')
  const [erro, setErro] = useState('')
  const semInternet = useSemInternet()
  const lista = useLista<Omit<LinhaPublica, 'id'>>(useMemo(() => (ligado ? collection(db, 'ranking') : null), [ligado]))
  const ultima = lista.dados.reduce((m, l) => Math.max(m, l.atualizadoEm?.toMillis() ?? 0), 0)
  const euAparece = lista.dados.some((l) => l.id === uid)

  function trocar(v: boolean) {
    setErro('')
    salvarRankingPublico(uid, v).catch(() => setErro(semInternet ? TEXTO_SEM_INTERNET : 'Não deu para gravar. Tente de novo.'))
  }

  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-4">
      <BotaoVoltar para="/" />
      <h1 className="text-[28px] leading-tight">Ranking</h1>
      <Quadro className="space-y-1">
        <div className="flex min-h-12 items-center gap-3">
          <span className="flex-1 text-base font-semibold">Aparecer no ranking</span>
          <Chave ligada={ligado} rotulo="Aparecer no ranking" onChange={trocar} />
        </div>
        <p className="text-sm text-slate-400">Os outros alunos veem só o seu primeiro nome ({primeiroNome(perfil.nome)}) e os números de treino. Desligue quando quiser: você sai da lista na hora.</p>
        <Msg>{erro && <Aviso>{erro}</Aviso>}</Msg>
      </Quadro>

      {!ligado ? (
        <Quadro>
          <p className="text-sm text-slate-300">Ligue o interruptor para entrar no ranking e ver como seus colegas estão indo. Quem não liga não aparece nem vê a lista.</p>
        </Quadro>
      ) : (
        <>
          <div role="tablist" aria-label="Quadro do ranking" className={`${grupoSeletor} grid-cols-3`}>
            <PilulaSeletora indice={ABAS.findIndex(([k]) => aba === k)} />
            {ABAS.map(([k, t]) => (
              <button
                key={k}
                role="tab"
                aria-selected={aba === k}
                onClick={() => setAba(k)}
                className={segmento}
              >
                {t}
              </button>
            ))}
          </div>
          <Quadro>
            {lista.carregando ? (
              <p className="text-sm text-slate-500">Carregando…</p>
            ) : lista.erro ? (
              <p className="text-sm text-slate-400">{semInternet ? TEXTO_SEM_INTERNET : 'Não deu para carregar o ranking. Tente de novo mais tarde.'}</p>
            ) : lista.dados.length === 0 ? (
              <p className="text-sm text-slate-400">Ninguém no ranking ainda. Assim que o seu coach atualizar os números, você aparece aqui.</p>
            ) : (
              <ListaRanking key={aba} linhas={lista.dados} aba={aba} uid={uid} />
            )}
          </Quadro>
          {!lista.carregando && !lista.erro && !euAparece && <p className="text-sm text-slate-400">Você aparece na lista depois que o seu coach atualizar o ranking.</p>}
          {ultima > 0 && <p className="text-xs text-slate-400">Atualizado em {atualizado(ultima)}</p>}
        </>
      )}
    </main>
  )
}
