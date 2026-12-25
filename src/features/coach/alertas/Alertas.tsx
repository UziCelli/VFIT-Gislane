import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { collection, query, where, type Timestamp } from 'firebase/firestore'
import type { Meso } from '../../../engine'
import type { Usuario } from '../../../lib/acesso'
import { aplicarSugestaoNoMeso, arquivarAlerta, consultaRegistrosRecentes, desarquivarAlerta, limparArquivadosAntigos } from '../../../lib/acoes'
import type { MesoSalvo } from '../../../lib/conversores'
import { db } from '../../../lib/firebase'
import { TEXTO_SEM_INTERNET, useLista, useSemInternet } from '../../../lib/hooks'
import { inicioJanela } from '../../../lib/resumo'
import { linkEmail, linkWhatsApp, primeiroNome } from '../../../lib/contato'
import { saida, suave } from '../../../movimento'
import { Aviso, Botao, classesBotao, Painel, Pagina, sobe, mexe, useDepoisDaEntrada } from '../../../ui'
import { LinhaAcima } from '../meso/SugestaoTempo'
import { useSugestoesFisio } from '../../fisio/useSugestoes'
import { TITULO_SUGESTAO } from '../../../lib/sugestoesFisio'
import BotaoProposta from '../../fisio/BotaoProposta'
import { mesoAtual } from '../../aluno/mesoAtual'
import marca from '@marca/marca.json'
import { calcularAlertas, chavesAtuais, type AlertaAbaixo, type AlertaAcima, type AlertaDemorado, type Reg } from './calcularAlertas'
import { IcCheck, IcVoltar } from '../../../icones'
import { sugestaoProtegida } from './sugestaoProtegida'

export { calcularAlertas, type Reg }

// Alertas arquivados pelo coach (arquivados/{chave} = { em }). `chaves` vai para calcularAlertas.
export function useArquivados() {
  const l = useLista<{ em: Timestamp | null }>(useMemo(() => collection(db, 'arquivados'), []))
  const chaves = useMemo(() => new Set(l.dados.map((d) => d.id)), [l.dados])
  return { docs: l.dados, chaves, carregando: l.carregando, cache: l.cache, erro: l.erro }
}

// Carrega tudo o que os alertas precisam (alunos, mesos, registros de 14 dias). O Início já tem esses dados
// e chama `calcularAlertas` direto.
export function useAlertasCoach() {
  const alunos = useLista<Usuario & { id: string }>(useMemo(() => query(collection(db, 'usuarios'), where('papel', '==', 'aluno')), []))
  const mesos = useLista<MesoSalvo & { id: string }>(useMemo(() => query(collection(db, 'mesos')), []))
  const agora = new Date()
  const chave = inicioJanela(agora, 14)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const registros = useLista<Reg>(useMemo(() => consultaRegistrosRecentes(agora), [chave]))
  const arquivados = useArquivados()
  const r = calcularAlertas(alunos.dados, mesos.dados, registros.dados, agora, arquivados.chaves)
  const fisio = useSugestoesFisio(alunos.dados, arquivados.chaves)
  const carregando = alunos.carregando || mesos.carregando || registros.carregando || arquivados.carregando || fisio.carregando
  const erroBase = [alunos, mesos, registros, arquivados].some((l) => l.erro) // leitura recusada não é "tudo em dia"
  const doServidor = ![alunos, mesos, registros, arquivados].some((l) => l.cache) && !erroBase && !fisio.cache && !fisio.erro
  // Uma vez por abertura da tela, com tudo carregado do servidor (o cache do aparelho pode estar incompleto,
  // e um alerta ainda não lido pareceria antigo).
  const limpou = useRef(false)
  useEffect(() => {
    if (carregando || !doServidor || limpou.current) return
    limpou.current = true
    limparArquivadosAntigos(arquivados.docs, new Set([...chavesAtuais(r), ...fisio.todas.map((x) => x.chave)]), agora)
  })
  const nomes = new Map(alunos.dados.map((x) => [x.id, x.nome]))
  const mesoDocDe = (id: string) => mesoAtual(mesos.dados.filter((d) => d.alunoId === id))?.doc
  const mesoDe = (id: string) => mesoDocDe(id)?.id
  return { ...r, carregando, erroBase, erroFisio: fisio.erro, fisio: fisio.visiveis.map((x) => ({ ...x, aluno: nomes.get(x.alunoId) ?? 'Aluno', mesoId: mesoDe(x.alunoId), mesoDoc: mesoDocDe(x.alunoId) })) }
}

// A seção sai com animação quando o último cartão é arquivado (n vira 0).
const Grupo = ({ titulo, n, cor, children }: { titulo: string; n: number; cor: string; children: ReactNode }) => (
  <AnimatePresence initial={false}>
    {n > 0 && (
      <m.section layout="position" exit={{ opacity: 0, transition: saida }} transition={suave} className="space-y-2">
        <h2 className="font-semibold">
          {titulo} <span className={`font-display text-lg font-bold ${cor}`}>{n}</span>
        </h2>
        <AnimatePresence initial={false}>{children}</AnimatePresence>
      </m.section>
    )}
  </AnimatePresence>
)

// Item que some com animação ao ser arquivado. Duas camadas (27/11/2026): o `layout` reescreve o transform
// da própria camada enquanto os outros sobem; a saída fica na de dentro, só com transform e opacidade (GPU).
const Saindo = ({ children }: { children: ReactNode }) => (
  <m.div layout="position" transition={suave}>
    <m.div exit={{ opacity: 0, ...mexe('translateX(-40px)'), transition: saida }}>{children}</m.div>
  </m.div>
)

// Arquivar, WhatsApp e E-mail com a mensagem pronta. Sem telefone guardado: o WhatsApp abre sem contato.
function Acoes({ chave, email, assunto, texto }: { chave: string; email: string; assunto: string; texto: string }) {
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      <Botao type="button" tipo="vidro" onClick={() => arquivarAlerta(chave).catch(() => {})}>Arquivar</Botao>
      <a className={classesBotao('vidro', 'md', 'inline-flex items-center justify-center')} href={linkWhatsApp(texto)} target="_blank" rel="noopener">WhatsApp</a>
      {email && <a className={classesBotao('vidro', 'md', 'inline-flex items-center justify-center')} href={linkEmail(email, `${marca.nome}: ${assunto}`, texto)}>E-mail</a>}
    </div>
  )
}

const abertura = (aluno: string) => `Oi, ${primeiroNome(aluno)}! `

const textoAbaixo = (x: AlertaAbaixo) =>
  `${abertura(x.aluno)}Nos últimos 7 dias, ${x.alerta.abaixo} de ${x.alerta.feitas} séries ficaram abaixo das reps previstas` +
  ` (${x.alerta.exercicios.slice(0, 3).map((e) => e.nome).join(', ')}). Vamos ajustar a carga e o descanso? Me conta como está o treino.`
const textoAcima = (x: AlertaAcima) =>
  `${abertura(x.aluno)}Ajustei seu Treino ${x.a.treino} para caber no seu tempo. Já está no app!`
const textoDemorado = (x: AlertaDemorado) =>
  `${abertura(x.aluno)}Seu Treino ${x.treino} durou ${x.minutos} min e o previsto era ${x.previsto} min. Tente manter o descanso indicado entre as séries.`

function CartaoAbaixo({ x }: { x: AlertaAbaixo }) {
  const { aluno, mesoId, alerta } = x
  const [aberto, setAberto] = useState(false)
  return (
    <div className="mb-2 space-y-2 rounded-xl border-2 border-rose-500 bg-rose-950 p-4 text-rose-100">
      <p className="font-semibold">
        {aluno} — {alerta.abaixo} de {alerta.feitas} séries abaixo da meta (−{alerta.faltaram} reps)
      </p>
      <p className="text-sm text-rose-200">
        {alerta.exercicios.slice(0, 3).map((e) => `${e.nome} (${e.abaixo})`).join(' · ')}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <a href={`#/meso/${mesoId}/semana/${alerta.semana}`} className="text-sm font-semibold underline">Ver semana</a>
        <Botao onClick={() => setAberto((a) => !a)}>{aberto ? 'Fechar' : 'Ver sugestão'}</Botao>
      </div>
      <Painel aberto={aberto}>
        <p className="pt-1 text-sm">
          Reduzir a carga 5–10% nesses exercícios e conversar sobre descanso entre séries, sono e alimentação.
        </p>
      </Painel>
      <Acoes chave={x.chave} email={x.email} assunto="suas séries da semana" texto={textoAbaixo(x)} />
    </div>
  )
}

const SEM_INTERNET_APLICAR = 'Sem internet: nada foi alterado. Conecte e toque em Aplicar de novo.'

// Aplicar passa pelo servidor (#527/#533): semana passada e treino iniciado não mudam.
function CartaoAcima({ x }: { x: AlertaAcima }) {
  const semInternet = useSemInternet()
  const [recado, setRecado] = useState('')
  const aplicando = useRef(false) // toque duplo
  async function aplicar(novo: Meso) {
    if (semInternet) return setRecado(SEM_INTERNET_APLICAR)
    if (aplicando.current) return
    aplicando.current = true
    setRecado('Conferindo o treino…')
    try {
      const r = await aplicarSugestaoNoMeso(x.d.id, x.d.alunoId, x.meso, (original, registros) => sugestaoProtegida(original, novo, registros, new Date()))
      if ('bloqueio' in r) setRecado(r.bloqueio)
      else setRecado(r.meso === novo ? 'Aplicado.' : 'Aplicado só nos próximos treinos: semanas passadas e treinos iniciados não mudaram.')
    } catch {
      setRecado('Não foi possível conferir o treino, então nada foi confirmado. Verifique a internet e tente de novo.')
    } finally {
      aplicando.current = false
    }
  }
  return (
    <div className="mb-2 space-y-2 rounded-xl border-2 border-amber-500 bg-amber-950 p-4 text-amber-100">
      <LinhaAcima meso={x.meso} acima={x.a} prefixo={x.aluno} onAplicar={aplicar} />
      {recado && <p role="status" className="text-sm font-semibold">{recado}</p>}
      <Acoes chave={x.chave} email={x.email} assunto={`Treino ${x.a.treino} ajustado`} texto={textoAcima(x)} />
    </div>
  )
}

const rotulo = {
  abaixo: (x: AlertaAbaixo) => `Reps abaixo da meta · ${x.alerta.abaixo} de ${x.alerta.feitas} séries`,
  acima: (x: AlertaAcima) => `Treino ${x.a.treino} acima do tempo`,
  demorado: (x: AlertaDemorado) => `Treino ${x.treino} demorou (semana ${x.semana})`,
}

const linkBtn = classesBotao('vidro', 'md', 'inline-flex items-center justify-center')

export default function Alertas() {
  const a = useAlertasCoach()
  const semInternet = useSemInternet()
  const [verArq, setVerArq] = useState(false)
  // Sem `layout` enquanto a tela entra: senão o botão desliza de cima enquanto os cartões se acomodam (02/12/2026).
  const entrou = useDepoisDaEntrada()
  const arq = a.arquivados
  const nArq = arq.abaixo.length + arq.acima.length + arq.demorados.length
  const linhas = [
    ...arq.abaixo.map((x) => ({ chave: x.chave, nome: x.aluno, desc: rotulo.abaixo(x) })),
    ...arq.acima.map((x) => ({ chave: x.chave, nome: x.aluno, desc: rotulo.acima(x) })),
    ...arq.demorados.map((x) => ({ chave: x.chave, nome: x.aluno, desc: rotulo.demorado(x) })),
  ]
  return (
    <Pagina titulo="Alertas">
      {a.carregando ? (
        <p className="text-slate-400">Carregando…</p>
      ) : (
        <div className="space-y-6">
          {a.erroBase && <Aviso>Não foi possível carregar os alertas. Confira a conexão.</Aviso>}
          {a.erroFisio && <Aviso>Não foi possível carregar as sugestões Físio. Confira a conexão.</Aviso>}
          {a.total + a.fisio.length === 0 && !a.erroFisio && !a.erroBase &&
            (semInternet ? (
              <p className="text-slate-400">{TEXTO_SEM_INTERNET}</p>
            ) : (
              <p className="text-slate-400">Nenhum alerta. Tudo em dia <IcCheck className="inline size-4 align-[-2px]" /></p>
            ))}
          <Grupo titulo="Reps abaixo da meta (7 dias)" n={a.abaixo.length} cor="text-rose-300">
            {a.abaixo.map((x) => <Saindo key={x.chave}><CartaoAbaixo x={x} /></Saindo>)}
          </Grupo>
          <Grupo titulo="Treinos acima do tempo" n={a.acima.length} cor="text-amber-300">
            {a.acima.map((x) => (
              <Saindo key={x.chave}><CartaoAcima x={x} /></Saindo>
            ))}
          </Grupo>
          <Grupo titulo="Treinos que demoraram" n={a.demorados.length} cor="text-sky-300">
            {a.demorados.map((x) => (
              <Saindo key={x.chave}>
                <div className="mb-2 space-y-1 rounded-xl border-2 border-sky-500 bg-sky-950 p-4 text-sky-100">
                  <p>
                    <a href={`#/meso/${x.mesoId}/semana/${x.semana}`} className="font-semibold underline">
                      {x.aluno} — Treino {x.treino} (semana {x.semana})
                    </a>
                    : {x.minutos} min, previsto {x.previsto} min
                  </p>
                  <Acoes chave={x.chave} email={x.email} assunto={`Treino ${x.treino}`} texto={textoDemorado(x)} />
                </div>
              </Saindo>
            ))}
          </Grupo>
          <Grupo titulo="Físio · sugestões" n={a.fisio.length} cor="text-violet-300">
            {a.fisio.map((x) => (
              <Saindo key={x.chave}>
                <div className="mb-2 space-y-2 rounded-xl border-2 border-violet-500 bg-violet-950 p-4 text-violet-100">
                  <p className="font-semibold">{x.aluno} — {TITULO_SUGESTAO[x.tipo]}</p>
                  <p className="text-sm text-violet-200">{x.motivo}</p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <a className={linkBtn} href={`#/aluno/${x.alunoId}/fisio`}>Abrir ficha</a>
                    {(x.tipo === 'polimento' || x.tipo === 'progressao') && <BotaoProposta mesoDoc={x.mesoDoc} regiao={x.regiao} motivo={x.motivo} alunoId={x.alunoId} />}
                    <Botao type="button" tipo="vidro" onClick={() => arquivarAlerta(x.chave).catch(() => {})}>Dispensar</Botao>
                  </div>
                </div>
              </Saindo>
            ))}
          </Grupo>
          {nArq > 0 && (
            <m.section layout={entrou ? 'position' : false} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={suave} className="space-y-2">
              <Botao type="button" aria-expanded={verArq} onClick={() => setVerArq((v) => !v)}>
                Arquivados ({nArq}) <IcVoltar className={`inline size-4 align-[-2px] ${verArq ? '-rotate-90' : 'rotate-180'}`} />
              </Botao>
              {verArq && (
                <m.ul className="space-y-2 pt-1" initial={{ opacity: 0, ...mexe('translateY(-8px)') }} animate={sobe} transition={suave}>
                  {linhas.map((l) => (
                    <li key={l.chave} className="flex items-center justify-between gap-3 rounded-xl border border-slate-700 p-3 text-sm text-slate-300">
                      <span className="min-w-0"><b>{l.nome}</b> · {l.desc}</span>
                      <Botao type="button" onClick={() => desarquivarAlerta(l.chave).catch(() => {})}>Desarquivar</Botao>
                    </li>
                  ))}
                </m.ul>
              )}
            </m.section>
          )}
        </div>
      )}
    </Pagina>
  )
}
