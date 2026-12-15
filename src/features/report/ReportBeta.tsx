import marca from '@marca/marca.json'
import { useEffect, useRef, useState } from 'react'
import { enviarReport } from '../../lib/acoes'
import { balancoNuncaPerguntado, ouvirBalanco, pedirBalanco } from '../../lib/balanco'
import { primeiroNome } from '../../lib/feedback'
import { registrarErro } from '../../lib/log'
import { lerPrint, tirarPrint } from '../../lib/printTela'
import { aoPedirReport, balancou, montarReport, podeEnviarReport, PRINTS_MAX, TEXTO_MAX_REPORT, TIPOS_REPORT, type TipoReport } from '../../lib/reports'
import { IcBalancar, IcCamera, IcFechar } from '../../icones'
import { Botao, classesOpcao, Fixo } from '../../ui'

// Report do beta, em todas as telas do coach e do aluno (as duas marcas):
// - selo "Beta" discreto na borda direita de toda tela, treino incluído (marca o app como beta e abre o report; serve também sem sensor);
//   no treino (aluno e presencial do coach) ele fica mais fino (16 px, a margem px-4 do conteúdo): não cobre o OK das séries;
// - balançar o celular abre o mesmo report com o print da tela já tirado;
// - no treino o balanço só mostra um aviso pequeno: o celular no bolso não abre a folha sozinho.
// Camadas: selo z-30 (como as barras flutuantes), aviso e folha z-50 (folhas). `data-sem-print`: fica fora do print.

const PLACEHOLDER: Record<TipoReport, string> = {
  bug: 'O que você fez e o que aconteceu?',
  tela: 'O que está confuso ou difícil nesta tela?',
  ideia: 'O que você gostaria que o app fizesse?',
}
const TRAVA_MS = 30_000
let travaAte = 0 // freio no app: depois de enviar, espera 30 s para outro report

export default function ReportBeta({ uid, papel, emTreino }: { uid: string; papel: 'aluno' | 'coach'; emTreino: boolean }) {
  const [aberto, setAberto] = useState(false)
  const [aviso, setAviso] = useState(false)
  const emTreinoRef = useRef(emTreino)
  emTreinoRef.current = emTreino
  const abertoRef = useRef(aberto)
  abertoRef.current = aberto

  useEffect(() => aoPedirReport(() => setAberto(true)), [])
  useEffect(
    () =>
      ouvirBalanco(() => {
        if (balancou() === 'teste' || abertoRef.current) return
        if (emTreinoRef.current) setAviso(true)
        else setAberto(true)
      }),
    [],
  )
  useEffect(() => {
    if (!aviso) return
    const t = setTimeout(() => setAviso(false), 6000)
    return () => clearTimeout(t)
  }, [aviso])

  return (
    <>
      {!aberto && (
        <Fixo>
          <button
            type="button"
            data-sem-print=""
            onClick={() => {
              // Toque = gesto que o iPhone exige; pede o sensor uma vez só, se o teste do onboarding foi pulado.
              if (balancoNuncaPerguntado()) void pedirBalanco()
              setAberto(true)
            }}
            aria-label="App em beta: reportar um problema ou uma ideia"
            className={`fixed right-0 top-[42%] z-30 flex items-center justify-center rounded-l-xl border border-r-0 border-white/10 bg-slate-950/85 font-bold uppercase tracking-wider text-marca-300 ${emTreino ? 'min-h-14 w-4 text-[9px]' : 'min-h-16 w-7 text-[11px]'}`}
          >
            <span className="[writing-mode:vertical-rl] rotate-180">Beta</span>
          </button>
        </Fixo>
      )}
      {aviso && !aberto && (
        <Fixo>
          <div data-sem-print="" role="status" className="fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.75rem)] z-50 flex justify-center px-4">
            <div className="flex w-full max-w-sm items-center gap-2 rounded-2xl bg-slate-950/95 p-2 pl-3 ring-1 ring-white/10">
              <IcBalancar className="size-5 shrink-0 text-marca-400" />
              <span className="flex-1 text-sm text-slate-200">Reportar um problema?</span>
              <Botao tipo="primario" onClick={() => { setAviso(false); setAberto(true) }}>Reportar</Botao>
              <button type="button" aria-label="Fechar aviso" onClick={() => setAviso(false)} className="grid size-11 place-items-center text-slate-400">
                <IcFechar className="size-5" />
              </button>
            </div>
          </div>
        </Fixo>
      )}
      {aberto && <FolhaReport uid={uid} papel={papel} fechar={() => setAberto(false)} />}
    </>
  )
}

function FolhaReport({ uid, papel, fechar }: { uid: string; papel: 'aluno' | 'coach'; fechar: () => void }) {
  const [tipo, setTipo] = useState<TipoReport>('bug')
  const [texto, setTexto] = useState('')
  const [prints, setPrints] = useState<string[]>([])
  const [tirando, setTirando] = useState(true)
  const [erroPrint, setErroPrint] = useState('')
  const [enviado, setEnviado] = useState(false)
  const arquivo = useRef<HTMLInputElement>(null)
  // A tela de onde a pessoa veio, guardada antes de qualquer toque na folha.
  const tela = useRef(location.hash)

  useEffect(() => {
    let vivo = true
    // O print sai sem a folha (data-sem-print): mostra a tela como estava no balanço ou no toque do selo.
    void tirarPrint().then((p) => {
      if (!vivo) return
      setTirando(false)
      if (p) setPrints((l) => [p, ...l].slice(0, PRINTS_MAX))
      else setErroPrint('Não deu para tirar o print desta tela. Se quiser, adicione um da galeria.')
    })
    return () => { vivo = false }
  }, [])
  useEffect(() => {
    if (!enviado) return
    const t = setTimeout(fechar, 1800)
    return () => clearTimeout(t)
  }, [enviado, fechar])

  async function adicionar(lista: FileList | null) {
    if (!lista) return
    setErroPrint('')
    for (const f of Array.from(lista)) {
      const p = await lerPrint(f)
      if (p) setPrints((l) => (l.length < PRINTS_MAX ? [...l, p] : l))
      else setErroPrint('Uma imagem não abriu. Tente outra.')
    }
  }

  // Freio de 30 s: re-renderiza quando a espera acaba, para o Enviar voltar sozinho.
  const [travado, setTravado] = useState(() => travaAte > Date.now())
  useEffect(() => {
    if (!travado) return
    const t = setTimeout(() => setTravado(false), Math.max(0, travaAte - Date.now()))
    return () => clearTimeout(t)
  }, [travado])
  const pode = podeEnviarReport(texto, prints) && !travado && !tirando

  function enviar() {
    const r = montarReport({ tipo, texto, tela: tela.current, versao: __VERSAO__, aparelho: navigator.userAgent, prints }, uid, papel)
    // Sem await: offline a gravação termina quando a internet voltar.
    enviarReport(r).catch((e) => registrarErro('gravacao', `report: ${e?.code ?? e}`, e))
    travaAte = Date.now() + TRAVA_MS
    setEnviado(true)
  }

  const quem = papel === 'coach' ? 'Fica em Feedbacks, na aba Reports.' : `Só ${primeiroNome(marca.responsavel.nome)} vê. O print mostra a sua tela.`

  return (
    <Fixo>
      <div data-sem-print="" className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={fechar}>
        <div
          role="dialog"
          aria-label="Reportar"
          className="mx-auto max-h-[85dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-slate-900 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
          onClick={(e) => e.stopPropagation()}
        >
          {enviado ? (
            <div role="status" className="space-y-1 py-6 text-center">
              <p className="text-lg font-bold">Recebido, obrigado!</p>
              <p className="text-sm text-slate-400">Isso ajuda o app a melhorar.</p>
            </div>
          ) : (
            <>
              <div>
                <h2 className="text-lg font-bold">Reportar</h2>
                <p className="text-sm text-slate-400">O app está em beta. Conte o que aconteceu.</p>
              </div>
              <div role="group" aria-label="Tipo" className="flex flex-wrap gap-2">
                {TIPOS_REPORT.map((t) => (
                  <button key={t.id} type="button" aria-pressed={tipo === t.id} onClick={() => setTipo(t.id)} className={classesOpcao(tipo === t.id, 'min-h-11 rounded-full px-4 text-sm')}>
                    {t.rotulo}
                  </button>
                ))}
              </div>
              <div>
                <p className="mb-2 text-sm text-slate-400">Prints</p>
                <div className="flex flex-wrap items-start gap-2">
                  {tirando && <div className="grid h-28 w-16 place-items-center rounded-lg bg-slate-800 text-xs text-slate-400">Tirando…</div>}
                  {prints.map((p, i) => (
                    <div key={i} className="relative">
                      <img src={p} alt={`Print ${i + 1}`} className="h-28 w-auto rounded-lg border border-slate-700 object-cover" />
                      <button type="button" aria-label={`Tirar o print ${i + 1}`} onClick={() => setPrints((l) => l.filter((_, j) => j !== i))} className="absolute -right-2 -top-2 grid size-8 place-items-center rounded-full bg-slate-950 text-slate-200 ring-1 ring-white/20">
                        <IcFechar className="size-4" />
                      </button>
                    </div>
                  ))}
                  {prints.length < PRINTS_MAX && (
                    <button type="button" onClick={() => arquivo.current?.click()} className="flex h-28 w-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-600 text-xs text-slate-300">
                      <IcCamera className="size-5" /> Adicionar
                    </button>
                  )}
                  <input ref={arquivo} type="file" accept="image/*" multiple hidden onChange={(e) => { void adicionar(e.target.files); e.target.value = '' }} />
                </div>
                {erroPrint && <p className="mt-2 text-xs text-amber-300">{erroPrint}</p>}
              </div>
              <label className="block">
                <span className="sr-only">Sua mensagem</span>
                <textarea
                  value={texto}
                  maxLength={TEXTO_MAX_REPORT}
                  rows={3}
                  placeholder={PLACEHOLDER[tipo]}
                  onChange={(e) => setTexto(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-base text-slate-100 outline-none focus:border-marca-500"
                />
              </label>
              <p className="text-xs text-slate-400">{quem}</p>
              <div className="flex gap-2">
                <Botao className="flex-1" onClick={fechar}>Cancelar</Botao>
                <Botao tipo="primario" className="flex-[2]" disabled={!pode} onClick={enviar}>
                  {travado ? 'Aguarde um pouco' : tirando ? 'Tirando o print…' : 'Enviar'}
                </Botao>
              </div>
            </>
          )}
        </div>
      </div>
    </Fixo>
  )
}
