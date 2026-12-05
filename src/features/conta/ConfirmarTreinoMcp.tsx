import { useEffect, useState } from 'react'
import { auth } from '../../lib/firebase'
import { Aviso, Botao, Cartao, classesBotao, Pagina } from '../../ui'
import type { MesoDoc } from '../../lib/conversores'
import { PreviaTreinoMcp } from './PreviaTreinoMcp'
import { atualizarPropostasMcp, CONECTOR_URL as BASE, descartarProposta, type PropostaPendente } from '../../lib/propostasMcp'
import { rotaDaProposta } from './AvisoPropostaMcp'

type Visualizacao = { status: string; mensagem?: string; proposta?: { nome: string; alunoNome: string; acao: string; resumo: string; dados: MesoDoc; previaDados?: MesoDoc; antes?: MesoDoc & { nome?: string }; remocoes?: { nome: string; treino: number }[]; diferencas?: { tipo: 'retirado' | 'incluido'; nome: string; treino: number }[]; avisos?: string[]; sessoesPreservadas?: string[] } }

const ACAO = { editar: 'Alterar treino existente', proximo: 'Criar próximo treino', criar: 'Criar treino' } as const

// Sem id (aberto pelo aviso do app): lista o que o assistente preparou e ainda não foi salvo.
function ListaPropostas({ pendentes, verificando }: { pendentes: PropostaPendente[]; verificando: boolean }) {
  const [ocultos, setOcultos] = useState<string[]>([])
  const [erro, setErro] = useState('')
  async function descartar(p: PropostaPendente) {
    if (!confirm(`Descartar a proposta de treino de ${p.alunoNome}? O assistente não poderá mais salvá-la.`)) return
    setErro('')
    setOcultos((o) => [...o, p.id])
    try {
      const r = await descartarProposta(p.id)
      // O servidor não descarta o que já começou a ser salvo (ex.: em outra aba): volta para a lista com a orientação.
      if (r.status === 'proposta' || r.status === 'resultado_pendente') {
        setOcultos((o) => o.filter((x) => x !== p.id))
        setErro('Esta proposta já começou a ser salva e não pode ser descartada. Toque nela para conferir se o treino foi salvo.')
      }
    } catch (e) {
      setOcultos((o) => o.filter((x) => x !== p.id))
      setErro(e instanceof Error ? e.message : 'Não foi possível descartar a proposta.')
    }
  }
  const visiveis = pendentes.filter((p) => !ocultos.includes(p.id))
  return (
    <Pagina titulo="Treinos do assistente">
      <Cartao className="max-w-2xl space-y-3">
        {erro && <Aviso>{erro}</Aviso>}
        {visiveis.length === 0 && <p className="text-sm">{verificando ? 'Verificando…' : 'Nenhum treino aguardando. Depois de pedir um treino ao assistente, toque em Verificar agora.'}</p>}
        {visiveis.length > 0 && <p className="text-xs text-slate-400">Toque em um treino para conferir e salvar.</p>}
        {visiveis.map((p) => (
          <div key={p.id} className="flex items-stretch gap-2">
            <a href={`#${rotaDaProposta(p.id)}`} className="block min-h-11 flex-1 space-y-1 rounded-xl border border-slate-700 p-3 hover:border-slate-500">
              <strong className="block text-base">{p.alunoNome}</strong>
              <span className="block text-sm text-slate-300">{ACAO[p.acao as keyof typeof ACAO] ?? 'Treino'} · {p.nome}</span>
              {p.status === 'resultado_pendente' && <span className="block text-xs font-semibold text-amber-300">Confirmar se foi salvo</span>}
            </a>
            {p.status === 'proposta' && <Botao className="min-h-11 shrink-0" onClick={() => void descartar(p)}>Descartar</Botao>}
          </div>
        ))}
        <Botao disabled={verificando} carregando={verificando} onClick={atualizarPropostasMcp}>Verificar agora</Botao>
      </Cartao>
    </Pagina>
  )
}

// O link só identifica a proposta; o servidor exige o login do coach que a criou.
export default function ConfirmarTreinoMcp({ id, pendentes = [], verificando = false }: { id: string | null; pendentes?: PropostaPendente[]; verificando?: boolean }) {
  if (!id) return <ListaPropostas pendentes={pendentes} verificando={verificando} />
  return <ConferirProposta id={id} />
}

function ConferirProposta({ id }: { id: string }) {
  const [dados, setDados] = useState<Visualizacao | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => {
    let ativo = true
    async function carregar() {
      try {
        if (!BASE || !id || !auth.currentUser) throw new Error('Link inválido. Volte ao assistente e peça uma nova proposta.')
        const token = await auth.currentUser.getIdToken(true)
        const r = await fetch(`${BASE}/prescricao?id=${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` } })
        const resposta = await r.json() as Visualizacao & { erro?: string }
        if (!r.ok) throw new Error(resposta.erro || 'Não foi possível abrir a proposta.')
        if (ativo) setDados(resposta)
      } catch (e) { if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível abrir a proposta.') }
    }
    void carregar()
    return () => { ativo = false }
  }, [id])
  async function descartar() {
    if (!confirm(`Descartar a proposta de treino de ${dados?.proposta?.alunoNome ?? 'este aluno'}? O assistente não poderá mais salvá-la.`)) return
    setOcupado(true)
    setErro('')
    try { setDados(await descartarProposta(id)) }
    catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível descartar a proposta.') }
    finally { setOcupado(false) }
  }
  async function salvar() {
    setOcupado(true)
    setErro('')
    try {
      if (!BASE || !id || !auth.currentUser) throw new Error('Entre novamente para salvar.')
      const idToken = await auth.currentUser.getIdToken(true)
      const r = await fetch(`${BASE}/prescricao/confirmar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, idToken }) })
      const resposta = await r.json() as Visualizacao & { erro?: string }
      if (!r.ok) throw new Error(resposta.erro || 'Não foi possível salvar o treino.')
      setDados(resposta)
      atualizarPropostasMcp()
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível salvar o treino.') }
    finally { setOcupado(false) }
  }
  const prop = dados?.proposta
  const temRemocoes = (prop?.remocoes?.length ?? 0) > 0
  const temDiferencas = !temRemocoes && (prop?.diferencas?.length ?? 0) > 0
  const temAvisos = (prop?.avisos?.length ?? 0) > 0
  const descartada = dados?.status === 'recusada' && !!dados.mensagem?.startsWith('Descartada pelo coach')
  const temBarra = !!dados && (dados.status === 'resultado_pendente' || dados.status === 'salva' || (dados.status === 'proposta' && !!prop))
  const erroNaBarra = !!erro && temBarra
  return (
    <Pagina titulo="Conferir treino do assistente">
      <Cartao className="max-w-2xl space-y-5">
        {prop && <header className="space-y-1">
          <h2 className="text-lg font-bold">{prop.nome}</h2>
          <p className="text-sm text-slate-300">Aluno: {prop.alunoNome} · {ACAO[prop.acao as keyof typeof ACAO] ?? ACAO.criar}</p>
        </header>}
        {descartada && <><p className="text-sm font-semibold">Proposta descartada.</p><a href="#/confirmar-treino-mcp" className={classesBotao('secundario', 'md', 'inline-flex w-full items-center justify-center')}>Voltar às propostas</a></>}
        {dados?.status === 'recusada' && !descartada && <Aviso>{dados.mensagem ?? 'O treino não foi salvo porque os dados mudaram ou a gravação foi recusada. Peça uma nova proposta ao assistente.'}</Aviso>}
        {dados?.status === 'expirada' && <Aviso>Esta proposta venceu. Peça uma nova ao assistente.</Aviso>}
        {erro && !erroNaBarra && <Aviso>{erro}</Aviso>}
        {!dados && !erro && <p>Carregando proposta…</p>}
        {prop && <>
          {(temRemocoes || temDiferencas) && <section className="space-y-2 rounded-xl border border-amber-600 p-3">
            <h3 className="text-base font-bold">O que muda</h3>
            {temRemocoes
              ? <ul className="list-disc space-y-1 pl-5 text-sm">{prop.remocoes!.map((r, i) => <li key={i}>{r.nome} · Treino {r.treino}</li>)}</ul>
              : <ul className="list-disc space-y-1 pl-5 text-sm">{prop.diferencas!.map((d, i) => <li key={i}>{d.tipo === 'retirado' ? 'Retirar' : 'Incluir'}: {d.nome} · Treino {d.treino}</li>)}</ul>}
            <div className="space-y-1 text-xs text-slate-300">
              {temRemocoes
                ? <>
                  {temAvisos ? prop.avisos!.map((aviso, i) => <p key={i}>{aviso}</p>) : <>
                    <p>As cargas já registradas não serão apagadas.</p>
                    <p>Sessões presenciais ajustadas continuam como estão.</p>
                  </>}
                  <p>Uma sessão presencial ajustada pode manter o exercício retirado.</p>
                </>
                : <p>As cargas já registradas não serão apagadas.</p>}
              {!!prop.sessoesPreservadas?.length && <p>Sessões com registros preservadas (semana-treino): {prop.sessoesPreservadas.join(', ')}. As alterações valem para as demais sessões planejadas.</p>}
            </div>
          </section>}
          {!temRemocoes && !temDiferencas && temAvisos && <div className="space-y-2">{prop.avisos!.map((aviso, i) => <Aviso key={i}>{aviso}</Aviso>)}</div>}
          {!temRemocoes && !temDiferencas && !!prop.sessoesPreservadas?.length && <Aviso>Sessões com registros preservadas (semana-treino): {prop.sessoesPreservadas.join(', ')}. As alterações valem para as demais sessões planejadas.</Aviso>}
          <section className="space-y-2">
            <h3 className="text-base font-bold">{prop.acao === 'editar' ? 'Treino proposto após a alteração' : 'Treino proposto'}</h3>
            <p className="text-xs text-slate-400">Confira todas as semanas antes de salvar.</p>
            <PreviaTreinoMcp dados={prop.previaDados ?? prop.dados} />
          </section>
          {prop.antes && <details className="rounded-xl border border-slate-700 p-3"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-300">Treino atual antes da alteração</summary><p className="my-2 text-sm text-slate-300">{prop.antes.nome}</p><PreviaTreinoMcp dados={prop.antes} /></details>}
        </>}
        {temBarra && <div className="sticky bottom-[calc(66px+1rem+env(safe-area-inset-bottom))] mt-6 lg:bottom-2">
          <div className="space-y-2 rounded-2xl bg-slate-950/95 p-2">
            {erroNaBarra && <Aviso>{erro}</Aviso>}
            {dados?.status === 'proposta' && <Botao tipo="primario" tamanho="lg" className="w-full" disabled={ocupado} carregando={ocupado} onClick={salvar}>Salvar treino</Botao>}
            {dados?.status === 'proposta' && <Botao tipo="fantasma" className="w-full" disabled={ocupado} onClick={() => void descartar()}>Descartar proposta</Botao>}
            {dados?.status === 'resultado_pendente' && <><Aviso>Não foi possível confirmar se o treino foi salvo. Confira no app antes de preparar outra proposta.</Aviso><Botao className="w-full" disabled={ocupado} carregando={ocupado} onClick={salvar}>Consultar resultado</Botao></>}
            {dados?.status === 'salva' && <><p className="text-sm font-semibold text-emerald-300">Treino salvo no app.</p><a href="#/" className={classesBotao('secundario', 'md', 'inline-flex w-full items-center justify-center')}>Voltar ao início</a></>}
          </div>
        </div>}
      </Cartao>
    </Pagina>
  )
}
