import { useRef, useState } from 'react'
import { m } from 'motion/react'
import { confete } from '../../movimento'
import type { ReactNode } from 'react'
import { comparacaoToneladas, notaVolume, textoVolume, type resumoTreino } from '../../lib/evolucao'
import { fmt } from '../coach/semana/format'
import Logo from '@marca/Logo'
import { Botao, cascata, item } from '../../ui'
import BotaoCompartilhar from '../evolucao/BotaoCompartilhar'
import { gerarCartaoTreino, limitar, type DadosTreino } from '../evolucao/cartaoStory'
import { reduzirFoto } from '../../lib/foto'
import type { SessaoCheckin } from '../../lib/checkin'
import CheckinFim from '../fisio/CheckinFim'
import { PopupFeedback } from '../feedback/ConviteFeedback'
import { IcCamera, IcSubir, IcTrofeu } from '../../icones'

const CONFETE = ['#f59e0b', '#10b981', '#3b82f6', '#ec4899', '#facc15', '#a78bfa']

const dur = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  const [h, mi, se] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
  const p = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${p(mi)}:${p(se)}` : `${p(mi)}:${p(se)}`
}

const Lista = ({ titulo, cor, itens }: { titulo: ReactNode; cor: string; itens: string[] }) =>
  itens.length > 0 && (
    <m.section variants={item} className="rounded-2xl bg-black/30 p-3">
      <h2 className={`mb-1 text-sm font-extrabold uppercase tracking-wide ${cor}`}>{titulo}</h2>
      <ul className="space-y-0.5 text-sm font-semibold text-white">
        {limitar(itens).map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </m.section>
  )

export default function FimTreino({
  nome,
  duracaoMs,
  resumo,
  semana,
  feitosSemana,
  frequencia,
  quieto,
  voltar,
  verTreino,
  checkin,
}: {
  nome: string | undefined
  duracaoMs: number | null
  resumo: ReturnType<typeof resumoTreino>
  semana: number
  feitosSemana: number
  frequencia: number
  quieto: boolean | null
  voltar: () => void
  verTreino: () => void
  checkin?: { uid: string; exercicios: string[]; sessao: SessaoCheckin; slots: Record<string, string>; forcar?: number } // também no presencial: o coach responde pelo aluno (textos em 3ª pessoa, voz.ts)
}) {
  const { recordes, subiram, volumeEstimadoKg = 0, semEquivalencia = 0 } = resumo
  const volumeKg = resumo.volumeKg + volumeEstimadoKg // medido + equivalente de nível (#528)
  const nota = notaVolume(volumeEstimadoKg, semEquivalencia, resumo.volumeKg)
  const comp = volumeKg > 0 ? comparacaoToneladas(volumeKg) : null
  const primeiro = nome?.trim().split(/\s+/)[0] ?? ''
  const data = new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })
  const compTxt = comp ? `≈ ${comp.qtd} ${comp.qtd === 1 ? comp.objeto : comp.plural}` : undefined
  const temVolume = volumeKg > 0 || semEquivalencia > 0 // só série sem equivalência: "—", nunca 0 kg
  const volTxt = temVolume ? textoVolume(resumo, (kg) => `${fmt(Math.round(kg))} kg`) : null
  // #528: máquina de nível fala em nível; em 2 lados o número é a soma deles.
  const nivel = (m: { emNiveis?: true; somaDosLados?: true }) => m.somaDosLados ? 'nível (soma dos lados)' : 'nível'
  const recTxt = recordes.map((r) => r.emNiveis ? `${r.nome}: ${nivel(r)} ${fmt(r.kg)} (antes ${fmt(r.antes)})` : `${r.nome}: ${fmt(r.kg)} kg (antes ${fmt(r.antes)})`)
  const subTxt = subiram.map((s) => s.emNiveis ? `${s.nome}: ${nivel(s)} ${fmt(s.antes)} → ${fmt(s.agora)}` : `${s.nome}: ${fmt(s.antes)} → ${fmt(s.agora)} kg`)
  const [foto, setFoto] = useState<string>()
  const [previa, setPrevia] = useState<string>()
  const [erro, setErro] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)
  const camera = useRef<HTMLInputElement>(null)
  const dados: DadosTreino = {
    nome: primeiro,
    data,
    duracao: duracaoMs != null ? dur(duracaoMs) : null,
    volume: volTxt,
    comparacao: [compTxt, volumeEstimadoKg ? `${fmt(Math.round(resumo.volumeKg))} kg medidos + ≈ ${fmt(Math.round(volumeEstimadoKg))} kg estimados` : volumeKg <= 0 && semEquivalencia ? 'sem equivalência em kg' : undefined].filter(Boolean).join(' · ') || undefined,
    recordes: recTxt,
    subiram: subTxt,
    semana: { feitos: feitosSemana, total: frequencia },
    foto,
  }
  async function escolher(f?: File) {
    if (!f) return
    setErro(false)
    try {
      const url = await reduzirFoto(f, 1080, 1920, 1_500_000)
      setPrevia(undefined)
      setFoto(url)
    } catch {
      setErro(true)
    }
  }
  function pronta(blob: Blob) {
    if (!foto) return // sem foto não há prévia a mostrar
    const r = new FileReader()
    r.onload = () => setPrevia(r.result as string)
    r.onerror = () => {
      setErro(true)
      setFoto(undefined) // sem prévia, volta ao cartão em vez de ficar no esqueleto
    }
    r.readAsDataURL(blob) // blob: é barrado pela CSP em <img>
  }
  const segs = Math.min(Math.max(frequencia, 1), 7)
  return (
    <main className="mx-auto max-w-sm px-4 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))]">
      {foto && previa && <img src={previa} alt="Prévia do story com a sua foto" className="w-full rounded-3xl shadow-xl" />}
      {foto && !previa && <div className="aspect-[9/16] w-full motion-safe:animate-pulse rounded-3xl bg-slate-800" />}
      {!foto && <m.div
        variants={cascata}
        initial="hidden"
        animate="show"
        className="relative space-y-3 overflow-hidden rounded-3xl bg-gradient-to-br from-marca-600 via-marca-700 to-slate-950 p-5 text-center text-white shadow-xl"
      >
        {!quieto &&
          recordes.length > 0 &&
          CONFETE.map((cor, i) => (
            <m.span
              key={i}
              aria-hidden
              className="absolute left-1/2 top-24 h-2 w-2 rounded-sm"
              style={{ backgroundColor: cor }}
              // Transform em texto (27/11/2026): x/y/rotate soltos voavam na linha principal, junto com a montagem da tela.
              initial={{ transform: 'translate(0px, 0px) rotate(0deg)', opacity: 1 }}
              animate={{ transform: `translate(${(i - 2.5) * 52}px, ${i % 2 ? 90 : -40}px) rotate(${i * 120}deg)`, opacity: 0 }}
              transition={confete}
            />
          ))}
        <m.div variants={item}>
          <Logo className="mx-auto h-8 text-white" />
          <p className="mt-3 text-xs font-bold uppercase tracking-widest text-marca-300">{data}</p>
        </m.div>
        <m.div variants={item}>
          <h1 className="text-3xl font-black uppercase leading-none">Treino concluído</h1>
          {primeiro && <p className="mt-1 text-xl font-bold text-marca-300">{primeiro}</p>}
        </m.div>

        {duracaoMs != null && (
          <m.div variants={item} className="rounded-2xl bg-black/30 p-3">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-300">Duração</p>
            <p className="text-5xl font-black tabular-nums">{dur(duracaoMs)}</p>
          </m.div>
        )}
        {(resumo.tempoSobTensaoS ?? 0) > 0 && <p className="text-lg font-bold text-marca-300">Tempo sob tensão: {resumo.tempoSobTensaoS} s</p>}
        {temVolume && (
          <m.div variants={item} className="rounded-2xl bg-black/30 p-3">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-300">Volume</p>
            <p className="text-5xl font-black tabular-nums">{volTxt}</p>
            {compTxt && <p className="text-sm font-semibold text-marca-300">{compTxt}</p>}
            {nota && <p className="text-xs text-slate-300">{nota}</p>}
          </m.div>
        )}

        <Lista titulo={<><IcTrofeu className="inline size-4 align-[-2px]" /> Recordes</>} cor="text-amber-300" itens={recTxt} />
        <Lista titulo={<><IcSubir className="inline size-4 align-[-2px]" /> Subiu a carga</>} cor="text-emerald-300" itens={subTxt} />
        {recordes.length === 0 && subiram.length === 0 && volumeKg > 0 && (
          <m.p variants={item} className="text-sm text-slate-200">
            Constância é o que dá resultado. Até o próximo!
          </m.p>
        )}

        <m.div variants={item}>
          <div className="flex gap-1.5" aria-hidden>
            {Array.from({ length: segs }, (_, i) => (
              <span key={i} className={`h-2.5 flex-1 rounded-full ${i < feitosSemana ? 'bg-marca-300' : 'bg-white/20'}`} />
            ))}
          </div>
          <p className="mt-2 text-sm font-bold">{`Semana ${semana}: ${feitosSemana} de ${frequencia} ${frequencia === 1 ? 'treino' : 'treinos'}`}</p>
          {feitosSemana >= frequencia && <p className="text-sm font-bold text-marca-300">Semana completa!</p>}
        </m.div>
      </m.div>}

      <div className="mt-5 space-y-2">
        {/* Galeria e câmera são entradas separadas: no Android, só `accept` abre direto a galeria, sem opção de câmera (o iOS mostra o menu sozinho). */}
        <input ref={entrada} type="file" accept="image/*" hidden onChange={(e) => { void escolher(e.target.files?.[0]); e.target.value = '' }} />
        <input ref={camera} type="file" accept="image/*" capture="user" hidden onChange={(e) => { void escolher(e.target.files?.[0]); e.target.value = '' }} />
        {erro && <p role="status" className="text-sm text-red-400">Não deu para abrir essa foto. Tente outra.</p>}
        {!foto && (
          <div className="flex gap-2">
            <Botao tipo="vidro" className="flex-1" onClick={() => camera.current?.click()}>
              <IcCamera className="mr-1.5 inline size-5 align-[-4px]" /> Tirar foto
            </Botao>
            <Botao tipo="vidro" className="flex-1" onClick={() => entrada.current?.click()}>
              Da galeria
            </Botao>
          </div>
        )}
        <BotaoCompartilhar
          dados={dados}
          gerar={gerarCartaoTreino}
          antecipar // a prévia na tela é a própria imagem gerada
          aoGerar={pronta}
          aoErro={foto ? () => { setErro(true); setFoto(undefined) } : undefined}
        />
        {foto && (
          <div className="space-y-2">
            <div className="flex gap-2">
              <Botao tipo="vidro" className="flex-1" onClick={() => camera.current?.click()}>
                Nova foto
              </Botao>
              <Botao tipo="vidro" className="flex-1" onClick={() => entrada.current?.click()}>
                Trocar foto
              </Botao>
            </div>
            <Botao tipo="fantasma" className="w-full" onClick={() => { setFoto(undefined); setPrevia(undefined) }}>
              Remover foto
            </Botao>
          </div>
        )}
        {checkin && <CheckinFim key={checkin.forcar ?? 0} {...checkin} forcar={!!checkin.forcar} />}
        <PopupFeedback />
        <Botao tipo="primario" tamanho="lg" className="w-full" onClick={voltar}>
          Voltar para Hoje
        </Botao>
        <Botao tipo="fantasma" className="w-full" onClick={verTreino}>
          Ver treino
        </Botao>
      </div>
    </main>
  )
}
