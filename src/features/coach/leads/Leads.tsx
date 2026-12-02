import { collection, doc, getDocFromServer, query, where } from 'firebase/firestore'
import { useMemo, useState } from 'react'
import { hojeMaisDias, type Usuario } from '../../../lib/acesso'
import { apagarAluno, definirAcesso, salvarPromoDemo } from '../../../lib/acoes'
import { lerAnamnese, type Anamnese } from '../../../lib/anamnese'
import type { MesoSalvo } from '../../../lib/conversores'
import { digitosWhatsApp, podeVirarAluno, promoAberta, resumoLead, whatsappValido, type PromoDemo } from '../../../lib/demo'
import { db } from '../../../lib/firebase'
import { TEXTO_SEM_INTERNET, useDoc, useHoje, useLista, useSemInternet } from '../../../lib/hooks'
import { registrarErro } from '../../../lib/log'
import { ir } from '../../../rota'
import { BotaoVoltar } from '../../../voltar'
import { Aviso, Botao, Campo, campoBase, Cartao, Pagina } from '../../../ui'

type Lead = Usuario & { id: string }

// Aba Leads (fase 1b da demo grátis): promoção liga/desliga + quem está na demo (dias restantes, PAR-Q pendente, treino).
export default function Leads() {
  const hoje = useHoje()
  const semInternet = useSemInternet()
  const leads = useLista<Usuario>(useMemo(() => query(collection(db, 'usuarios'), where('papel', '==', 'aluno'), where('status', '==', 'demo')), []))
  const anamneses = useLista<object>(useMemo(() => query(collection(db, 'anamneses')), []))
  const mesos = useLista<MesoSalvo>(useMemo(() => query(collection(db, 'mesos')), []))
  const [erro, setErro] = useState('')
  const docsAnam = useMemo(() => anamneses.dados.map((d) => lerAnamnese(d.id, d)).filter((x): x is Anamnese => !!x), [anamneses.dados])
  const lista = (leads.dados as Lead[])
    .map((l) => ({ l, r: resumoLead(l, docsAnam.filter((d) => d.alunoId === l.id), mesos.dados.some((m) => m.alunoId === l.id), hoje) }))
    // Quem precisa do coach primeiro (PAR-Q pendente), depois os que vencem antes; vencidos no fim.
    .sort((a, b) => Number(b.r.parqPendente) - Number(a.r.parqPendente) || (a.r.diasRestantes ?? 1e9) - (b.r.diasRestantes ?? 1e9) || a.l.nome.localeCompare(b.l.nome))
  const carregando = leads.carregando || anamneses.carregando || mesos.carregando

  return (
    <Pagina titulo="Leads" voltar={<BotaoVoltar para="/alunos" />}>
      <Promocao onErro={setErro} />
      {erro && <div className="mb-4"><Aviso>{erro}</Aviso></div>}
      {carregando && lista.length === 0 ? (
        <p className="text-slate-400">Carregando…</p>
      ) : lista.length === 0 ? (
        <Cartao className="text-slate-400">{semInternet ? TEXTO_SEM_INTERNET : 'Nenhum lead na demo agora. Com a promoção aberta, quem criar a conta entra aqui por 30 dias.'}</Cartao>
      ) : (
        <ul className="space-y-3">
          {lista.map(({ l, r }) => (
            <li key={l.id}>
              <CartaoLead l={l} r={r} onErro={setErro} />
            </li>
          ))}
        </ul>
      )}
    </Pagina>
  )
}

const chip = 'rounded-full px-2 py-1 text-xs font-semibold'

function CartaoLead({ l, r, onErro }: { l: Lead; r: ReturnType<typeof resumoLead>; onErro: (m: string) => void }) {
  const [virando, setVirando] = useState(false)
  const [apagando, setApagando] = useState(false)
  const [data, setData] = useState(() => hojeMaisDias(30))
  const [ocupado, setOcupado] = useState(false)
  const [confirmouRisco, setConfirmouRisco] = useState(false) // PAR-Q com "sim" sem liberação: o coach assume

  // Mesma conferência de "Liberar" em Alunos: aluno apagado hoje não ressuscita (o login só some na limpeza da madrugada).
  async function virar() {
    onErro('')
    setOcupado(true)
    const apagado = await getDocFromServer(doc(db, 'exclusoes', l.id)).then((d) => (d.exists() ? 'sim' : 'nao'), () => 'erro')
    if (apagado !== 'nao') {
      setOcupado(false)
      onErro(apagado === 'sim' ? 'Este lead foi apagado hoje. O login some na limpeza da madrugada.' : 'Sem conexão para conferir. Tente de novo.')
      return
    }
    definirAcesso(l.id, { status: 'ativo', pagoAte: data }).catch((e) => {
      registrarErro('gravacao', `virar aluno: ${e?.code ?? e}`, e)
      onErro('Não deu para gravar. Tente de novo.')
    })
    // O lead sai desta lista sozinho (status deixa de ser demo) e aparece em Alunos.
  }

  function apagar() {
    setOcupado(true)
    apagarAluno(l.id).catch(() => {
      setOcupado(false)
      onErro('Não foi possível apagar. Confira a internet e tente de novo.')
    })
  }

  return (
    <Cartao className="space-y-2">
      <button className="block w-full min-w-0 text-left" onClick={() => ir('/aluno/' + l.id)}>
        <span className="block truncate font-medium">{l.nome}</span>
        <span className="block truncate text-xs text-slate-500">{l.email}</span>
      </button>
      <div className="flex flex-wrap items-center gap-2">
        {r.vencido ? (
          <span className={`${chip} bg-red-900/50 text-red-300`}>Demo vencida</span>
        ) : (
          <span className={`${chip} bg-sky-900/50 text-sky-300`}>{r.diasRestantes === 1 ? 'Falta 1 dia' : `Faltam ${r.diasRestantes} dias`}</span>
        )}
        {r.parqPendente && <span className={`${chip} bg-amber-900/50 text-amber-300`}>PAR-Q pendente</span>}
        {r.semAnamnese && <span className={`${chip} bg-slate-700 text-slate-300`}>Sem anamnese</span>}
        <span className={`${chip} ${r.temTreino ? 'bg-green-900/50 text-green-300' : 'bg-slate-700 text-slate-300'}`}>{r.temTreino ? 'Tem treino demo' : 'Sem treino'}</span>
      </div>
      {r.parqPendente && (
        <p className="text-sm text-amber-200">Marcou "sim" no PAR-Q. Confira a liberação médica e toque em Liberar treino na anamnese.</p>
      )}
      {virando ? (
        <div className="space-y-2">
          <p className="text-sm">Virar aluno com acesso até:</p>
          {r.parqPendente && (
            <>
              <Aviso>Este lead marcou "sim" no PAR-Q e você ainda não registrou a liberação médica. Como aluno, o treino abre sem essa trava.</Aviso>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={confirmouRisco} onChange={(e) => setConfirmouRisco(e.target.checked)} className="mt-1 size-4" />
                <span>Sei do "sim" no PAR-Q e quero virar aluno mesmo assim.</span>
              </label>
            </>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <input type="date" aria-label="Acesso até" value={data} onChange={(e) => setData(e.target.value)} className={`${campoBase} px-2 py-1 outline-none focus:border-marca-500`} />
            <Botao tipo="primario" disabled={!data || ocupado || !podeVirarAluno(r.parqPendente, confirmouRisco)} onClick={virar}>Confirmar</Botao>
            <Botao onClick={() => { setVirando(false); setConfirmouRisco(false) }}>Cancelar</Botao>
          </div>
        </div>
      ) : apagando ? (
        <div className="space-y-2">
          <p className="text-sm">Apagar “{l.nome}” de vez? Apaga perfil, anamnese, treino e o login. Não dá para desfazer.</p>
          <div className="flex flex-wrap gap-2">
            <Botao tipo="perigo" disabled={ocupado} onClick={apagar}>Sim, apagar de vez</Botao>
            <Botao onClick={() => setApagando(false)}>Cancelar</Botao>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Botao tipo="primario" onClick={() => setVirando(true)}>Virar aluno</Botao>
          <Botao onClick={() => ir('/aluno/' + l.id + '/anamnese')}>Anamnese</Botao>
          {r.vencido && <Botao tipo="alerta" onClick={() => setApagando(true)}>Apagar</Botao>}
        </div>
      )}
    </Cartao>
  )
}

// Liga/desliga a promoção (config/demo). `ate` opcional; whatsapp do coach (só dígitos) para os botões do lead.
function Promocao({ onErro }: { onErro: (m: string) => void }) {
  const hoje = useHoje()
  const promo = useDoc<PromoDemo>(useMemo(() => doc(db, 'config', 'demo'), []))
  if (promo.carregando) return <Cartao className="mb-4 text-slate-400">Carregando…</Cartao>
  return <FormPromocao key={promo.dados ? 'com' : 'sem'} promo={promo.dados} aberta={promoAberta(promo.dados, hoje)} onErro={onErro} />
}

function FormPromocao({ promo, aberta, onErro }: { promo: PromoDemo | null; aberta: boolean; onErro: (m: string) => void }) {
  const [ate, setAte] = useState(promo?.ate ? promo.ate.toDate().toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' }) : '')
  const [zap, setZap] = useState(promo?.whatsapp ?? '')
  const [salvando, setSalvando] = useState(false)
  const zapOk = zap === '' || whatsappValido(zap)

  function salvar(liga: boolean) {
    onErro('')
    setSalvando(true)
    salvarPromoDemo({ aberta: liga, ate, whatsapp: zap })
      .catch((e) => {
        registrarErro('gravacao', `promo demo: ${e?.code ?? e}`, e)
        onErro('Não deu para salvar a promoção. Tente de novo.')
      })
      .finally(() => setSalvando(false))
  }

  return (
    <Cartao className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Teste grátis de 30 dias</h2>
        <span className={`${chip} ${aberta ? 'bg-green-900/50 text-green-300' : 'bg-slate-700 text-slate-300'}`}>{aberta ? 'Promoção aberta' : 'Promoção fechada'}</span>
      </div>
      <p className="text-sm text-slate-400">
        Aberta: quem criar a conta ganha 30 dias de treino sem você aprovar, depois de responder a anamnese. Fechada: o cadastro segue como sempre (você libera).
      </p>
      <label className="block text-sm">
        <span className="mb-1 block text-slate-300">Fechar sozinha em (opcional)</span>
        <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} className={`${campoBase} px-2 py-1 outline-none focus:border-marca-500`} />
      </label>
      <Campo
        rotulo="Seu WhatsApp para os leads (DDI + DDD + número, só dígitos)"
        inputMode="numeric"
        placeholder="5511999999999"
        value={zap}
        onChange={(e) => setZap(digitosWhatsApp(e.target.value))}
      />
      {!zapOk && <p className="text-sm text-red-400">Use de 10 a 15 dígitos, com o código do país (55).</p>}
      <div className="flex flex-wrap gap-2">
        {aberta ? (
          <>
            <Botao tipo="primario" disabled={salvando || !zapOk} onClick={() => salvar(true)}>Salvar</Botao>
            <Botao tipo="alerta" disabled={salvando} onClick={() => salvar(false)}>Fechar promoção</Botao>
          </>
        ) : (
          <Botao tipo="primario" disabled={salvando || !zapOk} onClick={() => salvar(true)}>Abrir promoção</Botao>
        )}
      </div>
    </Cartao>
  )
}
