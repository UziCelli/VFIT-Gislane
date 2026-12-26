import { useEffect, useState } from 'react'
import { cancelarReposicao, criarDesmarcacao, criarRemarcacao, cancelarRemarcacao, liberarOcupacao, acrescentarOcupacao } from '../../lib/acoes'
import {
  anoMesSP, aulasNoMes, comAntecedencia, DIAS_CURTOS, eDoCoach, DURACAO_PADRAO, horarioDe, idRemarcacao, nomeMes, opcoesDeRemarcacao, podeCancelar, podeRemarcar, primeiroNLivre, remarcacoesNaSemana, rotuloAula,
  rotuloDia, segundaSP, semanaDe, type Aula, type PacoteBase,
} from '../../lib/aulas'
import { aulasDoAluno, reposicoesDoPlano, resumoPlano, textoAvaliacoes, textoPacoteAluno, type PlanoComId } from '../../lib/planos'
import { TEXTO_SEM_INTERNET, useHoje, useSemInternet } from '../../lib/hooks'
import { registrarErro } from '../../lib/log'
import { NAO_CONFIRMADO, REPOSICAO_MUDOU } from '../../lib/reporAula'
import { usePlanoDoAluno } from '../../lib/usePlanos'
import { useAgendamentosDoAluno, useAulasDoAluno, useHorariosCoach, useLivreDeOutros } from '../../lib/useAgenda'
import { bateComAvaliacao, mesDe, nomeDoMes, rotuloAvaliacao } from '../../lib/avaliacaoAgenda'
import { mostraCartaoAulas, aulasQueEntram, conflitosDaMudanca, SEMANAS_SIMULACAO, textoPacoteEstendido, N_REPOE_COACH_MAX, podeCancelarReposicao, podeDesmarcar, primeiroNLivre as primeiroNDesmarcacao, saldoReposicao, textoDesmarcar, textoSaldo, textoUsadasMes, usadasNoMes, type Desmarcacao, type Reposicao } from '../../lib/reposicoes'
import MarcarReposicao from '../agenda/MarcarReposicao'
import MudarAula, { type OpcaoMudar, type OpcoesMudar } from './MudarAula'
import { IcSeta } from '../../icones'
import { Quadro } from '../../vidro'
import { Aviso, Botao, Folha, Msg } from '../../ui'
import { BotaoVoltar } from '../../voltar'

const DIA = 24 * 3600_000
const dataCurta = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })
// "seg 07/12 · 11:00"
const rotuloCompleto = (t: number) => `${DIAS_CURTOS[horarioDe(t).dia]} ${dataCurta(t)} · ${horarioDe(t).hora}`

// Cartão do plano no Início: mensal "Dezembro: 9 aulas no seu plano"; pacote "Faltam 4 de 10 aulas · última em qua 17/12" ou
// "Seu pacote fechou. Fale com o coach para renovar."; online e híbrida: o nome do plano (e as avaliações da híbrida).
export function CartaoDoPlano({ uid, plano, base }: { uid: string; plano: PlanoComId; base?: PacoteBase }) {
  const comAulas = plano.tipo === 'mensal' || plano.tipo === 'pacote'
  const agora = useHoje().getTime()
  const a = useAulasDoAluno(comAulas ? uid : null, plano, base, agora)
  const fixos = a.fixos
  let detalhe: string
  if (plano.tipo === 'hibrida') detalhe = `Inclui ${textoAvaliacoes(plano.avaliacoesMes)}`
  else if (plano.tipo === 'online') detalhe = 'Consultoria online'
  else if (plano.tipo === 'pacote') {
    const { pacote } = a
    detalhe = pacote ? textoPacoteAluno(pacote.restantes, plano.aulasPacote ?? 0, pacote.ultima !== null ? rotuloDia(pacote.ultima) : null, pacote.fechado) : resumoPlano(plano)
  } else if (fixos.dados.length > 0) {
    const { ano, mes } = anoMesSP(agora)
    const n = aulasNoMes(fixos.dados, ano, mes)
    detalhe = `${nomeMes(mes)}: ${n} ${n === 1 ? 'aula' : 'aulas'} no seu plano`
  } else detalhe = resumoPlano(plano)
  return (
    <Quadro>
      <p className="text-base font-bold">Seu plano: {plano.nome}</p>
      <p className="text-sm text-slate-400">{detalhe}</p>
    </Quadro>
  )
}

// Cartão do Início: só para aluno com plano de aulas e com horários fixos. Mostra a próxima aula.
export function CartaoAulas({ uid, plano, base }: { uid: string; plano: PlanoComId | null; base?: PacoteBase }) {
  const comAulas = !!plano && (plano.tipo === 'mensal' || plano.tipo === 'pacote')
  const agora = useHoje().getTime()
  // Sempre carrega reposições e desmarcações: online, híbrida ou sem plano mostram só as reposições (sem fixos e sem marcar).
  const { fixos, futuras, pacote, desm, repos } = useAulasDoAluno(uid, plano ?? { tipo: 'online' }, base, agora)
  const saldo = saldoReposicao(desm.dados, repos.dados)
  // Sem fixos o cartão continua se houver reposição futura ou crédito (é a única porta para marcar/cancelar); pacote fechado: ver mostraCartaoAulas.
  if (!mostraCartaoAulas({ comAulas, nFixos: comAulas ? fixos.dados.length : 0, pacoteFechado: !!pacote?.fechado, nFuturas: futuras.length, nReposFuturas: repos.dados.filter((x) => x.em >= agora).length, saldo })) return null
  const prox = futuras[0]
  return (
    <a href="#/aulas" className="toque block">
      <Quadro className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold">{comAulas ? 'Minhas aulas' : 'Minhas reposições'}</p>
          <p className="text-sm text-slate-400">{prox ? `Próxima: ${rotuloAula(prox.inicio)} (${dataCurta(prox.inicio)})` : (saldo > 0 ? textoSaldo(saldo) : comAulas ? 'Nenhuma aula nas próximas duas semanas' : 'Suas reposições')}</p>
        </div>
        <IcSeta className="size-5 text-slate-500" />
      </Quadro>
    </a>
  )
}

type Mostrada = { repo: Reposicao; marca?: Desmarcacao }

// Minhas aulas: próximas aulas das 2 semanas; "Mudar" (> 24 h) abre a folha com remarcar, desmarcar e cancelar. Tocar no horário já salva, com "Desfazer" por 5 s.
export default function MinhasAulas({ uid, planoId, base }: { uid: string; planoId?: string; base?: PacoteBase }) {
  const agora = useHoje().getTime()
  const plano = usePlanoDoAluno(planoId)
  const horarios = useHorariosCoach()
  // Avaliações marcadas: uma aula não pode ir (remarcar) nem voltar (cancelar a remarcação) para o horário de uma delas.
  const ags = useAgendamentosDoAluno(uid) // inclui as avulsas que o coach marca sem limite do plano
  const duracao = horarios.dados?.duracaoMin ?? DURACAO_PADRAO
  const semInternet = useSemInternet()
  const [mudando, setMudando] = useState<Aula | null>(null) // aula com a folha "Mudar" aberta
  // A reposição e a desmarcação (com as revisões) como estavam ao abrir a confirmação / a folha "Mudar": é isso que se cancela.
  const [cancelandoRepo, setCancelandoRepo] = useState<Mostrada | null>(null)
  const [repoMudando, setRepoMudando] = useState<Mostrada | undefined>(undefined)
  // "Conferir reposição" do aviso: folha com o estado atual; `pedido` = o que estava na tela ao pedir a confirmação.
  const [conferindo, setConferindo] = useState<{ id: string; pedido?: Mostrada } | null>(null)
  const [marcandoRepo, setMarcandoRepo] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState<{ texto: string; desfazer?: () => Promise<unknown>; conferir?: string } | null>(null)
  useEffect(() => {
    if (!aviso) return
    const id = setTimeout(() => setAviso(null), aviso.desfazer || aviso.conferir ? 5000 : 3000)
    return () => clearTimeout(id)
  }, [aviso])

  // Plano online/híbrida/sem plano: só as reposições (sem fixos). O aluno ainda vê e cancela (> 24 h) as reposições válidas; não marca nova (regras).
  const comAulas = !!plano && (plano.tipo === 'mensal' || plano.tipo === 'pacote')
  const { todas, futuras, pacote, fixos, rem, desm, repos, carregando: carregandoAulas } = useAulasDoAluno(uid, plano ?? { tipo: 'online' }, base, agora)
  // Só deixa gravar horário com tudo carregado (aulas, remarcações, desmarcações, reposições, avaliações e horários do coach).
  const livreDeOutros = useLivreDeOutros(uid, true, duracao, [...todas.map((a) => a.inicio), ...ags.dados.map((v) => v.em)])
  const pronto = !carregandoAulas && !ags.carregando && !horarios.carregando && !livreDeOutros.carregando
  // Destinos possíveis de remarcação com os dados de agora (a lista da tela e a revalidação ao tocar usam a mesma conta).
  const destinos = (a: Aula) => (horarios.dados ? opcoesDeRemarcacao(a, horarios.dados.livres, todas, agora, duracao).filter((t) => !bateComAvaliacao(t, ags.dados, duracao) && livreDeOutros(t)) : [])
  const seg = segundaSP(agora)
  // Reposições além das 2 semanas da lista: ficam numa seção própria (senão o aluno não as veria nem cancelaria).
  const reposDepois = repos.dados.filter((x) => x.em >= seg + 14 * DIA).sort((a, b) => a.em - b.em)
  const limite = plano?.ativo && !pacote?.fechado ? plano.remarcacoesSemana : 0
  const falha = (e: unknown) => {
    registrarErro('gravacao', `remarcacao: ${(e as { code?: string })?.code ?? e}`, e)
    setErro((e as { aviso?: string })?.aviso ?? 'Não deu para gravar. Tente de novo.')
    setEnviando(false)
  }
  const mostrada = (id: string): Mostrada | undefined => {
    const repo = repos.dados.find((r) => r.id === id)
    return repo && { repo, marca: desm.dados.find((d) => d.id === id) }
  }
  // Cancela só o que estava na tela (o servidor confere horário e revisões). Sem a desmarcação, não confirma.
  const cancelarRepo = ({ repo, marca }: Mostrada) =>
    cancelarReposicao({ id: repo.id, alunoId: uid, em: repo.em, rev: repo.rev, origemEm: marca?.em, tipo: marca?.tipo, marcaRev: marca?.rev }, true)
      .catch((e) => { throw Object.assign(e, { aviso: (e as Error).message === 'mudou' ? REPOSICAO_MUDOU : NAO_CONFIRMADO }) })
  // Grava e fecha a folha; em erro ela fica aberta com a mensagem. `av` = aviso de sucesso (com Desfazer, se houver).
  const executar = (p: Promise<unknown>, av?: { texto: string; desfazer?: () => Promise<unknown> }) => {
    setErro('')
    setEnviando(true)
    p.then(() => { setMudando(null); setMarcandoRepo(false); setEnviando(false); if (av) setAviso(av) }).catch(falha)
  }
  // Estado atual da reposição do aviso. Cancelar é o caminho normal: confirmação sobre o que está na tela; recusou, confirma de novo.
  const folhaConferir = ({ id, pedido }: { id: string; pedido?: Mostrada }) => {
    const atual = mostrada(id)
    const fechar = () => { setConferindo(null); setErro('') }
    const confirmar = (p: Mostrada) => {
      setErro('')
      setEnviando(true)
      cancelarRepo(p).then(() => { setEnviando(false); setConferindo(null); setAviso({ texto: 'Reposição cancelada' }) })
        .catch((e) => { falha(e); setConferindo({ id }) })
    }
    return (
      <Folha titulo="Sua reposição" onFechar={fechar}>
        {erro && <Aviso>{erro}</Aviso>}
        {semInternet && <Aviso>{TEXTO_SEM_INTERNET}</Aviso>}
        {pedido ? (
          <>
            <p className="text-sm">Cancelar a reposição de {rotuloAvaliacao(pedido.repo.em)}? O crédito volta para você.</p>
            <div className="flex gap-2">
              <Botao tipo="alerta" carregando={enviando} disabled={semInternet || enviando} onClick={() => confirmar(pedido)}>Sim, cancelar</Botao>
              <Botao disabled={enviando} onClick={() => setConferindo({ id })}>Manter</Botao>
            </div>
          </>
        ) : atual ? (
          <>
            <p className="text-sm">Reposição marcada para {rotuloCompleto(atual.repo.em)}.</p>
            {!podeCancelarReposicao(atual.repo, agora) ? <p className="text-xs text-slate-400">Faltam menos de 24 horas: fale com seu coach.</p>
              : orfa(id) ? <p className="text-xs text-slate-400">Para cancelar, fale com seu coach.</p>
                : <Botao disabled={semInternet} onClick={() => { setErro(''); setConferindo({ id, pedido: atual }) }}>Cancelar reposição</Botao>}
          </>
        ) : <p className="text-sm">Essa reposição não está na agenda agora. Confira a lista.</p>}
        <Botao tipo="fantasma" className="w-full" onClick={fechar}>Fechar</Botao>
      </Folha>
    )
  }
  const desfazer = () => {
    const f = aviso?.desfazer
    setAviso(null)
    f?.().then(() => setAviso({ texto: 'Desfeito' })).catch(falha)
  }

  const reposMes = plano?.ativo ? reposicoesDoPlano(plano) : 0
  const saldo = saldoReposicao(desm.dados, repos.dados)
  const mesAgora = mesDe(agora)
  function desmarcar(a: Aula) {
    const n = primeiroNDesmarcacao(desm.dados, uid, mesDe(a.inicio), Math.min(reposMes, N_REPOE_COACH_MAX))
    if (n === null) return setErro('Você já usou as reposições deste mês. Fale com o coach.')
    // Regra única: simula a lista sem e com a desmarcação (pacote se estende) e confere a aula que entra contra avaliações e reposições.
    const sim = (d: typeof desm.dados) => aulasDoAluno(plano ?? null, fixos.dados, rem.dados, base, agora, SEMANAS_SIMULACAO, d, repos.dados).fixas
    const nova = { id: 'simulada', alunoId: uid, em: a.inicio, tipo: 'repoe' as const }
    const antes = sim(desm.dados)
    const depois = sim([...desm.dados, nova])
    const c = conflitosDaMudanca(antes, depois, repos.dados, ags.dados, agora, duracao)[0]
    if (c) return setErro(textoPacoteEstendido(c, 'aluno'))
    // Pacote: a aula que entra no fim também não pode cair em horário de outro aluno, e passa a contar na ocupação.
    const entram = aulasQueEntram(antes, depois, agora).map((x) => x.inicio)
    const ocupada = entram.find((t) => !livreDeOutros(t))
    if (ocupada !== undefined) return setErro(`A aula extra do pacote cairia em ${rotuloAula(ocupada)}, horário de outro aluno. Fale com o coach.`)
    // Depois de o servidor aceitar, tira o aluno da contagem do horário (os colegas, se houver, continuam nela).
    executar(criarDesmarcacao(uid, n, a.inicio, 'repoe', false).then(() => { void liberarOcupacao(a.inicio); for (const t of entram) void acrescentarOcupacao(t) }))
  }

  // Tocar no horário já salva (mesmas conferências do antigo "Confirmar").
  function remarcar(a: Aula, t: number) {
    if (enviando) return
    if (semInternet) return setErro(TEXTO_SEM_INTERNET)
    if (desm.dados.some((x) => x.em === a.inicio)) { setMudando(null); return setErro('Esta aula foi desmarcada. Escolha outra para remarcar.') } // origem desmarcada
    if (!pronto || !destinos(a).includes(t)) return setErro('Este horário não está mais disponível. Escolha outro.') // destino revalidado (reposição, avaliação ou aula nova)
    const semana = semanaDe(a.inicio)
    const n = primeiroNLivre(rem.dados, uid, semana, limite)
    if (n === null) return setErro('Você já usou as remarcações desta semana.')
    executar(criarRemarcacao(uid, n, a.inicio, t), {
      texto: `Remarcada para ${rotuloCompleto(t)}`,
      desfazer: () => cancelarRemarcacao(idRemarcacao(uid, semana, n), { paraEm: t, deEm: a.inicio }),
    })
  }

  // Reposição órfã (sem marcação): o aluno não consegue cancelar (as regras não provam o vínculo) e não há crédito a prometer.
  const orfa = (id: string) => !desm.carregando && !desm.erro && !desm.dados.some((d) => d.id === id)

  const opcoesDe = (a: Aula): OpcoesMudar => {
    const rot = rotuloCompleto(a.inicio)
    if (a.reposicao) {
      if (a.reposicaoId && orfa(a.reposicaoId)) return { acoes: [{ titulo: 'Cancelar reposição', sub: 'Fale com seu coach', desligada: true, onFazer: () => {} }] }
      return { acoes: [{ titulo: 'Cancelar reposição', sub: semInternet ? 'Precisa de internet' : 'O crédito volta para você', desligada: semInternet, confirma: `Cancelar a reposição de ${rot}? O crédito volta para você.`, botao: 'Cancelar reposição', onFazer: () => repoMudando && executar(cancelarRepo(repoMudando)) }] }
    }
    if (a.remarcada && a.remarcacaoId && a.deEm !== undefined) {
      const deEm = a.deEm
      const id = a.remarcacaoId
      const ok = pronto && rem.dados.some((r) => r.id === id && podeCancelar(r, agora, todas, duracao) && !bateComAvaliacao(r.deEm, ags.dados, duracao) && livreDeOutros(r.deEm)) // outro aluno pode ter ocupado o horário original
      return { acoes: [{ titulo: 'Cancelar remarcação', sub: ok ? `Volta para ${rotuloAula(deEm)}` : 'O horário de volta não está livre', desligada: !ok, confirma: `Voltar para ${rotuloAula(deEm)}?`, botao: 'Voltar à aula', onFazer: () => executar(cancelarRemarcacao(id, { paraEm: a.inicio, deEm })) }] }
    }
    const usadas = remarcacoesNaSemana(rem.dados, semanaDe(a.inicio))
    const pode = pronto && podeRemarcar(a, rem.dados, uid, limite, agora)
    const acoes: OpcaoMudar[] = []
    if (podeDesmarcar(a, desm.dados, uid, reposMes, agora)) {
      acoes.push({ titulo: 'Não vou', sub: `Desmarca e ganha reposição · ${usadasNoMes(desm.dados, mesDe(a.inicio))} de ${reposMes}`, confirma: `Desmarcar ${rot}? Você ganha 1 reposição.`, botao: 'Desmarcar', onFazer: () => (semInternet ? setErro(TEXTO_SEM_INTERNET) : desmarcar(a)) })
    } else if (plano?.ativo && !a.falta) {
      acoes.push({ titulo: 'Não vou', sub: 'Sem reposição este mês · fale com o coach', desligada: true, onFazer: () => {} })
    }
    return {
      outro: { titulo: 'Outro horário', sub: !pronto ? 'Carregando…' : pode ? `Nesta semana · ${usadas} de ${limite} usadas` : limite === 0 ? 'Seu plano não tem remarcação' : `Você já usou ${usadas} de ${limite} nesta semana`, desligada: !pode },
      acoes,
    }
  }

  const carregando = (fixos.carregando || rem.carregando) && fixos.dados.length === 0
  const desmFuturas = desm.dados.filter((d) => d.tipo === 'repoe' && d.em >= agora)
  const itens = [...futuras.map((a) => ({ inicio: a.inicio, a })), ...desmFuturas.map((d) => ({ inicio: d.em, a: undefined as Aula | undefined }))].sort((x, y) => x.inicio - y.inicio)
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-4">
      <BotaoVoltar para="/" />
      <div className="space-y-1">
        <h1 className="text-[28px] leading-tight">Minhas aulas</h1>
        <p className="text-sm text-slate-400">Mudanças só com mais de 24 h de antecedência</p>
      </div>
      {erro && !mudando && <Aviso>{erro}</Aviso>}
      {carregando ? (
        <Msg>Carregando…</Msg>
      ) : itens.length === 0 ? (
        <Quadro className="text-slate-400">{semInternet ? TEXTO_SEM_INTERNET : pacote?.fechado ? 'Seu pacote fechou. Fale com o coach para renovar.' : 'Você ainda não tem aulas marcadas. Fale com seu coach.'}</Quadro>
      ) : (
        [0, 1].map((s) => {
          const ini = seg + s * 7 * DIA
          const daSemana = itens.filter((x) => x.inicio >= ini && x.inicio < ini + 7 * DIA)
          if (daSemana.length === 0) return null
          const usadas = remarcacoesNaSemana(rem.dados, semanaDe(ini))
          return (
            <section key={s} className="space-y-2">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-base font-bold">{s === 0 ? 'Esta semana' : 'Próxima semana'}</h2>
                {plano && <p className="text-xs text-slate-400">Remarcações: {usadas} de {plano.remarcacoesSemana}</p>}
              </div>
              {daSemana.map(({ inicio, a }) => (
                <Quadro key={`${inicio}${a ? '' : 'd'}`} className="space-y-1">
                  <div className="flex items-center gap-2">
                    <p className={`min-w-0 flex-1 text-base font-semibold tabular-nums ${a ? '' : 'text-slate-400 line-through'}`}>{rotuloCompleto(inicio)}</p>
                    {a?.remarcada && <span className="rounded-full bg-amber-500/20 px-2 py-1 text-xs font-semibold text-amber-300">Remarcada</span>}
                    {a?.reposicao && <span className="rounded-full bg-sky-500/20 px-2 py-1 text-xs font-semibold text-sky-300">Reposição</span>}
                    {a?.falta && <span className="rounded-full bg-red-500/20 px-2 py-1 text-xs font-semibold text-red-300">Faltou</span>}
                    {!a && <span className="rounded-full bg-white/10 px-2 py-1 text-xs font-semibold text-slate-300">Desmarcada</span>}
                  </div>
                  {a?.remarcada && a.deEm !== undefined && <p className="text-xs text-slate-400">Era {rotuloAula(a.deEm)}</p>}
                  {!a && <p className="text-xs text-slate-400">Você ganhou 1 reposição</p>}
                  {a?.remarcada && a.remarcacaoId && eDoCoach({ id: a.remarcacaoId }) ? (
                    <p className="text-xs text-slate-400">Remarcada pelo coach</p>
                  ) : a && !a.falta && (comAntecedencia(a.inicio, agora) ? (
                    <Botao disabled={!pronto} onClick={() => { setMudando(a); setRepoMudando(a.reposicaoId ? mostrada(a.reposicaoId) : undefined); setErro('') }}>Mudar</Botao>
                  ) : (
                    <p className="text-xs text-slate-400">menos de 24 h</p>
                  ))}
                </Quadro>
              ))}
            </section>
          )
        })
      )}

      {!comAulas && saldo > 0 && (
        <Quadro className="space-y-2">
          <h2 className="text-base font-bold">Reposições</h2>
          <p className="text-sm">{textoSaldo(saldo)}</p>
          <p className="text-xs text-slate-400">Seu plano atual não tem aulas presenciais. Fale com o coach para marcar.</p>
        </Quadro>
      )}
      {plano && comAulas && (reposicoesDoPlano(plano) > 0 || saldo > 0) && (
        <Quadro className="space-y-2">
          <h2 className="text-base font-bold">Reposições</h2>
          <p className="text-sm text-slate-400">{usadasNoMes(desm.dados, mesAgora)} de {reposicoesDoPlano(plano)} usadas em {nomeDoMes(mesAgora)}</p>
          {saldo > 0 ? (
            <>
              <p className="text-sm">{textoSaldo(saldo)}</p>
              <Botao tipo="primario" disabled={!pronto} onClick={() => { setMarcandoRepo(true); setErro('') }}>Marcar reposição</Botao>
            </>
          ) : (
            <p className="text-sm text-slate-400">Nenhuma reposição para marcar.</p>
          )}
          {saldo > 0 && <p className="text-xs text-slate-400">O crédito não vence.</p>}
        </Quadro>
      )}

      {reposDepois.length > 0 && (
        <Quadro className="space-y-2">
          <h2 className="text-base font-bold">Próximas reposições</h2>
          {reposDepois.map((x) => (
            <div key={x.id} className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 text-sm font-semibold">{rotuloAula(x.em)} · {dataCurta(x.em)}</p>
              <span className="rounded-full bg-sky-500/20 px-2 py-1 text-xs font-semibold text-sky-300">Reposição</span>
              {podeCancelarReposicao(x, agora) && (
                orfa(x.id) ? <p className="w-full text-xs text-slate-400">Para cancelar, fale com seu coach.</p> : cancelandoRepo?.repo.id === x.id ? (
                  <div className="w-full space-y-2">
                    <p className="text-sm">Cancelar a reposição de {rotuloAvaliacao(cancelandoRepo.repo.em)}? O crédito volta para você.</p>
                    <div className="flex gap-2">
                      <Botao tipo="alerta" disabled={semInternet || enviando} onClick={() => { executar(cancelarRepo(cancelandoRepo)); setCancelandoRepo(null) }}>Cancelar reposição</Botao>
                      <Botao onClick={() => setCancelandoRepo(null)}>Manter</Botao>
                    </div>
                  </div>
                ) : (
                  <Botao disabled={semInternet || enviando} onClick={() => setCancelandoRepo(mostrada(x.id) ?? null)}>Cancelar reposição</Botao>
                )
              )}
            </div>
          ))}
        </Quadro>
      )}

      {mudando && (
        <MudarAula
          titulo={rotuloCompleto(mudando.inicio)}
          opcoes={opcoesDe(mudando)}
          destinos={destinos(mudando)}
          erro={erro}
          ocupado={enviando || semInternet}
          onOutro={(t) => remarcar(mudando, t)}
          onFechar={() => { setMudando(null); setErro('') }}
        />
      )}
      {marcandoRepo && plano && (
        <Folha titulo="Marcar reposição" onFechar={() => setMarcandoRepo(false)}>
          <MarcarReposicao
            alunoId={uid}
            plano={plano}
            base={base}
            porCoach={false}
            salvarNoToque
            // O aviso nunca apaga: nada lido depois de gravar prova que é a mesma reposição. Ele leva a conferir.
            onSalvou={(r) => setAviso({ texto: `Reposição marcada para ${rotuloCompleto(r.em)}`, conferir: r.id })}
            onFechar={() => setMarcandoRepo(false)}
          />
        </Folha>
      )}
      {conferindo && folhaConferir(conferindo)}
      {aviso && (
        <div role="status" className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-md items-center gap-3 rounded-t-2xl border border-slate-700 bg-slate-800 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <p className="min-w-0 flex-1 text-sm font-semibold">{aviso.texto}</p>
          {aviso.desfazer && <Botao className="min-h-11" onClick={desfazer}>Desfazer</Botao>}
          {aviso.conferir && <Botao className="min-h-11" onClick={() => { setErro(''); setConferindo({ id: aviso.conferir! }); setAviso(null) }}>Conferir reposição</Botao>}
        </div>
      )}
    </main>
  )
}
