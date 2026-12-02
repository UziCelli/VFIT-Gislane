import { useState } from 'react'
import { apagarDesmarcacao, cancelarReposicao, criarDesmarcacao, criarRemarcacao, cancelarRemarcacao, liberarOcupacao, acrescentarOcupacao } from '../../lib/acoes'
import {
  anoMesSP, aulasNoMes, DURACAO_PADRAO, horarioDe, mesmoHorario, nomeMes, opcoesDeRemarcacao, podeCancelar, podeRemarcar, primeiroNLivre, remarcacoesNaSemana, rotuloAula,
  rotuloDia, segundaSP, semanaDe, textoRemarcou, type Aula, type Horario, type PacoteBase,
} from '../../lib/aulas'
import { aulasDoAluno, reposicoesDoPlano, resumoPlano, textoAvaliacoes, textoPacoteAluno, type PlanoComId } from '../../lib/planos'
import { TEXTO_SEM_INTERNET, useHoje, useSemInternet } from '../../lib/hooks'
import { registrarErro } from '../../lib/log'
import { usePlanoDoAluno } from '../../lib/usePlanos'
import { useAgendamentosDoAluno, useAulasDoAluno, useHorariosCoach, useLivreDeOutros } from '../../lib/useAgenda'
import { bateComAvaliacao, mesDe, nomeDoMes, rotuloAvaliacao } from '../../lib/avaliacaoAgenda'
import { mostraCartaoAulas, aulasQueEntram, conflitosDaMudanca, SEMANAS_SIMULACAO, textoPacoteEstendido, N_REPOE_COACH_MAX, podeCancelarReposicao, podeDesmarcar, primeiroNLivre as primeiroNDesmarcacao, saldoReposicao, textoDesmarcar, textoSaldo, textoUsadasMes, usadasNoMes } from '../../lib/reposicoes'
import MarcarReposicao from '../agenda/MarcarReposicao'
import { diasDe, horasDe } from '../../lib/painelHorarios'
import PainelHorarios from '../agenda/PainelHorarios'
import { IcSeta } from '../../icones'
import { Quadro } from '../../vidro'
import { Aviso, Botao, Msg } from '../../ui'
import { BotaoVoltar } from '../../voltar'

const DIA = 24 * 3600_000
const dataCurta = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })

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

// Minhas aulas (fase 3): próximas aulas das 2 semanas, remarcar para um horário livre da mesma semana (> 24 h) e cancelar a remarcação.
export default function MinhasAulas({ uid, planoId, base }: { uid: string; planoId?: string; base?: PacoteBase }) {
  const agora = useHoje().getTime()
  const plano = usePlanoDoAluno(planoId)
  const horarios = useHorariosCoach()
  // Avaliações marcadas: uma aula não pode ir (remarcar) nem voltar (cancelar a remarcação) para o horário de uma delas.
  const ags = useAgendamentosDoAluno(uid) // inclui as avulsas que o coach marca sem limite do plano
  const duracao = horarios.dados?.duracaoMin ?? DURACAO_PADRAO
  const semInternet = useSemInternet()
  const [aula, setAula] = useState<Aula | null>(null) // aula que está sendo remarcada
  const [novo, setNovo] = useState<number | null>(null) // horário escolhido, esperando confirmar
  const [cancelando, setCancelando] = useState<string | null>(null)
  const [desmarcando, setDesmarcando] = useState<number | null>(null) // início da aula que está pedindo confirmação de desmarcar
  const [cancelandoRepo, setCancelandoRepo] = useState<string | null>(null)
  const [marcandoRepo, setMarcandoRepo] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  // Plano online/híbrida/sem plano: só as reposições (sem fixos). O aluno ainda vê e cancela (> 24 h) as reposições válidas; não marca nova (regras).
  const comAulas = !!plano && (plano.tipo === 'mensal' || plano.tipo === 'pacote')
  const { todas, futuras, pacote, fixos, rem, desm, repos, carregando: carregandoAulas } = useAulasDoAluno(uid, plano ?? { tipo: 'online' }, base, agora)
  // Só deixa gravar horário com tudo carregado (aulas, remarcações, desmarcações, reposições, avaliações e horários do coach).
  const livreDeOutros = useLivreDeOutros(uid, true, duracao, [...todas.map((a) => a.inicio), ...ags.dados.map((v) => v.em)])
  const pronto = !carregandoAulas && !ags.carregando && !horarios.carregando && !livreDeOutros.carregando
  // Destinos possíveis de remarcação com os dados de agora (a lista da tela e a revalidação do confirmar usam a mesma conta).
  const destinos = (a: Aula) => (horarios.dados ? opcoesDeRemarcacao(a, horarios.dados.livres, todas, agora, duracao).filter((t) => !bateComAvaliacao(t, ags.dados, duracao) && livreDeOutros(t)) : [])
  const seg = segundaSP(agora)
  // Reposições além das 2 semanas da lista: ficam numa seção própria (senão o aluno não as veria nem cancelaria).
  const reposDepois = repos.dados.filter((x) => x.em >= seg + 14 * DIA).sort((a, b) => a.em - b.em)
  const limite = plano?.ativo && !pacote?.fechado ? plano.remarcacoesSemana : 0
  const falha = (e: unknown) => {
    registrarErro('gravacao', `remarcacao: ${(e as { code?: string })?.code ?? e}`, e)
    setErro('Não deu para gravar. Tente de novo.')
    setEnviando(false)
  }

  const reposMes = plano?.ativo ? reposicoesDoPlano(plano) : 0
  const saldo = saldoReposicao(desm.dados, repos.dados)
  const mesAgora = mesDe(agora)
  function desmarcar(a: Aula) {
    const n = primeiroNDesmarcacao(desm.dados, uid, mesDe(a.inicio), Math.min(reposMes, N_REPOE_COACH_MAX))
    if (n === null) return setErro('Você já usou as reposições deste mês. Fale com o coach.')
    let entram: number[] = []
    // Regra única: simula a lista sem e com a desmarcação (pacote se estende) e confere a aula que entra contra avaliações e reposições.
    {
      const sim = (d: typeof desm.dados) => aulasDoAluno(plano ?? null, fixos.dados, rem.dados, base, agora, SEMANAS_SIMULACAO, d, repos.dados).fixas
      const nova = { id: 'simulada', alunoId: uid, em: a.inicio, tipo: 'repoe' as const }
      const antes = sim(desm.dados)
      const depois = sim([...desm.dados, nova])
      const c = conflitosDaMudanca(antes, depois, repos.dados, ags.dados, agora, duracao)[0]
      if (c) { setDesmarcando(null); return setErro(textoPacoteEstendido(c, 'aluno')) }
      // Pacote: a aula que entra no fim também não pode cair em horário de outro aluno, e passa a contar na ocupação.
      entram = aulasQueEntram(antes, depois, agora).map((x) => x.inicio)
      const ocupada = entram.find((t) => !livreDeOutros(t))
      if (ocupada !== undefined) { setDesmarcando(null); return setErro(`A aula extra do pacote cairia em ${rotuloAula(ocupada)}, horário de outro aluno. Fale com o coach.`) }
    }
    setErro('')
    setDesmarcando(null)
    if (aula?.inicio === a.inicio) { setAula(null); setNovo(null) } // fecha a remarcação aberta desta aula
    // Depois de o servidor aceitar, tira o aluno da contagem do horário (os colegas, se houver, continuam nela).
    criarDesmarcacao(uid, n, a.inicio, 'repoe', false).then(() => { void liberarOcupacao(a.inicio); for (const t of entram) void acrescentarOcupacao(t) }).catch(falha)
  }

  function confirmar() {
    if (!aula || novo === null) return
    if (desm.dados.some((x) => x.em === aula.inicio)) { setAula(null); setNovo(null); return setErro('Esta aula foi desmarcada. Escolha outra para remarcar.') } // origem desmarcada
    if (!pronto || !destinos(aula).includes(novo)) { setNovo(null); return setErro('Este horário não está mais disponível. Escolha outro.') } // destino revalidado (reposição, avaliação ou aula nova)
    const n = primeiroNLivre(rem.dados, uid, semanaDe(aula.inicio), limite)
    if (n === null) return setErro('Você já usou as remarcações desta semana.')
    setErro('')
    setEnviando(true)
    criarRemarcacao(uid, n, aula.inicio, novo)
      .then(() => { setAula(null); setNovo(null); setEnviando(false) })
      .catch(falha)
  }

  const carregando = (fixos.carregando || rem.carregando) && fixos.dados.length === 0
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-4">
      <BotaoVoltar para="/" />
      <h1 className="text-[28px] leading-tight">Minhas aulas</h1>
      <p className="text-sm text-slate-400">Você pode remarcar, desmarcar ou cancelar uma remarcação com mais de 24 horas de antecedência.</p>
      {erro && <Aviso>{erro}</Aviso>}
      {carregando ? (
        <Msg>Carregando…</Msg>
      ) : futuras.length === 0 ? (
        <Quadro className="text-slate-400">{semInternet ? TEXTO_SEM_INTERNET : pacote?.fechado ? 'Seu pacote fechou. Fale com o coach para renovar.' : 'Você ainda não tem aulas marcadas. Fale com seu coach.'}</Quadro>
      ) : (
        [0, 1].map((s) => {
          const ini = seg + s * 7 * DIA
          const daSemana = futuras.filter((a) => a.inicio >= ini && a.inicio < ini + 7 * DIA)
          if (daSemana.length === 0) return null
          const usadas = remarcacoesNaSemana(rem.dados, semanaDe(ini))
          return (
            <section key={s} className="space-y-2">
              <h2 className="text-base font-bold">{s === 0 ? 'Esta semana' : 'Próxima semana'}</h2>
              {plano && <p className="text-sm text-slate-400">Remarcações nesta semana: {usadas} de {plano.remarcacoesSemana}</p>}
              {daSemana.map((a) => (
                <Quadro key={a.inicio} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <p className="min-w-0 flex-1 text-base font-semibold">{rotuloAula(a.inicio)} · {dataCurta(a.inicio)}</p>
                    {a.remarcada && <span className="rounded-full bg-amber-500/20 px-2 py-1 text-xs font-semibold text-amber-300">Remarcada</span>}
                    {a.reposicao && <span className="rounded-full bg-sky-500/20 px-2 py-1 text-xs font-semibold text-sky-300">Reposição</span>}
                    {a.falta && <span className="rounded-full bg-red-500/20 px-2 py-1 text-xs font-semibold text-red-300">Faltou</span>}
                  </div>
                  {a.remarcada && a.deEm !== undefined && <p className="text-xs text-slate-400">Era {rotuloAula(a.deEm)}</p>}
                  <div className="flex flex-wrap gap-2">
                    {pronto && podeRemarcar(a, rem.dados, uid, limite, agora) && <Botao onClick={() => { setAula(a); setNovo(null); setErro('') }}>Remarcar</Botao>}
                    {pronto && aula?.inicio !== a.inicio && podeDesmarcar(a, desm.dados, uid, reposMes, agora) && (
                      desmarcando === a.inicio ? (
                        <div className="w-full space-y-2">
                          <p className="text-sm">{textoDesmarcar(rotuloAvaliacao(a.inicio))}</p>
                          <div className="flex gap-2">
                            <Botao tipo="alerta" disabled={semInternet} onClick={() => desmarcar(a)}>Desmarcar</Botao>
                            <Botao onClick={() => setDesmarcando(null)}>Manter</Botao>
                          </div>
                        </div>
                      ) : (
                        <Botao onClick={() => { setDesmarcando(a.inicio); setErro('') }}>Desmarcar</Botao>
                      )
                    )}
                    {pronto && aula?.inicio !== a.inicio && !a.remarcada && !a.reposicao && !a.falta && a.inicio - agora > 24 * 3600_000 && !podeDesmarcar(a, desm.dados, uid, reposMes, agora) && plano?.ativo && (
                      <p className="w-full text-xs text-slate-400">{reposMes === 0 ? 'Seu plano não tem reposição pelo app.' : 'Neste mês você já usou as reposições do plano.'} Desmarcar não gera reposição: fale com o coach.</p>
                    )}
                    {a.reposicao && a.reposicaoId && podeCancelarReposicao({ id: a.reposicaoId, alunoId: uid, em: a.inicio }, agora) && (
                      cancelandoRepo === a.reposicaoId ? (
                        <div className="w-full space-y-2">
                          <p className="text-sm">Cancelar a reposição de {rotuloAvaliacao(a.inicio)}? O crédito volta para você.</p>
                          <div className="flex gap-2">
                            <Botao tipo="alerta" onClick={() => { setErro(''); cancelarReposicao(a.reposicaoId!, a.inicio).catch(falha); setCancelandoRepo(null) }}>Cancelar reposição</Botao>
                            <Botao onClick={() => setCancelandoRepo(null)}>Manter</Botao>
                          </div>
                        </div>
                      ) : (
                        <Botao onClick={() => setCancelandoRepo(a.reposicaoId!)}>Cancelar reposição</Botao>
                      )
                    )}
                    {pronto && a.remarcacaoId && a.deEm !== undefined && rem.dados.some((r) => r.id === a.remarcacaoId && podeCancelar(r, agora, todas, duracao) && !bateComAvaliacao(r.deEm, ags.dados, duracao) && livreDeOutros(r.deEm)) /* outro aluno pode ter ocupado o horário original */ && (
                      cancelando === a.remarcacaoId ? (
                        <>
                          <Botao tipo="alerta" onClick={() => { setErro(''); cancelarRemarcacao(a.remarcacaoId!, { paraEm: a.inicio, deEm: a.deEm! }).catch(falha); setCancelando(null) }}>Voltar para {rotuloAula(a.deEm)}</Botao>
                          <Botao onClick={() => setCancelando(null)}>Manter</Botao>
                        </>
                      ) : (
                        <Botao onClick={() => setCancelando(a.remarcacaoId!)}>Cancelar remarcação</Botao>
                      )
                    )}
                  </div>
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
          {plano && <p className="text-sm text-slate-400">{textoUsadasMes(usadasNoMes(desm.dados, mesAgora), reposicoesDoPlano(plano), nomeDoMes(mesAgora))}</p>}
          {saldo > 0 ? (
            <>
              <p className="text-sm">{textoSaldo(saldo)}</p>
              {!marcandoRepo && <Botao tipo="primario" disabled={!pronto} onClick={() => { setMarcandoRepo(true); setErro('') }}>Marcar reposição</Botao>}
            </>
          ) : (
            <p className="text-sm text-slate-400">Nenhuma reposição para marcar.</p>
          )}
          {marcandoRepo && <MarcarReposicao alunoId={uid} plano={plano} base={base} porCoach={false} onFechar={() => setMarcandoRepo(false)} />}
          {saldo > 0 && !marcandoRepo && <p className="text-xs text-slate-400">O crédito não vence.</p>}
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
                cancelandoRepo === x.id ? (
                  <div className="w-full space-y-2">
                    <p className="text-sm">Cancelar a reposição de {rotuloAvaliacao(x.em)}? O crédito volta para você.</p>
                    <div className="flex gap-2">
                      <Botao tipo="alerta" onClick={() => { setErro(''); cancelarReposicao(x.id, x.em).catch(falha); setCancelandoRepo(null) }}>Cancelar reposição</Botao>
                      <Botao onClick={() => setCancelandoRepo(null)}>Manter</Botao>
                    </div>
                  </div>
                ) : (
                  <Botao onClick={() => setCancelandoRepo(x.id)}>Cancelar reposição</Botao>
                )
              )}
            </div>
          ))}
        </Quadro>
      )}

      {aula && (
        <Quadro className="space-y-3">
          <h2 className="text-base font-bold">Remarcar {rotuloAula(aula.inicio)}</h2>
          {novo === null ? (
            (() => {
              const op = destinos(aula)
              const hs = op.map(horarioDe)
              const chave = (h: Horario) => `${h.dia}${h.hora}`
              const porHorario = new Map(op.map((t) => [chave(horarioDe(t)), t]))
              return op.length === 0 ? (
                <p className="text-sm text-slate-400">Não há horário livre nesta semana. Fale com seu coach.</p>
              ) : (
                <PainelHorarios
                  dias={diasDe(hs)}
                  linhas={horasDe(hs)}
                  estado={(h) => (porHorario.has(chave(h)) ? 'livre' : 'oculto')}
                  onToque={(h) => setNovo(porHorario.get(chave(h))!)}
                />
              )
            })()
          ) : (
            <p className="text-sm">{textoRemarcou(aula.inicio, novo)}.</p>
          )}
          <div className="flex flex-wrap gap-2">
            {novo !== null && <Botao tipo="primario" carregando={enviando} disabled={enviando || semInternet || !pronto} onClick={confirmar}>Confirmar</Botao>}
            <Botao disabled={enviando} onClick={() => (novo !== null ? setNovo(null) : setAula(null))}>{novo !== null ? 'Escolher outro' : 'Fechar'}</Botao>
          </div>
          {semInternet && novo !== null && <p className="text-xs text-slate-400">{TEXTO_SEM_INTERNET}</p>}
        </Quadro>
      )}
    </main>
  )
}
