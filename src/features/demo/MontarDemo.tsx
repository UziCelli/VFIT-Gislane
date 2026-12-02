import { useState } from 'react'
import { criarMesoDemo } from '../../lib/acoes'
import { hojeMaisDias } from '../../lib/acesso'
import type { Respostas } from '../../lib/anamnese'
import { doresDaAnamnese, sugestaoDemo, type SugestaoDemo } from '../../lib/demo'
import { gerarTreinoDemo, type EntradaDemo } from '../../lib/demoTreino'
import { registrarErro } from '../../lib/log'
import { Aviso, Botao, classesOpcao } from '../../ui'
import { Quadro } from '../../vidro'
import { useSair } from '../auth/BotaoSair'

const NIVEIS = [['iniciante', 'Iniciante'], ['intermediario', 'Intermediário'], ['avancado', 'Avançado']] as const
const TEMPOS = [30, 45, 60, 75, 90]
const opcao = (on: boolean) => classesOpcao(on, 'min-h-12 rounded-xl px-4 text-[15px]')

// Lead liberado (PAR-Q sem "sim" ou já liberado pelo coach), sem treino: pede frequência, nível e tempo e grava UM treino demo.
// As dores da anamnese entram na escolha dos exercícios. Sem await: offline o cache local já mostra o treino.
export default function MontarDemo({ uid, respostas }: { uid: string; respostas: Respostas }) {
  const [sair, sairAgora] = useSair()
  const [v, setV] = useState<SugestaoDemo>(() => sugestaoDemo(respostas))
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  function gerar() {
    setEnviando(true)
    setErro('')
    const entrada: EntradaDemo = { ...v, inicio: hojeMaisDias(0), dores: doresDaAnamnese(respostas) }
    criarMesoDemo(uid, gerarTreinoDemo(entrada)).catch((e) => {
      registrarErro('gravacao', `meso demo: ${e?.code ?? e}`, e)
      setEnviando(false)
      setErro('Não deu para criar seu treino. Confira a internet e tente de novo.')
    })
  }

  return (
    <main className="mx-auto max-w-md space-y-4 px-4 pb-8 pt-topo">
      <Quadro className="space-y-1">
        <h1 className="text-[24px] leading-tight">Monte seu treino</h1>
        <p className="text-sm text-slate-300">Conte como você quer treinar. O treino dura 5 semanas e você faz uma vez só.</p>
      </Quadro>
      <section className="space-y-2" aria-label="Treinos por semana">
        <h2 className="font-semibold">Quantos treinos por semana?</h2>
        <div className="flex flex-wrap gap-2">
          {([2, 3, 4, 5] as const).map((n) => <button key={n} type="button" aria-pressed={v.frequencia === n} className={opcao(v.frequencia === n)} onClick={() => setV({ ...v, frequencia: n })}>{n}x</button>)}
        </div>
      </section>
      <section className="space-y-2" aria-label="Nível">
        <h2 className="font-semibold">Seu nível</h2>
        <div className="flex flex-wrap gap-2">
          {NIVEIS.map(([id, rotulo]) => <button key={id} type="button" aria-pressed={v.nivel === id} className={opcao(v.nivel === id)} onClick={() => setV({ ...v, nivel: id })}>{rotulo}</button>)}
        </div>
      </section>
      <section className="space-y-2" aria-label="Tempo por treino">
        <h2 className="font-semibold">Tempo por treino</h2>
        <div className="flex flex-wrap gap-2">
          {TEMPOS.map((t) => <button key={t} type="button" aria-pressed={v.tempoMin === t} className={opcao(v.tempoMin === t)} onClick={() => setV({ ...v, tempoMin: t })}>{t} min</button>)}
        </div>
      </section>
      {erro && <Aviso>{erro}</Aviso>}
      <Botao tipo="primario" tamanho="lg" className="w-full" disabled={enviando} carregando={enviando} onClick={gerar}>{enviando ? 'Montando…' : 'Montar meu treino'}</Botao>
      <Botao tipo="fantasma" className="w-full" disabled={sair} onClick={sairAgora}>{sair ? 'Saindo…' : 'Sair'}</Botao>
    </main>
  )
}
