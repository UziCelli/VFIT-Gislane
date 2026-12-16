import { m } from 'motion/react'
import { IcBalao, IcCalculadora, IcCamera, IcCheck, IcRaio, IcRelogio, IcTrofeu, IcEstrela, IcNuvem, IcHaltere, type Icone } from '../../icones'
import Onboarding, { naoVisto, Palco, type Passo } from '../onboarding/Onboarding'
import { VIDEOS_PRIVADOS } from '../../lib/midias'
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

export const passosNovidades = (nome: string): Passo[] => [abertura(nome), ...(VIDEOS_PRIVADOS ? [videos] : []), outras]

export default function Novidades({ nome, sozinho, fechar }: { nome: string; sozinho: boolean; fechar: () => void }) {
  const primeiro = nome.trim().split(' ')[0]
  return (
    <Onboarding
      chave={CHAVE_NOVIDADES}
      passos={passosNovidades(primeiro)}
      atalhos={[]}
      fechar={fechar}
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
