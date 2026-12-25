import { useEffect, useId, useState } from 'react'
import { registroId } from '../../lib/conversores'
import { useSemInternet } from '../../lib/hooks'
import { avisarCoach } from '../../lib/push'
import { checkinValido, MAX_COMENTARIO, PERGUNTAS_CHECKIN, type CampoCheckin, type CheckinForm, type SessaoCheckin } from '../../lib/checkin'
import { checkinJaExiste, registrarCheckin } from './acoesFisio'
import PerguntaCheckin from './PerguntaCheckin'
import RelatarDor from './RelatarDor'
import { useCheckins } from './useCheckins'
import { useDores } from './useDores'
import { textosVoz, useVoz } from '../aluno/voz'
import { Botao, campoBase } from '../../ui'

const chip = (on: boolean) => `min-h-11 rounded-xl border px-3 text-sm font-semibold ${on ? 'border-marca-400 bg-marca-600 text-white' : 'border-slate-700 bg-slate-950 text-slate-200'}`

type Estado = 'form' | 'enviando' | 'recebido' | 'ja' | 'erro' | 'pulado'

// Momento (01/12/2026, pedido do Victor): 'inicio' = no começo do treino; 'lembrete' = perto do fim, se ainda faltar
// (com notificação no aparelho); 'fim' = no resumo, última chance. "Sentiu dor hoje?" só no fim (no início não faz sentido).
export type MomentoCheckin = 'inicio' | 'lembrete' | 'fim'

// Notificação local (sem servidor) para lembrar o check-in perto do fim do treino. Só com a permissão já dada.
async function avisarNoAparelho(titulo: string) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted' || !('serviceWorker' in navigator)) return
  const reg = await navigator.serviceWorker.ready
  await reg.showNotification(titulo, { body: 'Leva 1 minuto. Responda antes de concluir o treino.', tag: 'checkin', data: { url: '/' }, icon: '/pwa-192x192.png', badge: '/badge-96.png' })
}

// "Como você está?" do treino do aluno: um por sessão (id = registroId). Some se a sessão já tem resposta
// (servidor ou localStorage). Enviar mostra o andamento; Pular grava só o localStorage. Pular no início não cala
// o lembrete do fim (chave própria); pular no lembrete ou no fim encerra. Rótulos diferentes de "Pular" durante o treino
// (o "Pular" do descanso fica na mesma tela).
export default function CheckinFim({ uid, exercicios, sessao, slots, momento = 'fim', forcar = false }: { uid: string; exercicios: string[]; sessao: SessaoCheckin; slots: Record<string, string>; momento?: MomentoCheckin; forcar?: boolean }) {
  const voz = useVoz()
  const t = textosVoz(voz) // presencial: o coach pergunta e marca pelo aluno
  const id = registroId(sessao.mesoId, sessao.semana, sessao.treino)
  const chave = `forca-checkin-${id}`
  const chavePulo = momento === 'inicio' ? `${chave}-inicio` : chave
  const idFormulario = useId()
  const [expandido, setExpandido] = useState(false)
  const [jaRecolhivel, setJaRecolhivel] = useState(false)
  const [comentario, setComentario] = useState('')
  const [estado, setEstado] = useState<Estado>('form')
  const [dor, setDor] = useState<boolean | null>(null)
  const [n, setN] = useState<Partial<CheckinForm>>({})
  const lista = useCheckins(uid)
  // A1: "a dor do último treino passou em até 1 dia?" só quando houve relato de dor em outro treino nos últimos 7 dias
  // (mais de 4 h atrás, para não pegar o relato deste treino). É o sinal mais confiável depois da lesão prévia.
  const dores = useDores(uid)
  const [dor24h, setDor24h] = useState<boolean | null>(null)
  const agora = Date.now()
  const doeuAntes = dores.todos.some((d) => d.tipo === 'dor' && d.em && agora - d.em.toMillis() > 4 * 3600_000 && agora - d.em.toMillis() <= 7 * 86400_000)
  const offline = useSemInternet()
  const lido = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
  const respondido = lista.todos.some((c) => c.id === id)
  // Só o começo do treino do aluno recolhe; ele também espera as dores, para o cartão já nascer na forma certa.
  const inicioAluno = momento === 'inicio' && !voz.coach
  const escondido = estado === 'pulado' || (estado === 'form' && (lista.carregando || (inicioAluno && dores.carregando) || (!forcar && (!!lido(chave) || !!lido(chavePulo))) || respondido))
  // Lembrete: uma notificação por sessão, só no aparelho do aluno (no presencial o coach está do lado).
  useEffect(() => {
    if (momento !== 'lembrete' || escondido || voz.coach || lido(`${chave}-aviso`)) return
    try { localStorage.setItem(`${chave}-aviso`, '1') } catch { /* sem armazenamento */ }
    avisarNoAparelho(t.checkinLembrete).catch(() => {})
  }, [momento, escondido, voz.coach, chave, t.checkinLembrete])
  if (escondido) return null
  const enviar = () => {
    if (!checkinValido(n)) return
    setEstado('enviando')
    // Sem await: offline fica na fila e o treino não espera. Não marca o localStorage aqui: o envio pendente já aparece
    // na lista local (o cartão some ao voltar) e, se o servidor recusar, o documento sai da lista e o cartão volta.
    registrarCheckin(uid, sessao, n, doeuAntes ? dor24h : null, comentario).then(() => {
      setEstado('recebido')
      avisarCoach('checkin') // sem as notas (dado de saúde); o Worker ignora quando quem responde é o coach (presencial)
    }, async () => {
      const existe = await checkinJaExiste(sessao).catch(() => false)
      setEstado(existe ? 'ja' : 'erro')
    })
  }
  if (estado !== 'form' && estado !== 'erro') return <section aria-label={t.checkinTitulo} role="status" className="rounded-2xl border border-slate-800 bg-slate-900 p-4 text-sm">
    {estado === 'recebido' ? t.checkinRecebido : estado === 'ja' ? t.checkinJa : offline ? t.checkinOffline : 'Enviando…'}
  </section>
  // Se já há pergunta de dor, ela nasce à vista. Se o relato chegar depois, o cartão não se abre sozinho (o botão
  // sumiria com o foco e a carga iria para baixo): só avisa na linha de baixo.
  const recolhivel = inicioAluno && (jaRecolhivel || !doeuAntes)
  if (recolhivel && !jaRecolhivel) setJaRecolhivel(true)
  const recolhido = recolhivel && !expandido
  return <section aria-label={t.checkinTitulo} className={`rounded-2xl border border-slate-800 bg-slate-900 ${recolhido ? 'p-3' : 'space-y-4 p-4'}`}>
    <div className={recolhivel ? 'flex flex-wrap items-center justify-between gap-x-3 gap-y-2' : undefined}>
      <div>
        <h2 className={recolhido ? 'text-base font-bold' : 'text-lg font-bold'}>{momento === 'lembrete' ? t.checkinLembrete : t.checkinTitulo}</h2>
        <p className={recolhido ? 'text-xs text-slate-400' : 'text-sm text-slate-400'}>{recolhido ? (doeuAntes ? '1 min · pergunta sobre dor' : 'Check-in opcional · 1 min') : momento === 'inicio' ? t.checkinSubInicio : t.checkinSub}</p>
      </div>
      {recolhivel && <Botao aria-expanded={!recolhido} aria-controls={idFormulario} onClick={() => setExpandido((v) => !v)}>
        {recolhido ? 'Responder' : 'Recolher'}
      </Botao>}
    </div>
    <div id={idFormulario} hidden={recolhido} className="space-y-4">
      {momento === 'fim' && <fieldset><legend className="mb-1 text-sm">Sentiu dor hoje?</legend>
        <div className="flex gap-2">
          <button type="button" aria-pressed={dor === false} className={`${chip(dor === false)} flex-1`} onClick={() => setDor(false)}>Não</button>
          <button type="button" aria-pressed={dor === true} className={`${chip(dor === true)} flex-1`} onClick={() => setDor(true)}>Sim</button>
        </div>
      </fieldset>}
      {dor && <RelatarDor key={String(dor)} uid={uid} exercicios={exercicios} sessao={sessao} slots={slots} momentoInicial="fim" semBotao aoFechar={() => setDor(null)} />}
      {doeuAntes && <fieldset><legend className="mb-1 text-sm">A dor do último treino passou em até 1 dia?</legend>
        <div className="flex gap-2">
          <button type="button" aria-pressed={dor24h === true} className={`${chip(dor24h === true)} flex-1`} onClick={() => setDor24h(true)}>Sim, passou</button>
          <button type="button" aria-pressed={dor24h === false} className={`${chip(dor24h === false)} flex-1`} onClick={() => setDor24h(false)}>Não passou</button>
        </div>
      </fieldset>}
      {PERGUNTAS_CHECKIN.map((p) => <PerguntaCheckin key={p.id} id={p.id} rotulo={p.rotulo} legenda={t.checkinPergunta(p.id, p.rotulo)} ruim={p.ruim} bom={p.bom}
        valor={n[p.id as CampoCheckin]} escolher={(v) => setN((x) => ({ ...x, [p.id]: v }))} />)}
      <label className="block text-sm">{t.checkinComentario}
        <textarea maxLength={MAX_COMENTARIO} rows={2} className={`${campoBase} mt-1 w-full p-3`} value={comentario} onChange={(e) => setComentario(e.target.value)} />
      </label>
      {estado === 'erro' && <p role="alert" className="text-sm text-amber-200">Não conseguimos enviar. Confira a conexão e tente de novo.</p>}
      <div className="flex gap-2">
        <Botao tipo="primario" tamanho="lg" className="flex-1" disabled={!checkinValido(n)} onClick={enviar}>{estado === 'erro' ? 'Tentar de novo' : 'Enviar'}</Botao>
        <Botao tipo="fantasma" tamanho="lg" onClick={() => { try { localStorage.setItem(chavePulo, 'pulado') } catch { /* sem armazenamento */ } setEstado('pulado') }}>{momento === 'inicio' ? 'Responder depois' : momento === 'lembrete' ? 'Agora não' : 'Pular'}</Botao>
      </div>
    </div>
  </section>
}
