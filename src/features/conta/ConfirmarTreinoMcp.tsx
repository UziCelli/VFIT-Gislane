import { useEffect, useMemo, useState } from 'react'
import { auth } from '../../lib/firebase'
import { Aviso, Botao, Cartao, campoBase, classesBotao, Folha, Pagina } from '../../ui'
import { docParaMeso, type MesoDoc } from '../../lib/conversores'
import { associarMaquinasDaProposta } from '../../lib/acoes'
import { ir } from '../../rota'
import { PreviaTreinoMcp } from './PreviaTreinoMcp'
import { atualizarPropostasMcp, CONECTOR_URL as BASE, descartarProposta, responderProposta, type PropostaPendente, type RespostaCoach } from '../../lib/propostasMcp'
import { resumirProposta } from './resumoProposta'
import { OQueMudou, Progressao, SeriesPorGrupo, TreinoPorDia, type Comentarios } from './ResumoPropostaMcp'
import { rotaDaProposta } from './AvisoPropostaMcp'

type Vista = { nome: string; alunoNome: string; acao: string; resumo: string; dados: MesoDoc; previaDados?: MesoDoc; antes?: MesoDoc & { nome?: string }; avisos?: string[]; sessoesPreservadas?: string[]; objetivo?: string; destaques?: string[]; motivos?: Record<string, string>; alteracoes?: { tipo: string; slotId?: string; nome?: string; motivo: string }[]; versao?: number }
type Visualizacao = { status: string; mensagem?: string; proposta?: Vista; resposta?: RespostaCoach; resultado?: { mesoId: string } }

const ACAO = { editar: 'Alterar treino existente', proximo: 'Criar próximo treino', criar: 'Criar treino' } as const

// Sem id (aberto pelo aviso do app): lista o que o assistente preparou e ainda não foi salvo.
// Nome e objetivo vêm do assistente e podem ser longos: o link encolhe (`min-w-0`) e o texto quebra (`wrap-anywhere`), em qualquer largura.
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
      if (r.status === 'proposta' || r.status === 'resultado_pendente' || r.status === 'ajustes_pedidos') {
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
            <a href={`#${rotaDaProposta(p.id)}`} className="block min-h-11 min-w-0 flex-1 space-y-1 rounded-xl border border-slate-700 p-3 hover:border-slate-500">
              <strong className="block text-base wrap-anywhere">{p.alunoNome}</strong>
              <span className="block text-sm text-slate-300 wrap-anywhere">{ACAO[p.acao as keyof typeof ACAO] ?? 'Treino'} · {p.nome}</span>
              {p.objetivo && <span className="line-clamp-2 text-xs text-slate-400 wrap-anywhere">{p.objetivo}</span>}
              <span className="flex flex-wrap gap-1.5 text-xs font-semibold">
                {p.versao && p.versao > 1 && <span className="text-slate-300">Versão {p.versao}</span>}
                {p.status === 'ajustes_pedidos' && <span className="text-amber-300">Ajustes pedidos</span>}
                {p.status === 'resultado_pendente' && <span className="text-amber-300">Confirmar se foi salvo</span>}
              </span>
            </a>
            {(p.status === 'proposta' || p.status === 'ajustes_pedidos') && <Botao className="min-h-11 shrink-0" onClick={() => void descartar(p)}>Descartar</Botao>}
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
  return <ConferirProposta key={id} id={id} />
}

function ConferirProposta({ id }: { id: string }) {
  const [dados, setDados] = useState<Visualizacao | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [comentarios, setComentarios] = useState<Comentarios>({})
  const [pedindo, setPedindo] = useState(false)
  const [geral, setGeral] = useState('')
  const [aviso, setAviso] = useState('')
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
  async function salvar(editar = false) {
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
      // Máquinas da academia do aluno: etapa à parte; falha nunca desfaz nem bloqueia o treino já salvo.
      if (resposta.status === 'salva' && resposta.resultado) {
        try {
          const { pendentes } = await associarMaquinasDaProposta(resposta.resultado.mesoId)
          if (pendentes) setAviso(`${pendentes} ${pendentes === 1 ? 'exercício com mais de uma máquina' : 'exercícios com mais de uma máquina'} na academia: escolha no editor.`)
        } catch { setAviso('Treino salvo. Não deu para associar as máquinas da academia; confira no editor.') }
      }
      if (editar && resposta.status === 'salva' && resposta.resultado) ir('/meso/' + resposta.resultado.mesoId)
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível salvar o treino.') }
    finally { setOcupado(false) }
  }
  const lista = Object.entries(comentarios).filter(([, c]) => c.texto.trim()).map(([slotId, c]) => ({ slotId, nome: c.nome, texto: c.texto.trim() }))
  async function pedirAjustes() {
    setOcupado(true)
    setErro('')
    try {
      setDados(await responderProposta(id, geral.trim(), lista) as Visualizacao)
      setPedindo(false)
    } catch (e) { setErro(e instanceof Error ? e.message : 'Não foi possível enviar o pedido.') }
    finally { setOcupado(false) }
  }
  const prop = dados?.proposta
  const resumo = useMemo(() => prop && resumirProposta(prop.antes ? docParaMeso(prop.antes) : undefined, docParaMeso(prop.previaDados ?? prop.dados), { acao: prop.acao, alteracoes: prop.alteracoes, motivos: prop.motivos }), [prop])
  const temAvisos = (prop?.avisos?.length ?? 0) > 0
  const ajustes = dados?.status === 'ajustes_pedidos'
  const descartada = dados?.status === 'recusada' && !!dados.mensagem?.startsWith('Descartada pelo coach')
  const temBarra = !!dados && (dados.status === 'resultado_pendente' || dados.status === 'salva' || ((dados.status === 'proposta' || ajustes) && !!prop))
  const erroNaBarra = !!erro && temBarra
  return (
    <Pagina titulo="Conferir treino do assistente">
      <Cartao className="max-w-2xl space-y-5">
        {prop && <header className="space-y-2">
          <h2 className="text-lg font-bold">{prop.nome}</h2>
          <p className="text-sm text-slate-300">{prop.alunoNome} · {ACAO[prop.acao as keyof typeof ACAO] ?? ACAO.criar}{prop.versao && prop.versao > 1 ? ` · Versão ${prop.versao}` : ''}</p>
          {prop.objetivo && <div className="rounded-xl border border-marca-400 p-3">
            <p className="text-xs text-slate-400">Objetivo</p>
            <p className="text-base font-semibold text-slate-100">{prop.objetivo}</p>
          </div>}
          {!!prop.destaques?.length && <ul className="flex flex-wrap gap-1.5">{prop.destaques.map((d, i) => <li key={i} className="rounded-full border border-slate-600 px-2.5 py-0.5 text-xs text-slate-200">{d}</li>)}</ul>}
        </header>}
        {descartada && <><p className="text-sm font-semibold">Proposta descartada.</p><a href="#/confirmar-treino-mcp" className={classesBotao('secundario', 'md', 'inline-flex w-full items-center justify-center')}>Voltar às propostas</a></>}
        {dados?.status === 'recusada' && !descartada && <Aviso>{dados.mensagem ?? 'O treino não foi salvo porque os dados mudaram ou a gravação foi recusada. Peça uma nova proposta ao assistente.'}</Aviso>}
        {dados?.status === 'expirada' && <Aviso>Esta proposta venceu. Peça uma nova ao assistente.</Aviso>}
        {dados?.status === 'substituida' && <><Aviso>O assistente já preparou uma nova versão.</Aviso><a href="#/confirmar-treino-mcp" className={classesBotao('secundario', 'md', 'inline-flex w-full items-center justify-center')}>Ver propostas</a></>}
        {erro && !erroNaBarra && <Aviso>{erro}</Aviso>}
        {!dados && !erro && <p>Carregando proposta…</p>}
        {ajustes && dados?.resposta && <section className="space-y-2 rounded-xl border border-amber-600 p-3">
          <h3 className="text-base font-bold">Ajustes pedidos</h3>
          {dados.resposta.geral && <p className="text-sm">{dados.resposta.geral}</p>}
          {dados.resposta.porExercicio.length > 0 && <ul className="space-y-1 text-sm">{dados.resposta.porExercicio.map((c) => <li key={c.slotId}><strong>{c.nome}:</strong> {c.texto}</li>)}</ul>}
          <p className="text-xs text-slate-300">Aguardando nova versão do agente. Peça a ele para ler suas respostas.</p>
        </section>}
        {prop && resumo && <>
          {prop.acao !== 'criar' && <OQueMudou r={resumo} />}
          {prop.acao !== 'criar' && <div className="space-y-1 text-xs text-slate-300">
            {temAvisos ? prop.avisos!.map((aviso, i) => <p key={i}>{aviso}</p>) : <p>As cargas já registradas não serão apagadas.</p>}
            {resumo.mudancas.some((m) => m.tipo === 'saiu') && <p>Uma sessão presencial ajustada pode manter o exercício retirado.</p>}
            {!!prop.sessoesPreservadas?.length && <p>Sessões com registros preservadas (semana-treino): {prop.sessoesPreservadas.join(', ')}. As alterações valem para as demais sessões planejadas.</p>}
          </div>}
          <Progressao r={resumo} />
          <SeriesPorGrupo r={resumo} />
          <TreinoPorDia r={resumo} comentarios={comentarios} onComentar={dados?.status === 'proposta' ? (slotId, nome, texto) => setComentarios((c) => {
            if (!texto) { const { [slotId]: _x, ...resto } = c; return resto }
            return { ...c, [slotId]: { nome, texto } }
          }) : undefined} />
          <details className="rounded-xl border border-slate-700 p-3"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-300">Ver semana a semana</summary><div className="mt-2"><PreviaTreinoMcp dados={prop.previaDados ?? prop.dados} /></div></details>
          {prop.antes && <details className="rounded-xl border border-slate-700 p-3"><summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-slate-300">Treino atual antes da alteração</summary><p className="my-2 text-sm text-slate-300">{prop.antes.nome}</p><PreviaTreinoMcp dados={prop.antes} /></details>}
        </>}
        {temBarra && <div className="sticky bottom-[calc(66px+1rem+env(safe-area-inset-bottom))] mt-6 lg:bottom-2">
          <div className="space-y-2 rounded-2xl bg-slate-950/95 p-2">
            {erroNaBarra && <Aviso>{erro}</Aviso>}
            {dados?.status === 'proposta' && <>
              <Botao tipo="primario" tamanho="lg" className="w-full" disabled={ocupado} carregando={ocupado} onClick={() => void salvar()}>Salvar</Botao>
              <div className="grid grid-cols-2 gap-2">
                <Botao disabled={ocupado} onClick={() => void salvar(true)}>Salvar e editar</Botao>
                <Botao disabled={ocupado} onClick={() => setPedindo(true)}>Pedir ajustes{lista.length > 0 && ` (${lista.length})`}</Botao>
              </div>
              <Botao tipo="fantasma" className="w-full" disabled={ocupado} onClick={() => void descartar()}>Descartar</Botao>
            </>}
            {ajustes && <>
              <p className="text-sm font-semibold text-amber-300">Aguardando nova versão do agente.</p>
              <Botao tipo="fantasma" className="w-full" disabled={ocupado} onClick={() => void descartar()}>Descartar</Botao>
            </>}
            {dados?.status === 'resultado_pendente' && <><Aviso>Não foi possível confirmar se o treino foi salvo. Confira no app antes de preparar outra proposta.</Aviso><Botao className="w-full" disabled={ocupado} carregando={ocupado} onClick={() => void salvar()}>Consultar resultado</Botao></>}
            {dados?.status === 'salva' && <><p className="text-sm font-semibold text-emerald-300">Treino salvo no app.</p>
              {aviso && <p className="text-xs text-slate-300">{aviso}</p>}
              {dados.resultado && <a href={`#/meso/${dados.resultado.mesoId}`} className={classesBotao('secundario', 'md', 'inline-flex w-full items-center justify-center')}>Editar treino</a>}
              <a href="#/" className={classesBotao('fantasma', 'md', 'inline-flex w-full items-center justify-center')}>Voltar ao início</a></>}
          </div>
        </div>}
      </Cartao>
      {pedindo && <Folha titulo="Pedir ajustes" onFechar={() => setPedindo(false)}>
        <label className="block space-y-1 text-sm">
          <span className="text-slate-300">O que ajustar no geral?</span>
          <textarea value={geral} maxLength={1000} rows={4} onChange={(e) => setGeral(e.target.value)} className={`${campoBase} w-full p-2 text-sm`} placeholder="Ex.: menos volume de perna" />
        </label>
        {lista.length > 0 ? <div className="space-y-1 text-sm">
          <p className="text-xs text-slate-400">Comentários por exercício</p>
          <ul className="space-y-1">{lista.map((c) => <li key={c.slotId}><strong>{c.nome}:</strong> {c.texto}</li>)}</ul>
        </div> : <p className="text-xs text-slate-400">Para comentar um exercício, feche e toque nele em "Treino por dia".</p>}
        {erro && <Aviso>{erro}</Aviso>}
        <Botao tipo="primario" className="w-full" disabled={ocupado || (!geral.trim() && !lista.length)} carregando={ocupado} onClick={() => void pedirAjustes()}>Enviar pedido</Botao>
      </Folha>}
    </Pagina>
  )
}
