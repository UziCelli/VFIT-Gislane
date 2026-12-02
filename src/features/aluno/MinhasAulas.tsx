import { useState } from 'react'
import { criarRemarcacao, cancelarRemarcacao } from '../../lib/acoes'
import {
  aulasDasSemanas, horarioDe, opcoesDeRemarcacao, podeCancelar, podeRemarcar, primeiroNLivre, proximas, remarcacoesNaSemana, rotuloAula,
  segundaSP, semanaDe, textoRemarcou, type Aula, type Horario,
} from '../../lib/aulas'
import { TEXTO_SEM_INTERNET, useHoje, useSemInternet } from '../../lib/hooks'
import { registrarErro } from '../../lib/log'
import { usePlanoDoAluno } from '../../lib/usePlanos'
import { useFixos, useHorariosCoach, useRemarcacoesDoAluno } from '../../lib/useAgenda'
import { diasDe, horasDe } from '../../lib/painelHorarios'
import PainelHorarios from '../agenda/PainelHorarios'
import { IcSeta } from '../../icones'
import { Quadro } from '../../vidro'
import { Aviso, Botao, Msg } from '../../ui'
import { BotaoVoltar } from '../../voltar'

const DIA = 24 * 3600_000
const dataCurta = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })

// Cartão do Início: só para aluno com plano e com horários fixos. Mostra a próxima aula.
export function CartaoAulas({ uid, planoId }: { uid: string; planoId?: string }) {
  const fixos = useFixos(planoId ? uid : null)
  const rem = useRemarcacoesDoAluno(planoId ? uid : null)
  const agora = useHoje().getTime()
  if (!planoId || fixos.dados.length === 0) return null
  const prox = proximas(aulasDasSemanas(fixos.dados, rem.dados, agora), agora)[0]
  return (
    <a href="#/aulas" className="toque block">
      <Quadro className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold">Minhas aulas</p>
          <p className="text-sm text-slate-400">{prox ? `Próxima: ${rotuloAula(prox.inicio)} (${dataCurta(prox.inicio)})` : 'Nenhuma aula nas próximas duas semanas'}</p>
        </div>
        <IcSeta className="size-5 text-slate-500" />
      </Quadro>
    </a>
  )
}

// Minhas aulas (fase 3): próximas aulas das 2 semanas, remarcar para um horário livre da mesma semana (> 24 h) e cancelar a remarcação.
export default function MinhasAulas({ uid, planoId }: { uid: string; planoId?: string }) {
  const agora = useHoje().getTime()
  const plano = usePlanoDoAluno(planoId)
  const fixos = useFixos(uid)
  const rem = useRemarcacoesDoAluno(uid)
  const horarios = useHorariosCoach()
  const semInternet = useSemInternet()
  const [aula, setAula] = useState<Aula | null>(null) // aula que está sendo remarcada
  const [novo, setNovo] = useState<number | null>(null) // horário escolhido, esperando confirmar
  const [cancelando, setCancelando] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  const todas = aulasDasSemanas(fixos.dados, rem.dados, agora)
  const futuras = proximas(todas, agora)
  const seg = segundaSP(agora)
  const limite = plano?.ativo ? plano.remarcacoesSemana : 0
  const falha = (e: unknown) => {
    registrarErro('gravacao', `remarcacao: ${(e as { code?: string })?.code ?? e}`, e)
    setErro('Não deu para gravar. Tente de novo.')
    setEnviando(false)
  }

  function confirmar() {
    if (!aula || novo === null) return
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
      <p className="text-sm text-slate-400">Você pode remarcar ou cancelar uma remarcação com mais de 24 horas de antecedência.</p>
      {erro && <Aviso>{erro}</Aviso>}
      {carregando ? (
        <Msg>Carregando…</Msg>
      ) : futuras.length === 0 ? (
        <Quadro className="text-slate-400">{semInternet ? TEXTO_SEM_INTERNET : 'Você ainda não tem aulas marcadas. Fale com seu coach.'}</Quadro>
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
                  </div>
                  {a.remarcada && a.deEm !== undefined && <p className="text-xs text-slate-400">Era {rotuloAula(a.deEm)}</p>}
                  <div className="flex flex-wrap gap-2">
                    {podeRemarcar(a, rem.dados, uid, limite, agora) && <Botao onClick={() => { setAula(a); setNovo(null); setErro('') }}>Remarcar</Botao>}
                    {a.remarcacaoId && a.deEm !== undefined && rem.dados.some((r) => r.id === a.remarcacaoId && podeCancelar(r, agora, todas)) && (
                      cancelando === a.remarcacaoId ? (
                        <>
                          <Botao tipo="alerta" onClick={() => { setErro(''); cancelarRemarcacao(a.remarcacaoId!).catch(falha); setCancelando(null) }}>Voltar para {rotuloAula(a.deEm)}</Botao>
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

      {aula && (
        <Quadro className="space-y-3">
          <h2 className="text-base font-bold">Remarcar {rotuloAula(aula.inicio)}</h2>
          {novo === null ? (
            (() => {
              const op = horarios.dados ? opcoesDeRemarcacao(aula, horarios.dados.livres, todas, agora) : []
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
            {novo !== null && <Botao tipo="primario" carregando={enviando} disabled={enviando || semInternet} onClick={confirmar}>Confirmar</Botao>}
            <Botao disabled={enviando} onClick={() => (novo !== null ? setNovo(null) : setAula(null))}>{novo !== null ? 'Escolher outro' : 'Fechar'}</Botao>
          </div>
          {semInternet && novo !== null && <p className="text-xs text-slate-400">{TEXTO_SEM_INTERNET}</p>}
        </Quadro>
      )}
    </main>
  )
}
