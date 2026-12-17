import { useState } from 'react'
import { m } from 'motion/react'
import { IcBalao, IcCalculadora, IcCamera, IcCheck, IcRaio, IcRelogio, IcTrofeu, IcEstrela, IcNuvem, IcHaltere, type Icone } from '../../icones'
import Onboarding, { marcarVisto, naoVisto, Palco, type Passo, type Pratica } from '../onboarding/Onboarding'
import { CHAVE_ONBOARDING_BETA } from '../report/OnboardingReport'
import { VIDEOS_PRIVADOS } from '../../lib/midias'
import { estimarParaReps } from '../../lib/calculadoraCarga'
import { anilhasPorLado } from '../../engine/anilhas'
import { mexe, sobe } from '../../ui'

// Novidades da publicação de 16/12/2026 (calculadora v2, kg/lb, vídeos de execução) para quem já usa o app.
// Abre 1x por aparelho, depois do aceite da Política (o aceite trava o app antes). Quando abre sozinho não dá para pular;
// reaberto em Conta → Novidades do app, pode fechar. A prévia de 2027 (#352) vem depois deste tour.
// Na próxima leva de novidades: troque os passos e a CHAVE (ex.: 'forca-novidades-2027-01').
export const CHAVE_NOVIDADES = 'forca-novidades-2026-12b'
export const novidadesNaoVistas = () => naoVisto(CHAVE_NOVIDADES)

const Chip = ({ Icone, texto, n }: { Icone?: Icone; texto: string; n: number }) => (
  <m.span
    initial={{ opacity: 0, ...mexe('translateY(10px)') }}
    animate={sobe}
    transition={{ delay: 0.1 + n * 0.07 }}
    className="flex items-center gap-2 rounded-xl bg-slate-800/80 px-3 py-2.5 text-sm font-semibold text-white"
  >
    {Icone && <Icone className="size-5 shrink-0 text-marca-400" />} {texto}
  </m.span>
)

// Outras melhorias desta publicação: não precisam de teste, já estão funcionando.
const MELHORIAS: { Icone: Icone; titulo: string; texto?: string }[] = [
  { Icone: IcHaltere, titulo: 'Carga em kg ou lb', texto: 'Se a máquina mostra libras, toque em kg | lb na coluna Carga. O app converte para o seu coach.' },
  { Icone: IcCheck, titulo: 'Etiquetas em todos os exercícios' },
  { Icone: IcRelogio, titulo: 'Cronômetro nos isométricos' },
  { Icone: IcTrofeu, titulo: 'Recordes por máquina' },
  { Icone: IcEstrela, titulo: 'Sua opinião melhora o app', texto: 'Quando o app pedir, responda: leva 1 minuto. Se não quiser agora, toque em Agora não ou Não me convide.' },
  { Icone: IcNuvem, titulo: 'Buscar atualização', texto: 'Conta → Sobre o app → Buscar atualização.' },
  { Icone: IcRaio, titulo: 'App mais rápido' },
]

const abertura = (nome: string): Passo => ({
  rotulo: nome ? `Oi, ${nome}!` : 'Novidades da semana',
  titulo: 'Seu app ficou melhor',
  texto: 'Em menos de 1 minuto você conhece e testa o que mudou. Em 3 telas, você aprende tocando.',
  ilustracao: (
    <Palco>
      <div className="grid grid-cols-2 gap-2">
        <Chip n={0} Icone={IcBalao} texto="Selo Beta" />
        <Chip n={1} Icone={IcHaltere} texto="Setinhas da carga" />
        <Chip n={2} Icone={IcCalculadora} texto="Calcular carga" />
        {VIDEOS_PRIVADOS && <Chip n={3} Icone={IcCamera} texto="Vídeos" />}
        <Chip n={4} texto={`+ ${MELHORIAS.length} melhorias`} />
      </div>
    </Palco>
  ),
})

const AVISO = 'Faça o teste acima para seguir'

// Prática 1: o selo Beta na borda direita de um celular de mentira. Tocar mostra o que acontece no app de verdade.
function TesteBeta({ feito, pronto }: Pratica) {
  const [tocou, setTocou] = useState(pronto)
  return (
    <Palco>
      <div className="relative mx-auto h-56 w-40 overflow-hidden rounded-[1.6rem] bg-slate-950 p-3 ring-2 ring-white/15">
        <div aria-hidden className="space-y-2">
          <span className="block h-3 w-16 rounded bg-slate-700" />
          <span className="block h-14 rounded-xl bg-slate-800" />
          <span className="block h-10 rounded-xl bg-slate-800" />
          <span className="block h-10 rounded-xl bg-slate-800" />
        </div>
        {/* O selo fica parado (alvo firme para o dedo); quem pisca é o anel em volta, até o primeiro toque. */}
        <div className="absolute right-0 top-1/2 -translate-y-1/2">
          {!tocou && (
            <m.span
              aria-hidden
              animate={{ opacity: [0.9, 0.2, 0.9], scale: [1, 1.12, 1] }}
              transition={{ duration: 1.2, repeat: Infinity }}
              className="pointer-events-none absolute -inset-1 rounded-l-xl ring-2 ring-amber-300"
            />
          )}
          <button
            type="button"
            onClick={() => { setTocou(true); feito() }}
            className="relative rounded-l-lg bg-amber-500 px-1.5 py-3 text-[11px] font-extrabold tracking-widest text-slate-950 [writing-mode:vertical-rl]"
          >
            BETA
          </button>
        </div>
        {tocou && (
          <m.p
            role="status"
            initial={{ opacity: 0, ...mexe('translateY(8px)') }}
            animate={sobe}
            className="absolute inset-x-2 bottom-2 rounded-xl bg-emerald-500/20 p-2 text-center text-xs font-semibold text-emerald-200 ring-1 ring-emerald-400/40"
          >
            Funcionou! No app, abre o report com print.
          </m.p>
        )}
      </div>
    </Palco>
  )
}

const beta: Passo = {
  rotulo: 'Viu algo estranho?',
  titulo: 'Toque no selo Beta',
  texto: 'Ele fica na borda direita de todas as telas, até no treino. Serve para mandar um problema ou uma ideia, já com print.',
  ilustracao: (p) => <TesteBeta {...p} />,
  pratica: AVISO,
}

// Prática 2: as setinhas da carga. Começa em 20 kg (a última vez) e o coach sugeriu 22 kg; cada toque é um passo de 2 kg.
export const ALVO_SETINHAS = 22
function TesteSetinhas({ feito, pronto }: Pratica) {
  const [kg, setKg] = useState(pronto ? ALVO_SETINHAS : 20)
  const mudar = (d: number) => {
    const n = Math.min(40, Math.max(0, kg + d))
    setKg(n)
    if (n === ALVO_SETINHAS) feito()
  }
  const msg = kg === ALVO_SETINHAS ? 'Isso! 22 kg, como o coach sugeriu.' : kg > ALVO_SETINHAS ? 'Passou: toque ▼ para voltar a 22 kg' : 'Toque ▲ até 22 kg'
  return (
    <Palco>
      <div className="space-y-2.5 text-left">
        <div>
          <p className="text-sm font-bold text-white">Rosca Direta</p>
          <p className="text-xs text-slate-400">Halter · Bilateral</p>
        </div>
        <p className="rounded-lg bg-marca-500/15 px-2.5 py-1.5 text-xs font-semibold text-marca-200">Coach sugeriu 22 kg</p>
        <div className="flex items-center justify-center gap-3">
          <button type="button" aria-label="Diminuir 2 kg" onClick={() => mudar(-2)} className="grid size-11 place-items-center rounded-xl bg-slate-800 text-lg text-white">▼</button>
          <output aria-live="polite" className={`min-w-24 rounded-xl px-3 py-2 text-center font-display text-2xl font-bold ${kg === ALVO_SETINHAS ? 'bg-emerald-500/20 text-emerald-200' : 'bg-slate-800 text-white'}`}>
            {kg} kg
          </output>
          <button type="button" aria-label="Aumentar 2 kg" onClick={() => mudar(2)} className="grid size-11 place-items-center rounded-xl bg-slate-800 text-lg text-white">▲</button>
        </div>
        <p className="text-center text-xs text-slate-400">Última vez nesta máquina: 20 kg</p>
        <p className={`text-center text-sm font-semibold ${kg === ALVO_SETINHAS ? 'text-emerald-300' : 'text-amber-300'}`}>{msg}</p>
      </div>
    </Palco>
  )
}

const setinhas: Passo = {
  rotulo: 'Anotar a carga',
  titulo: 'Use as setinhas ▲▼',
  texto: 'Cada toque muda um passo do equipamento. A dica do coach é só sugestão: você anota o que fez. Chegue em 22 kg para testar.',
  ilustracao: (p) => <TesteSetinhas {...p} />,
  pratica: AVISO,
}

// Prática 3: a calculadora. Os números saem das mesmas contas da calculadora de verdade (40 kg × 9 reps → 12 reps, barra de 20 kg).
const fmtKg = (kg: number) => kg.toLocaleString('pt-BR')
const est = estimarParaReps(40, 9, 12, { tipo: 'fixo', kg: 2.5 })
const KG_12 = est.tipo === 'ok' ? est.kg : 37.5
const ANILHAS = anilhasPorLado(KG_12, 20)?.porLado ?? [5, 2.5, 1.25]
function TesteCalculadora({ feito, pronto }: Pratica) {
  const [aberta, setAberta] = useState(pronto)
  const [usou, setUsou] = useState(pronto)
  return (
    <Palco>
      <div className="space-y-2.5 text-left">
        <div className="flex items-center gap-2">
          <p className="flex-1 text-sm font-bold text-white">Supino Reto</p>
          {/* Ícone parado (alvo firme); quem pisca é o anel em volta, até abrir. */}
          <div className="relative">
            {!aberta && (
              <m.span
                aria-hidden
                animate={{ opacity: [0.9, 0.2, 0.9], scale: [1, 1.15, 1] }}
                transition={{ duration: 1.2, repeat: Infinity }}
                className="pointer-events-none absolute -inset-1 rounded-2xl ring-2 ring-sky-300"
              />
            )}
            <button
              type="button"
              aria-label="Calcular carga"
              onClick={() => setAberta(true)}
              className="relative grid size-9 place-items-center rounded-xl bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/50"
            >
              <IcCalculadora className="size-5" />
            </button>
          </div>
        </div>
        <p className="text-xs text-slate-400">Hoje: 40 kg × 9 reps</p>
        {!aberta && <p className="text-right text-xs font-semibold text-amber-300">↑ Toque no ícone azul ao lado do nome</p>}
        {aberta && (
          <m.div initial={{ opacity: 0, ...mexe('translateY(8px)') }} animate={sobe} className="space-y-2 rounded-xl bg-slate-800/80 p-3">
            <p className="text-sm text-white">Para 12 reps ≈ <b className="font-display text-lg">{fmtKg(KG_12)} kg</b></p>
            <p className="text-xs text-slate-300">Anilhas por lado <b className="text-white">{ANILHAS.map(fmtKg).join(' + ')}</b></p>
            {usou ? (
              <p role="status" className="rounded-lg bg-emerald-500/20 py-1.5 text-center text-sm font-semibold text-emerald-200">Funcionou!</p>
            ) : (
              <button type="button" onClick={() => { setUsou(true); feito() }} className="w-full rounded-lg bg-marca-600 py-2 text-sm font-semibold text-white">
                Usar essa carga
              </button>
            )}
          </m.div>
        )}
      </div>
    </Palco>
  )
}

const calculadora: Passo = {
  rotulo: 'Na dúvida do peso?',
  titulo: 'Calcular carga',
  texto: 'É o ícone azul ao lado do nome do exercício. Estima o peso para outras reps e mostra as anilhas por lado.',
  ilustracao: (p) => <TesteCalculadora {...p} />,
  pratica: AVISO,
}

// Não é prática: gravar de verdade abriria a câmera e o aceite no meio do tour. Só mostra onde fica e quem vê.
const videos: Passo = {
  rotulo: 'No exercício',
  titulo: 'Vídeos de execução',
  texto: 'No cartão do exercício, toque em Enviar minha execução e grave até 60 segundos. Só você e o seu coach assistem, e a orientação dele aparece no mesmo exercício.',
  ilustracao: (
    <Palco>
      <div className="space-y-2.5 text-left">
        <div className="rounded-xl bg-slate-800/80 p-3">
          <p className="text-sm font-bold text-white">Agachamento Livre</p>
          <p className="text-xs text-slate-400">3 × 10 · descanso 90 s</p>
          <m.span
            initial={{ scale: 1 }}
            animate={{ scale: [1, 1.04, 1] }}
            transition={{ duration: 1.6, repeat: Infinity }}
            className="mt-2.5 flex items-center justify-center gap-2 rounded-xl bg-marca-600 py-2 text-sm font-semibold text-white ring-2 ring-marca-400"
          >
            <IcCamera className="size-4" /> Enviar minha execução
          </m.span>
        </div>
        <div className="flex items-start gap-2.5 rounded-xl bg-slate-800/80 p-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-marca-500/20 text-marca-300"><IcBalao className="size-4" /></span>
          <span className="text-xs text-slate-300">
            <b className="block text-sm text-white">Orientação do coach</b>
            Desça mais devagar e mantenha o peito aberto.
          </span>
        </div>
      </div>
    </Palco>
  ),
}

const outras: Passo = {
  rotulo: 'E mais',
  titulo: 'Outras melhorias',
  texto: 'Não precisa fazer nada: já está funcionando.',
  informativo: true, // a lista é o conteúdo da tela (Codex, #465)
  ilustracao: (
    <ul className="space-y-1.5 text-left">
      {MELHORIAS.map(({ Icone, titulo, texto }, n) => (
        <m.li
          key={titulo}
          initial={{ opacity: 0, ...mexe('translateY(8px)') }}
          animate={sobe}
          transition={{ delay: 0.05 + n * 0.05 }}
          className="flex items-start gap-2.5 rounded-xl bg-slate-800/80 px-3 py-2"
        >
          <Icone aria-hidden className="mt-0.5 size-4 shrink-0 text-marca-400" />
          <span className="text-sm text-white">
            <b className="font-semibold">{titulo}</b>
            {texto && <span className="block text-xs text-slate-400">{texto}</span>}
          </span>
        </m.li>
      ))}
    </ul>
  ),
}

export const passosNovidades = (nome: string): Passo[] => [abertura(nome), beta, setinhas, calculadora, ...(VIDEOS_PRIVADOS ? [videos] : []), outras]

export default function Novidades({ nome, sozinho, fechar }: { nome: string; sozinho: boolean; fechar: () => void }) {
  const primeiro = nome.trim().split(' ')[0]
  return (
    <Onboarding
      chave={CHAVE_NOVIDADES}
      passos={passosNovidades(primeiro)}
      atalhos={[]}
      // Quem testou o selo Beta aqui não precisa do mini tutorial dele depois.
      fechar={() => { marcarVisto(CHAVE_ONBOARDING_BETA); fechar() }}
      pulavel={!sozinho}
      fim={{
        rotulo: 'Tudo pronto',
        titulo: 'Bom treino!',
        texto: 'Para rever as novidades: Conta → Novidades do app.',
        botao: 'Começar a treinar',
        href: '#/treino',
      }}
    />
  )
}
