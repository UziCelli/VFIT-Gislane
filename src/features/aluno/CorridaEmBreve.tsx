import type { ReactNode } from 'react'
import { m } from 'motion/react'
import { IcCorrida, IcSeta } from '../../icones'
import { mexe, sobe } from '../../ui'
import { Chip, IconeQuadrado, Quadro } from '../../vidro'
import Onboarding, { Palco, type Passo } from '../onboarding/Onboarding'

// Prescrição de corrida (em breve): cartão no Início do aluno + spoiler em passos (as duas marcas).
// Roteiro tirado da planilha de corrida do Celli (Corrida.2026.1): teste incremental na esteira -> velocidade máxima,
// zonas (50% e 75% da vel. máx.) e VO2máx estimado -> sessões com aquecimento, tiros com pausa e contínuo em km/h ->
// ciclo de 5 semanas com tempo total, tempo acima do limiar e distância. Números dos desenhos são só exemplo.
// Só abre pelo toque no cartão (não abre sozinho). Quando a função chegar, troque o cartão pela tela de verdade.
export const CHAVE_CORRIDA = 'forca-corrida-em-breve'

const COR = 'bg-teal-500/15 text-teal-300' // mesma cor do cardio no Início

export function CartaoCorrida({ abrir }: { abrir: () => void }) {
  return (
    <button type="button" onClick={abrir} className="toque block w-full text-left">
      <Quadro className="flex items-center gap-3 ring-1 ring-teal-400/30">
        <IconeQuadrado cor={COR}><IcCorrida className="size-5" /></IconeQuadrado>
        <div className="min-w-0 flex-1">
          <Chip cor="bg-teal-400/15 text-teal-200">Em breve</Chip>
          <p className="mt-1 text-sm font-semibold wrap-anywhere">Prescrição de corrida</p>
          <p className="text-xs text-slate-400 wrap-anywhere">Veja como vai funcionar</p>
        </div>
        <IcSeta className="size-5 shrink-0 text-slate-400" />
      </Quadro>
    </button>
  )
}

const Entra = ({ n, className, children }: { n: number; className: string; children: ReactNode }) => (
  <m.div initial={{ opacity: 0, ...mexe('translateY(10px)') }} animate={sobe} transition={{ delay: 0.1 + n * 0.07 }} className={className}>
    {children}
  </m.div>
)

// Linha "rótulo ... valor" dos desenhos.
const Linha = ({ n, rotulo, valor, destaque }: { n: number; rotulo: string; valor: string; destaque?: boolean }) => (
  <Entra n={n} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${destaque ? 'bg-teal-500/15 ring-1 ring-teal-400/40' : 'bg-slate-800/80'}`}>
    <span className="min-w-0 flex-1 font-semibold text-white wrap-anywhere">{rotulo}</span>
    <span className="shrink-0 font-display font-bold text-teal-300">{valor}</span>
  </Entra>
)

// Estágios do teste: a velocidade sobe a cada estágio até o limite (altura relativa, em %).
function Escada() {
  const estagios = [30, 40, 50, 60, 70, 80, 90, 100]
  return (
    <div className="space-y-3">
      <div className="flex aspect-[2/1] items-end gap-1.5">
        {estagios.map((h, n) => (
          <m.span
            key={h}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ delay: 0.1 + n * 0.08 }}
            style={{ height: `${h}%` }}
            className={`flex-1 origin-bottom rounded-t-md ${n === estagios.length - 1 ? 'bg-teal-400' : 'bg-teal-500/40'}`}
          />
        ))}
      </div>
      <div className="flex justify-between text-xs text-slate-400"><span>Começa leve</span><span>Até o seu limite</span></div>
    </div>
  )
}

// Ciclo de 5 semanas: tempo de treino por semana (altura relativa) e a parte acima do limiar.
function Semanas() {
  const sem = [
    { total: 55, forte: 20 },
    { total: 65, forte: 25 },
    { total: 75, forte: 30 },
    { total: 90, forte: 35 },
    { total: 60, forte: 15 },
  ]
  return (
    <div className="space-y-3">
      <div className="flex aspect-[2/1] items-end gap-2">
        {sem.map(({ total, forte }, n) => (
          <m.span
            key={n}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ delay: 0.1 + n * 0.08 }}
            style={{ height: `${total}%` }}
            className="flex flex-1 origin-bottom flex-col justify-end overflow-hidden rounded-t-md bg-teal-500/35"
          >
            <span className="block bg-teal-300" style={{ height: `${(forte / total) * 100}%` }} />
          </m.span>
        ))}
      </div>
      <div className="flex justify-between gap-2 text-xs text-slate-400">
        {sem.map((_, n) => <span key={n} className="flex-1 text-center">S{n + 1}</span>)}
      </div>
      <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-300">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-teal-500/35" /> Tempo total</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-teal-300" /> Parte forte</span>
      </p>
    </div>
  )
}

const passos: Passo[] = [
  {
    rotulo: 'Em breve',
    titulo: 'Prescrição de corrida',
    texto: 'Seu coach vai montar treinos de corrida sob medida, com a velocidade certa em cada parte.',
    ilustracao: (
      <Palco>
        <div className="grid place-items-center gap-4">
          <m.span
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', visualDuration: 0.5, bounce: 0.4 }}
            className="grid size-20 place-items-center rounded-full bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/40"
          >
            <IcCorrida className="size-10" />
          </m.span>
          <div className="flex flex-wrap justify-center gap-2 text-xs font-semibold text-white">
            {['Teste', 'Velocidades', 'Treinos', 'Evolução'].map((t, n) => (
              <Entra key={t} n={n} className="rounded-full bg-slate-800/80 px-3 py-1.5">{t}</Entra>
            ))}
          </div>
        </div>
      </Palco>
    ),
  },
  {
    rotulo: 'Passo 1 · Teste',
    titulo: 'Um teste na esteira',
    texto: 'A velocidade sobe aos poucos até o seu limite. Daí saem sua velocidade máxima e seu VO2máx estimado.',
    ilustracao: <Palco><Escada /></Palco>,
  },
  {
    rotulo: 'Passo 2 · Velocidades',
    titulo: 'Suas velocidades',
    texto: 'Com a sua velocidade máxima, o coach define as faixas de treino: leve, forte e máxima.',
    ilustracao: (
      <Palco>
        <div className="space-y-2">
          <Linha n={0} rotulo="Leve · 50%" valor="7 km/h" />
          <Linha n={1} rotulo="Forte · 75%" valor="10,5 km/h" />
          <Linha n={2} rotulo="Máxima" valor="14 km/h" destaque />
          <p className="pt-1 text-center text-xs text-slate-400">Exemplo</p>
        </div>
      </Palco>
    ),
  },
  {
    rotulo: 'Passo 3 · Treinos',
    titulo: 'Treino pronto, em km/h',
    texto: 'Cada sessão tem aquecimento, tiros com pausa e corrida contínua. É só seguir na esteira ou na rua.',
    ilustracao: (
      <Palco>
        <div className="space-y-2">
          <Linha n={0} rotulo="Aquecimento · 5 min" valor="7 km/h" />
          <Linha n={1} rotulo="8 tiros de 30 s · pausa 60 s" valor="12 km/h" destaque />
          <Linha n={2} rotulo="Contínuo · 15 min" valor="9 km/h" />
          <p className="pt-1 text-center text-xs text-slate-400">Exemplo</p>
        </div>
      </Palco>
    ),
  },
  {
    rotulo: 'Passo 4 · Evolução',
    titulo: 'Semana a semana',
    texto: 'Ciclos de 5 semanas. Você vê o tempo total, o tempo forte e a distância de cada semana.',
    ilustracao: <Palco><Semanas /></Palco>,
  },
]

export default function CorridaEmBreve({ fechar }: { fechar: () => void }) {
  return (
    <Onboarding
      chave={CHAVE_CORRIDA}
      passos={passos}
      atalhos={[]}
      fechar={fechar}
      fim={{
        rotulo: 'Em breve',
        titulo: 'Fique de olho',
        texto: 'Quando a corrida chegar, ela aparece aqui no Início. Dúvidas? Fale com seu coach.',
        botao: 'Fechar',
      }}
    />
  )
}
