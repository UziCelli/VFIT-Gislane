import { useEffect, useState } from 'react'
import { AnimatePresence } from 'motion/react'
import { collection, doc, query, where } from 'firebase/firestore'
import { prescreverSessao, type Meso } from '../../engine'
import { coroaAtiva, vencePerto, type Foto, type Usuario } from '../../lib/acesso'
import { comVolta, diaDoFeito, diasDaSemana, treinoDeHoje } from '../../lib/agenda'
import type { RegistroAlerta } from '../../lib/alertas'
import type { MesoSalvo } from '../../lib/conversores'
import { db } from '../../lib/firebase'
import { TEXTO_SEM_INTERNET, useDoc, useHoje, useLista, useSemInternet } from '../../lib/hooks'
import { lerPacote } from '../../lib/aulas'
import { dataBR } from '../../lib/avaliacao'
import { fmtMin } from '../../lib/tempo'
import { usePlanoDoAluno } from '../../lib/usePlanos'
import CartaoAvaliacao from './CartaoAvaliacao'
import { CartaoAulas, CartaoDoPlano } from './MinhasAulas'
import { IcTrofeu, IcCartao, IcCheck, IcFogo, IcGrafico, IcLivro, IcPrancheta, IcQueda, IcRelogio, IcSeta } from '../../icones'
import { escopoPolimento, semanaDePolimento } from '../../lib/polimentoAluno'
import { ir, trocarRota, useConsulta } from '../../rota'
import { Avatar } from '../../avatar'
import { Chip, IconeQuadrado, Quadro } from '../../vidro'
import { fmtData } from '../coach/semana/format'
import { dataSP, diaCurto, mesoAtual, quando } from './mesoAtual'
import { Botao, Centro, Modal } from '../../ui'
import PagarPix, { dataCurta, PIX } from './PagarPix'
import CardioHoje from './CardioHoje'
import CorridaEmBreve, { CartaoCorrida } from './CorridaEmBreve'
import PreviaAno, { CartaoPrevia } from './PreviaAno'
import { marcarJanelaNestaAbertura } from '../../lib/aberturaAvisos'
import ErroCarregar from './ErroCarregar'
import { useRelatoriosLiberados } from '../relatorio/RelatorioAluno'
import { useAvaliacoesLiberadas } from '../avaliacao/AvaliacaoAluno'
import { FaixaFeedback } from '../feedback/ConviteFeedback'
import { useAnamnese } from '../anamnese/useAnamnese'
import BotaoSair from '../auth/BotaoSair'
import { useOrientacoes } from '../fisio/useOrientacoes'
import FitaFesta, { LogoFestivo } from '../festivo/Festivo'
import Logo from '@marca/Logo'
import { INICIO_2027 } from '../../lib/inicio2027'
import { avisoPagamento, ordenarFila } from '../../lib/paraVoce'
import ParaVoce, { AvisoPagamento } from './ParaVoce'
import { retomada, useVenceRetomada } from './treinoEmCurso'

// Sem treino para abrir: diz o que acontece, com o mesmo peso de um próximo passo.
function Estado({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <Quadro className="!p-5">
      <h2 className="text-lg font-bold">{titulo}</h2>
      <p className="mt-1 text-sm text-slate-300">{texto}</p>
    </Quadro>
  )
}

const cartaoGrande = 'relative overflow-hidden rounded-[28px] bg-gradient-to-br from-marca-600 via-marca-700 to-marca-900 p-5 ring-1 ring-white/15 shadow-[0_20px_50px_-12px_rgb(0_0_0/0.7)]'

export default function InicioAluno({ uid, nome }: { uid: string; nome: string }) {
  const { dados: mesos, carregando, erro, recarregar, confirmada: mesosOk } = useLista<MesoSalvo>(query(collection(db, 'mesos'), where('alunoId', '==', uid)))
  const atual = mesoAtual(mesos)
  const { dados: registros, carregando: carregandoReg, erro: erroReg, recarregar: recarregarReg, confirmada: registrosOk } = useLista<RegistroAlerta>(
    atual ? query(collection(db, 'registros'), where('alunoId', '==', uid), where('mesoId', '==', atual.doc.id)) : null,
  )
  const hoje = useHoje()
  const semInternet = useSemInternet()
  const { dados: perfil } = useDoc<Usuario>(doc(db, 'usuarios', uid))
  const plano = usePlanoDoAluno(perfil?.planoId)
  const relatorios = useRelatoriosLiberados(uid)
  const avaliacoes = useAvaliacoesLiberadas(uid)
  const fisio = useOrientacoes(uid)
  const { dados: foto } = useDoc<Foto>(doc(db, 'fotos', uid))
  // Abre sozinho 1x por dia perto do vencimento (se ainda não tocou "Já paguei"); o quadro Pagamento abre quando quiser.
  const [pix, setPix] = useState(false)
  const [copiarPix, setCopiarPix] = useState(false) // aberto pelo aviso: já tenta copiar o código
  const [visto, setVisto] = useState('') // dia já mostrado nesta abertura (vale mesmo sem localStorage)
  const dia = dataSP(hoje)
  const auto = !!perfil && !!PIX && vencePerto(perfil, hoje) != null && !perfil.pagamentoInformadoEm && visto !== dia && !jaViuPopup(dia)
  useEffect(() => {
    if (!auto) return
    marcarJanelaNestaAbertura() // a prévia de 2027 não abre por cima
    setPix(true)
    setVisto(dia)
    marcarPopup(dia)
  }, [auto, dia])
  // Toque no aviso da mensalidade ('#/?pagar=1'): abre o Pix e limpa o endereço (voltar/recarregar não reabre).
  const pagar = useConsulta().get('pagar') === '1'
  useEffect(() => {
    if (!pagar || !perfil) return
    if (PIX && perfil.status === 'ativo' && perfil.pagoAte) {
      setPix(true)
      setCopiarPix(true)
    }
    trocarRota('/')
  }, [pagar, perfil])
  const [corrida, setCorrida] = useState(false) // spoiler da prescrição de corrida (em breve)
  const [previa, setPrevia] = useState(false) // prévia de 2027, aberta pelo cartão (a automática fica no AlunoApp)
  const anamnese = useAnamnese(uid)
  // Próximo passo: retomar o treino em andamento vem antes do treino do dia. Só pelo registro:
  // a memória da bolha não sabe do teto de 3 h nem do treino concluído em outro aparelho.
  // Sem as duas leituras confirmadas (offline, cache, ciclo trocado) não destaca: o cartão do dia e a aba Treino abrem o treino.
  const retomadaAgora = () => retomada(atual?.doc.id, mesosOk && registrosOk, registros, Date.now())
  const emCurso = retomadaAgora()
  const retomar = emCurso?.rota
  const renderizar = useVenceRetomada(uid, atual?.doc.id, retomar, emCurso?.venceEm)
  // No toque vale a hora de agora: vencida (timer ainda não disparou) não navega e volta o cartão do dia.
  const tocarRetomar = () => {
    const valida = retomadaAgora()
    if (valida) ir(valida.rota)
    else renderizar()
  }
  if (carregando || carregandoReg) return <Centro>Carregando…</Centro>
  const aoPagar = perfil?.status === 'ativo' && perfil.pagoAte ? () => setPix(true) : undefined
  const pagamento = avisoPagamento(perfil, hoje)

  const data = hoje.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' }).replace('-feira', '') // cabe numa linha ao lado do "Sair" em 360 px
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-4">
      <div className="flex items-center gap-3 pt-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-slate-400">{data[0].toUpperCase() + data.slice(1)}</p>
          <h1 className="truncate text-[28px] leading-tight">Olá, {nome.split(' ')[0]}</h1>
        </div>
        {INICIO_2027 ? <LogoFestivo className="shrink-0"><Logo className="h-6 text-white" /></LogoFestivo> : <>
          <BotaoSair />
          <a href="#/conta" aria-label="Minha conta" className="toque rounded-full">
            <Avatar img={foto?.img} nome={nome} selo={perfil?.selo} coroa={coroaAtiva(perfil)} tamanho={44} />
          </a>
        </>}
      </div>
      {anamnese.motivo && <AnamnesePendente primeira={anamnese.motivo === 'primeira'} />}
      {retomar && <Retomar rota={retomar} aoTocar={tocarRetomar} />}
      {erro || erroReg ? <ErroCarregar className="py-6" tentar={() => { if (erro) recarregar(); if (erroReg) recarregarReg() }} /> : <>
      {!retomar && !atual && <Estado titulo="Sem treino por enquanto" texto={semInternet ? TEXTO_SEM_INTERNET : 'Seu coach ainda não montou seu treino.'} />}
      {!retomar && atual?.estado.estado === 'antes' && <Estado titulo="Ciclo novo a caminho" texto={`Seu próximo ciclo começa em ${fmtData(atual.meso.inicio)}.`} />}
      {!retomar && atual?.estado.estado === 'depois' && <Estado titulo="Ciclo encerrado" texto="Mesociclo concluído — fale com seu coach." />}
      {atual?.estado.estado === 'durante' && <Treinos mesoId={atual.doc.id} meso={atual.meso} registros={registros} hoje={hoje} semDestaque={!!retomar} />}
      </>}
      {(erro || erroReg || atual?.estado.estado !== 'durante') && <FitaFesta />}
      {fisio.dados.length > 0 && <a href="#/fisio" className="flex min-h-11 items-center rounded-2xl border border-marca-500/50 bg-marca-950/60 p-4 font-semibold">Físio · {fisio.dados.length} {fisio.dados.length === 1 ? 'orientação do seu coach' : 'orientações do seu coach'}</a>}
      {INICIO_2027 ? <ParaVoce itens={ordenarFila([
        pagamento && { id: 'pagamento' as const, conteudo: <AvisoPagamento perfil={perfil!} hoje={hoje} situacao={pagamento} aoPagar={aoPagar} /> },
        relatorios.dados.length > 0 && { id: 'relatorio' as const, conteudo: <RelatorioPronto relatorios={relatorios.dados} mesos={mesos} /> },
        avaliacaoRecente(avaliacoes.dados[0]) && { id: 'avaliacao' as const, conteudo: <AvaliacaoPronta a={avaliacoes.dados[0]} /> },
        { id: 'cardio' as const, conteudo: <CardioHoje uid={uid} hoje={hoje} /> },
        { id: 'feedback' as const, conteudo: <FaixaFeedback soVisivel /> },
      ])} /> : <>
        <RelatorioPronto relatorios={relatorios.dados} mesos={mesos} />
        <AvaliacaoPronta a={avaliacoes.dados[0]} />
        <CardioHoje uid={uid} hoje={hoje} />
        <FaixaFeedback />
        <Quadros pagoAte={perfil?.pagoAte?.toMillis()} ultima={avaliacoes.dados[0]} aoPagar={aoPagar} />
      </>}
      {plano && <CartaoDoPlano uid={uid} plano={plano} base={lerPacote(perfil)} />}
      <CartaoAvaliacao uid={uid} plano={plano} base={lerPacote(perfil)} />
      <CartaoAulas uid={uid} plano={plano ?? null} base={lerPacote(perfil)} />
      {!INICIO_2027 && <>
        <a href="#/ranking" className="toque block">
          <Quadro className="flex items-center gap-3">
            <IconeQuadrado><IcTrofeu className="size-5" /></IconeQuadrado>
            <span className="flex-1 text-base font-semibold">Ranking dos alunos</span>
            <IcSeta className="size-5 text-slate-500" />
          </Quadro>
        </a>
        <CartaoCorrida abrir={() => setCorrida(true)} />
        <CartaoPrevia abrir={() => setPrevia(true)} />
      </>}
      <AnimatePresence>{corrida && <CorridaEmBreve fechar={() => setCorrida(false)} />}</AnimatePresence>
      <AnimatePresence>{previa && <PreviaAno uid={uid} fechar={() => setPrevia(false)} />}</AnimatePresence>
      <AnimatePresence>{pix && perfil && <PixPopup uid={uid} perfil={perfil} hoje={hoje} copiar={copiarPix} fechar={() => { setPix(false); setCopiarPix(false) }} />}</AnimatePresence>
    </main>
  )
}

// Treino iniciado e não concluído: é o próximo passo, no lugar do cartão do dia.
function Retomar({ rota, aoTocar }: { rota: string; aoTocar: () => void }) {
  const [, , semana, treino] = rota.split('/').slice(-4)
  return (
    <section className={cartaoGrande} aria-label="Treino em andamento">
      <Chip cor="bg-white/15 text-white">Em andamento</Chip>
      <h2 className="mt-3 text-[34px] leading-none text-white">Treino {treino}</h2>
      <p className="mt-2 text-sm text-white/80">Semana {semana} · o que você anotou está salvo</p>
      <button type="button" onClick={aoTocar} className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-white text-base font-bold text-marca-900 shadow-lg">
        Retomar treino <IcSeta className="size-5" />
      </button>
    </section>
  )
}

function Treinos({ mesoId, meso, registros, hoje, semDestaque }: { mesoId: string; meso: Meso; registros: RegistroAlerta[]; hoje: Date; semDestaque: boolean }) {
  const h = treinoDeHoje(meso, registros, hoje)
  if (!h) return <FitaFesta />
  const feitos = new Set(registros.filter((r) => r.realizado).map((r) => `${r.semana}-${r.treino}`))
  const hojeISO = dataSP(hoje)
  const treinoProx = 'treino' in h ? h.treino : null
  const dataTreino = 'treino' in h ? h.dataTreino : ''
  const ehHoje = !!dataTreino && dataTreino <= hojeISO
  const treinoHoje = ehHoje ? treinoProx : null // só vira "hoje" no dia dele
  const mesoHoje = comVolta(meso, registros, hoje)
  const sessao = treinoProx ? prescreverSessao(mesoHoje, h.semana, treinoProx) : null
  const semanaPol = semanaDePolimento(mesoHoje, h.semana)
  const diaPol = escopoPolimento(sessao) === 'dia'
  const abrir = () => ir(`/treino/${mesoId}/${h.semana}/${treinoProx}`) // só abre a tela: o cronômetro liga no "Iniciar treino"

  // Sua semana: 7 dias do calendário (com "dias" no meso) ou só os treinos, sem datas.
  const itens = meso.dias?.length
    ? diasDaSemana(meso, h.semana).map((d) => ({ rot: diaCurto(d.data), n: Number(d.data.slice(8)), treino: d.treino, data: d.data as string | null }))
    : Array.from({ length: meso.frequencia }, (_, i) => ({ rot: `T${i + 1}`, n: i + 1, treino: i + 1, data: null as string | null }))
  const feitosDia = new Set(meso.dias?.length ? registros.filter((r) => r.semana === h.semana).map((r) => diaDoFeito(meso, r, hoje)) : [])
  const dias = itens.map((d) => {
    if (d.data) {
      // Com `dias`: o check vai no dia em que foi feito (pode ser um dia sem treino marcado).
      const estado = feitosDia.has(d.data) ? 'feito'
        : d.data === hojeISO && treinoProx != null && !('feito' in h && h.feito) ? 'hoje'
        : d.treino != null && d.data < hojeISO ? 'perdido'
        : d.treino != null ? 'futuro' : 'folga'
      return { ...d, estado }
    }
    const feito = d.treino != null && feitos.has(`${h.semana}-${d.treino}`)
    const estado = feito ? 'feito' : !d.treino ? 'folga' : d.treino === treinoHoje ? 'hoje' : 'futuro'
    return { ...d, estado }
  })
  const total = meso.dias?.length ? dias.filter((d) => d.treino).length : dias.length
  const nFeitos = meso.dias?.length
    ? Math.min(new Set(registros.filter((r) => r.realizado && r.semana === h.semana).map((r) => r.treino)).size, total)
    : dias.filter((d) => d.estado === 'feito').length

  return (
    <>
      {semDestaque ? null : sessao && treinoProx ? (
        <section className={cartaoGrande}>
          <div aria-hidden className="absolute -right-16 -top-20 size-56 rounded-full bg-white/10 blur-2xl" />
          <div className="relative">
            <div className="flex items-center justify-between">
              <Chip cor="bg-white/15 text-white">{ehHoje ? 'Hoje' : `Próximo · ${quando(dataTreino, hojeISO)}`}</Chip>
              <span className="text-xs font-semibold text-white/70">Semana {h.semana} de {meso.semanas}</span>
            </div>
            {diaPol && !('feito' in h && h.feito) && (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-teal-300/20 px-3 py-1 text-sm font-semibold text-teal-50 ring-1 ring-teal-200/40">
                <IcQueda className="size-4" /> Polimento · treino mais leve
              </p>
            )}
            <h2 className="mt-3 text-[34px] leading-none text-white">{'feito' in h && h.feito ? <>Treino de hoje concluído <IcCheck className="inline size-6 align-[-3px]" /></> : `Treino ${treinoProx}`}</h2>
            <p className="mt-2 flex items-center gap-3 text-sm text-white/80">
              <span>{sessao.exercicios.length} exercícios</span>
              <span className="flex items-center gap-1"><IcRelogio className="size-4" /> ≈ {fmtMin(sessao.tempoMin)}</span>
            </p>
            <p className="mt-3 text-[15px] leading-snug text-white/90">
              {sessao.exercicios.slice(0, 2).map((e) => e.slot.nome).join(' · ')}
              {sessao.exercicios.length > 2 && <span className="text-white/60"> +{sessao.exercicios.length - 2}</span>}
            </p>
            <button type="button" onClick={abrir} className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-white text-base font-bold text-marca-900 shadow-lg">
              {'feito' in h && h.feito ? 'Ver treino' : ehHoje ? 'Ver treino de hoje' : 'Ver próximo treino'} <IcSeta className="size-5" />
            </button>
          </div>
        </section>
      ) : (
        <section className={cartaoGrande}>
          {/* Sem `dias`, "descanso" quer dizer que todos os treinos da semana foram feitos. */}
          <h2 className="text-[28px] leading-tight text-white">{meso.dias?.length ? 'Hoje é descanso' : <>Semana concluída <IcCheck className="inline size-6 align-[-3px]" /></>}</h2>
          {'proximo' in h && h.proximo && (
            <p className="mt-2 text-[15px] text-white/85">Próximo: Treino {h.proximo.treino} · {diaCurto(h.proximo.dataTreino)}, {Number(h.proximo.dataTreino.slice(8))}</p>
          )}
        </section>
      )}
      <FitaFesta />

      <Quadro>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-base">Sua semana</h3>
            {semanaPol && <p className="flex items-center gap-1 text-xs font-semibold text-teal-300"><IcQueda className="size-3.5" /> Semana de polimento: mais leve de propósito</p>}
          </div>
          <span className="flex items-center gap-1 text-sm font-semibold text-emerald-400">
            <IcFogo className="size-4" /> {nFeitos} de {total} feitos
          </span>
        </div>
        <div className="grid gap-1.5 text-center" style={{ gridTemplateColumns: `repeat(${dias.length}, minmax(0, 1fr))` }}>
          {dias.map(({ rot, n, estado, treino }) => (
            <div key={rot} className="flex flex-col items-center gap-1.5">
              <span className={`text-[11px] font-semibold ${estado === 'hoje' ? 'text-white' : 'text-slate-500'}`}>{rot}</span>
              <span
                className={`grid size-10 place-items-center rounded-full text-sm font-bold ${
                  estado === 'feito' ? 'bg-emerald-500/20 text-emerald-300'
                  : estado === 'hoje' ? 'bg-marca-500 text-white ring-4 ring-marca-500/30'
                  : estado === 'futuro' ? 'text-slate-200 ring-1 ring-white/20'
                  : estado === 'perdido' ? 'bg-white/5 text-slate-500 line-through decoration-2'
                  : 'text-slate-600'
                }`}
              >
                {estado === 'feito' ? <IcCheck className="size-5" /> : n}
              </span>
              <span className="h-3 text-[10px] font-semibold text-slate-500">{treino && itens.length === 7 ? `T${treino}` : ''}</span>
            </div>
          ))}
        </div>
      </Quadro>
    </>
  )
}

// Último relatório liberado pelo coach.
function RelatorioPronto({ relatorios, mesos }: { relatorios: { mesoId: string; liberadoEm: { toMillis(): number } | null }[]; mesos: (MesoSalvo & { id: string })[] }) {
  const ultimo = [...relatorios].sort((a, b) => (b.liberadoEm?.toMillis() ?? 0) - (a.liberadoEm?.toMillis() ?? 0))[0]
  if (!ultimo) return null
  const nome = mesos.find((x) => x.id === ultimo.mesoId)?.nome
  return (
    <a href={`#/relatorio/${ultimo.mesoId}`} className="toque block">
      <Quadro className="flex items-center gap-3">
        <IconeQuadrado><IcGrafico className="size-5" /></IconeQuadrado>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Seu relatório{nome ? ` do ciclo ${nome}` : ''} está pronto</p>
          <p className="text-xs text-slate-400">Veja sua evolução e o recado do coach</p>
        </div>
        <IcSeta className="size-5 text-slate-400" />
      </Quadro>
    </a>
  )
}

// Lembrete da anamnese: primeira vez ou confirmação de fim de ciclo (só lembra; a trava é só no "Iniciar treino" do aluno novo).
function AnamnesePendente({ primeira }: { primeira: boolean }) {
  return (
    <a href="#/anamnese" className="toque block">
      <Quadro className="flex items-center gap-3 ring-1 ring-marca-400/40">
        <IconeQuadrado><IcPrancheta className="size-5" /></IconeQuadrado>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{primeira ? 'Responda a anamnese (3 min)' : 'Confirme sua anamnese'}</p>
          <p className="text-xs text-slate-400">{primeira ? 'Seu coach precisa conhecer sua saúde' : 'Um ciclo terminou: nada mudou?'}</p>
        </div>
        <IcSeta className="size-5 text-slate-400" />
      </Quadro>
    </a>
  )
}

const avaliacaoRecente = (a?: { liberadoEmMs?: number }) => !!a?.liberadoEmMs && Date.now() - a.liberadoEmMs <= 7 * 86400000

// Avaliação física liberada mais recente (a lista já vem da mais nova para a mais antiga).
function AvaliacaoPronta({ a }: { a?: { id: string; liberadoEmMs?: number } }) {
  if (!a || !avaliacaoRecente(a)) return null
  return (
    <a href={`#/avaliacao/${a.id}`} className="toque block">
      <Quadro className="flex items-center gap-3">
        <IconeQuadrado><IcGrafico className="size-5" /></IconeQuadrado>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Sua avaliação física está pronta</p>
          <p className="text-xs text-slate-400">Veja suas medidas e a sua evolução</p>
        </div>
        <IcSeta className="size-5 text-slate-400" />
      </Quadro>
    </a>
  )
}

// `dia` = YYYY-MM-DD de São Paulo.
function jaViuPopup(dia: string) {
  try { return localStorage.getItem(`pixPopup:${dia}`) != null } catch { return false }
}
function marcarPopup(dia: string) {
  try { localStorage.setItem(`pixPopup:${dia}`, '1') } catch { /* sem armazenamento: abre de novo na próxima visita */ }
}

// Pop-up do Pix: perto do vencimento ("adiantar"), ou a qualquer hora pelo quadro Pagamento.
function PixPopup({ uid, perfil, hoje, copiar, fechar }: { uid: string; perfil: Usuario; hoje: Date; copiar: boolean; fechar: () => void }) {
  const faltam = vencePerto(perfil, hoje)
  const prazo = faltam === 0 ? 'hoje' : faltam === 1 ? 'amanhã' : `em ${faltam} dias`
  const data = dataCurta(perfil.pagoAte!.toDate())
  return (
    <Modal rotulo="Pagar mensalidade" aoFechar={fechar}>
      <div className="space-y-3">
        <div className="text-center">
          <h2 className="text-lg font-bold">{faltam != null ? 'Quer adiantar a mensalidade?' : 'Mensalidade'}</h2>
          <p className="text-sm text-slate-400">
            {faltam != null ? `Vence ${prazo} (${data}). Se quiser, já pode pagar com Pix.` : `Vence em ${data}`}
          </p>
        </div>
        <PagarPix uid={uid} perfil={perfil} copiarAoAbrir={copiar} />
        <Botao className="w-full" onClick={fechar}>Agora não</Botao>
      </div>
    </Modal>
  )
}

function Quadros({ pagoAte, ultima, aoPagar }: { pagoAte?: number; ultima?: { id: string; data: string }; aoPagar?: () => void }) {
  const emDia = pagoAte != null && pagoAte > Date.now()
  const pagamento = (
    <Quadro className="h-full space-y-3">
      <IconeQuadrado cor={emDia ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'}><IcCartao className="size-5" /></IconeQuadrado>
      <div>
        {!emDia && pagoAte != null && <Chip cor="bg-rose-500/15 text-rose-300">Vencido</Chip>}
        <p className="mt-2 text-sm font-semibold">Pagamento</p>
        <p className="text-xs text-slate-400">{pagoAte != null ? `${emDia ? 'Em dia · pago até' : 'Venceu em'} ${fmtData(new Date(pagoAte - 3 * 3600_000).toISOString())}` : '…'}</p>
        {PIX && <p className="mt-1 text-xs font-semibold text-marca-300">Pagar com Pix</p>}
      </div>
    </Quadro>
  )
  return (
    <div className="grid grid-cols-2 gap-3">
      <a href="#/evolucao" className="toque block">
        <Quadro className="h-full space-y-3">
          <IconeQuadrado><IcGrafico className="size-5" /></IconeQuadrado>
          <div>
            <p className="text-sm font-semibold">Evolução</p>
            <p className="text-xs text-slate-400">cargas, recordes e conquistas</p>
          </div>
        </Quadro>
      </a>
      {PIX && aoPagar ? <a href="#/" role="button" onClick={(e) => { e.preventDefault(); aoPagar() }} className="toque block">{pagamento}</a> : pagamento}
      {(() => {
        const q = (
          <Quadro className="h-full space-y-3">
            <IconeQuadrado cor="bg-white/8 text-slate-300"><IcPrancheta className="size-5" /></IconeQuadrado>
            <div>
              <p className="text-sm font-semibold">{ultima ? 'Avaliações' : 'Ainda sem avaliação'}</p>
              <p className="text-xs text-slate-400">{ultima ? `última: ${dataBR(ultima.data).slice(0, 5)}` : 'peso, medidas e % de gordura'}</p>
            </div>
          </Quadro>
        )
        return ultima ? <a href={`#/avaliacao/${ultima.id}`} className="toque block">{q}</a> : q
      })()}
      <a href="#/metodos" className="toque block">
        <Quadro className="h-full space-y-3">
          <IconeQuadrado cor="bg-fuchsia-500/15 text-fuchsia-300"><IcLivro className="size-5" /></IconeQuadrado>
          <div>
            <p className="text-sm font-semibold">Guia de métodos</p>
            <p className="text-xs text-slate-400">Dropset, Biset, Rest-pause…</p>
          </div>
        </Quadro>
      </a>
    </div>
  )
}
