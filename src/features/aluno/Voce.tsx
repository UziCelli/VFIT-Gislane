// Aba "Você" (redesenho 2027): os blocos da Conta mais o que saiu do Início, em 4 grupos. Os blocos vêm prontos da
// ContaAluno; aqui só a ordem. Pausa de saúde: o que já não abria (telas do Início) continua escondido.
import { AnimatePresence } from 'motion/react'
import { useState, type ReactNode } from 'react'
import type { Usuario } from '../../lib/acesso'
import { lerPacote } from '../../lib/aulas'
import { dataBR } from '../../lib/avaliacao'
import { usePlanoDoAluno } from '../../lib/usePlanos'
import { IcCorrida, IcEstrela, IcGrafico, IcSeta, IcTrofeu } from '../../icones'
import { IconeQuadrado, Quadro } from '../../vidro'
import { useAvaliacoesLiberadas } from '../avaliacao/AvaliacaoAluno'
import ChaveConvites from '../feedback/ChaveConvites'
import CorridaEmBreve from './CorridaEmBreve'
import { CartaoAulas, CartaoDoPlano } from './MinhasAulas'
import PreviaAno from './PreviaAno'

type Blocos = Record<'cabecalho' | 'selo' | 'estimativa' | 'mensalidade' | 'peso' | 'descanso' | 'senha' | 'comoUsar' | 'guiaTreino' | 'novidades' | 'metodos' | 'anamnese' | 'fisio' | 'opiniao' | 'privacidade' | 'sobre' | 'sairBotao', ReactNode>

export const Linha = ({ icone, children }: { icone: ReactNode; children: ReactNode }) => (
  <span className="flex min-h-12 w-full items-center gap-3 text-left text-base font-semibold">
    <IconeQuadrado>{icone}</IconeQuadrado>
    <span className="flex-1">{children}</span>
    <IcSeta className="size-5 text-slate-500" />
  </span>
)

const Grupo = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section aria-label={titulo} className="space-y-3">
    <h2 className="px-1 pt-2 text-xs font-bold uppercase tracking-wider text-slate-400">{titulo}</h2>
    {children}
  </section>
)

const Lista = ({ children }: { children: ReactNode }) => <Quadro className="divide-y divide-white/10 !py-1">{children}</Quadro>

export default function Voce({ uid, perfil, pausado, ...b }: { uid: string; perfil: Usuario; pausado?: boolean } & Blocos) {
  const plano = usePlanoDoAluno(perfil.planoId)
  const ultima = useAvaliacoesLiberadas(uid).dados[0]
  const [corrida, setCorrida] = useState(false)
  const [previa, setPrevia] = useState(false)
  const base = lerPacote(perfil)
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-4">
      {b.cabecalho}
      {b.selo}
      <Grupo titulo="Meu corpo">
        {b.peso}
        <Lista>
          {!pausado && (ultima
            ? <a href={`#/avaliacao/${ultima.id}`} className="toque block py-2"><Linha icone={<IcGrafico className="size-5" />}>Avaliações <span className="block text-xs font-normal text-slate-400">última: {dataBR(ultima.data).slice(0, 5)}</span></Linha></a>
            : <p className="flex min-h-16 items-center text-sm text-slate-400">Ainda sem avaliação física.</p>)}
          {b.anamnese}
          {b.fisio}
        </Lista>
      </Grupo>
      <Grupo titulo="Plano">
        {b.mensalidade}
        {!pausado && <>
          {plano && <CartaoDoPlano uid={uid} plano={plano} base={base} />}
          <CartaoAulas uid={uid} plano={plano ?? null} base={base} />
        </>}
      </Grupo>
      <Grupo titulo="App">
        {b.descanso}
        {b.estimativa}
        <Lista>
          {b.comoUsar}
          {b.guiaTreino}
          {b.metodos}
          {b.opiniao}
          {b.novidades}
          {!pausado && <>
            <a href="#/ranking" className="toque block py-2"><Linha icone={<IcTrofeu className="size-5" />}>Ranking dos alunos</Linha></a>
            <button type="button" onClick={() => setCorrida(true)} className="block w-full py-2"><Linha icone={<IcCorrida className="size-5" />}>Prescrição de corrida <span className="block text-xs font-normal text-slate-400">Em breve</span></Linha></button>
            <button type="button" onClick={() => setPrevia(true)} className="block w-full py-2"><Linha icone={<IcEstrela className="size-5" />}>Uma prévia de 2027</Linha></button>
          </>}
        </Lista>
        <ChaveConvites />
        {b.sobre}
      </Grupo>
      <Grupo titulo="Privacidade e sair">
        {b.senha}
        <Lista>{b.privacidade}</Lista>
        {b.sairBotao}
      </Grupo>
      <AnimatePresence>{corrida && <CorridaEmBreve fechar={() => setCorrida(false)} />}</AnimatePresence>
      <AnimatePresence>{previa && <PreviaAno uid={uid} fechar={() => setPrevia(false)} />}</AnimatePresence>
    </main>
  )
}
