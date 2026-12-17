import { useEffect, useRef, useState } from 'react'
import marca from '@marca/marca.json'
import { aparelhoDe, bloqueioDe, escolherTraseiraPrincipal, mensagemFalha, passosLiberar, restricoesVideo, sistemaEspelhaFrontal, tipoFalhaCamera, TITULO_BLOQUEIO, transformPrevia, zoomUm, type Bloqueio } from '../../lib/camera'
import { desespelharMp4 } from '../../lib/mp4Espelho'
import { conferirArquivo, mimeOk, type Mime } from '../../lib/midias'
import { Botao, Modal, useEscondido } from '../../ui'

// Grava pelo app (câmera, bitrate baixo: 60 s ≈ 7 MB) ou escolhe da galeria. Depois mostra a prévia e só envia no
// "Enviar". O coach grava com microfone (orientação falada); o aluno sem áudio (só a execução).
export type Gravado = { arquivo: Blob; mime: Mime; duracaoS: number }

const MIME_GRAVACAO = ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm']
const tipoGravacao = () => (typeof MediaRecorder === 'undefined' ? undefined : MIME_GRAVACAO.find((t) => MediaRecorder.isTypeSupported(t)))
const podeGravar = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && !!tipoGravacao()

// O navegador já diz que a câmera (ou o microfone) está bloqueada? Assim o passo a passo aparece antes do toque.
async function bloqueadaAntes(comAudio: boolean): Promise<Bloqueio | null> {
  const p = navigator.permissions
  if (!p?.query) return null
  const negada = (name: string) => p.query({ name } as unknown as PermissionDescriptor).then((r) => r.state === 'denied', () => false)
  const [camera, microfone] = await Promise.all([negada('camera'), comAudio ? negada('microphone') : false])
  return bloqueioDe(camera, microfone)
}

// Negou com som: a câmera sozinha abre? Então é só o microfone (caso do coach que negou o microfone, por exemplo no
// ditado por voz, e tem a câmera liberada porque grava a própria execução). Não pergunta nada: só usa o que já foi liberado.
async function soMicrofone(): Promise<boolean> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
    s.getTracks().forEach((t) => t.stop())
    return true
  } catch {
    return false
  }
}

// MediaRecorder no formato e bitrate do app; se o aparelho recusar essas opções, deixa no padrão dele
// (antes a exceção escapava e o botão parecia não fazer nada).
function criarGravador(s: MediaStream, comAudio: boolean): MediaRecorder {
  const tipo = tipoGravacao()
  try {
    return new MediaRecorder(s, { mimeType: tipo, videoBitsPerSecond: 900_000, ...(comAudio ? { audioBitsPerSecond: 64_000 } : {}) })
  } catch {
    return new MediaRecorder(s)
  }
}
const naTelaInicial = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true

// Traseira principal (1x) já descoberta nesta abertura do app: as próximas gravações abrem direto nela.
let traseiraPrincipal: string | undefined

// Abre a câmera: traseira principal 1x (a não ser que peça a frontal), sem espelho. Depois da permissão os nomes
// das câmeras aparecem; se "environment" caiu na ultra-angular ou numa câmera virtual, troca para a principal.
async function abrirCamera(deFrente: boolean, comAudio: boolean): Promise<MediaStream> {
  const md = navigator.mediaDevices
  const abrir = (id?: string) => md.getUserMedia({ video: restricoesVideo(deFrente, id), audio: comAudio })
  let s: MediaStream
  try {
    s = await abrir(deFrente ? undefined : traseiraPrincipal)
  } catch (e) {
    if (deFrente || !traseiraPrincipal) throw e
    traseiraPrincipal = undefined // a câmera guardada sumiu: volta para "environment"
    s = await abrir()
  }
  if (!deFrente) {
    try {
      const atual = s.getVideoTracks()[0]?.getSettings().deviceId
      const id = escolherTraseiraPrincipal(await md.enumerateDevices())
      if (id && id !== atual) {
        s.getTracks().forEach((t) => t.stop())
        s = await abrir(id)
      }
      if (id) traseiraPrincipal = id
    } catch {
      s = s.active ? s : await abrir()
    }
  }
  const trilha = s.getVideoTracks()[0]
  const zoom = deFrente ? undefined : zoomUm(trilha?.getCapabilities?.() as unknown as { zoom?: { min?: number; max?: number } } | undefined, trilha?.label)
  if (trilha && zoom) await trilha.applyConstraints({ advanced: [{ zoom } as unknown as MediaTrackConstraintSet] }).catch(() => {})
  return s
}

// Vídeo gravado sem espelho: no iPhone o MP4 da frontal sai com espelho na matriz; tira só ela (ver mp4Espelho).
async function semEspelho(arquivo: Blob): Promise<Blob> {
  if (!arquivo.type.includes('mp4')) return arquivo
  try {
    const buf = await arquivo.arrayBuffer()
    return desespelharMp4(buf) ? new Blob([buf], { type: arquivo.type }) : arquivo
  } catch {
    return arquivo
  }
}

// Duração do arquivo escolhido (webm gravado às vezes diz Infinity: aí vale a duração medida na gravação).
function duracaoDe(arquivo: Blob): Promise<number> {
  return new Promise((ok) => {
    const v = document.createElement('video')
    const url = URL.createObjectURL(arquivo)
    const fim = (d: number) => (URL.revokeObjectURL(url), ok(d))
    v.preload = 'metadata'
    v.onloadedmetadata = () => fim(Number.isFinite(v.duration) ? v.duration : 0)
    v.onerror = () => fim(0)
    v.src = url
  })
}

export default function Gravador({ titulo, maxS, comAudio, dica, enviar, fechar }: {
  titulo: string
  maxS: number
  comAudio: boolean
  dica?: string
  enviar: (g: Gravado) => Promise<void> | void
  fechar: () => void
}) {
  const [fase, setFase] = useState<'escolher' | 'gravando' | 'previa'>('escolher')
  const [frente, setFrente] = useState(false) // sempre começa na traseira 1x (outra pessoa filma); "Trocar câmera" vira
  const [frenteAberta, setFrenteAberta] = useState(false) // lado da câmera que está na tela (para desfazer o espelho)
  const [camera, setCamera] = useState(0) // muda a cada câmera aberta: liga a imagem no vídeo da tela
  const [seg, setSeg] = useState(0)
  const [erro, setErro] = useState('')
  const [falha, setFalha] = useState(false) // a última tentativa falhou: o botão vira "Tentar de novo"
  const [bloqueio, setBloqueio] = useState<Bloqueio | null>(null)
  const [semSom, setSemSom] = useState(false) // coach com o microfone bloqueado escolheu gravar sem som
  const [gravado, setGravado] = useState<Gravado | null>(null)
  const [url, setUrl] = useState('')
  const [enviando, setEnviando] = useState(false)
  const ao = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const rec = useRef<MediaRecorder | null>(null)
  const inicio = useRef(0)

  const pararCamera = () => {
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
  }
  useEffect(() => () => {
    rec.current?.state === 'recording' && rec.current.stop()
    pararCamera()
  }, [])
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])
  useEffect(() => {
    if (!podeGravar()) return
    let vivo = true
    void bloqueadaAntes(comAudio).then((b) => vivo && b && (setBloqueio((x) => x ?? b), setFalha(true)), () => {})
    return () => void (vivo = false)
  }, [comAudio])

  const usar = async (arquivo: Blob, tipo: string, medida?: number) => {
    const mime = mimeOk(tipo)
    const duracaoS = medida ?? (await duracaoDe(arquivo))
    const msg = conferirArquivo({ bytes: arquivo.size, tipo, duracaoS }, maxS)
    if (msg || !mime) return setErro(msg ?? 'Formato de vídeo não aceito.')
    setErro('')
    setGravado({ arquivo, mime, duracaoS })
    setUrl(URL.createObjectURL(arquivo))
    setFase('previa')
  }

  const gravar = async (deFrente = frente, comSom = comAudio && !semSom) => {
    setErro('')
    try {
      pararCamera()
      stream.current = await abrirCamera(deFrente, comSom)
    } catch (e) {
      // Bloqueada: o aparelho não pergunta de novo, então mostra como liberar (o botão vira "Tentar de novo").
      pararCamera()
      const f = tipoFalhaCamera(e)
      setFalha(true)
      setFase('escolher')
      if (f !== 'negada') return setErro(mensagemFalha(f, comSom))
      setBloqueio(comSom ? ((await soMicrofone()) ? 'microfone' : 'ambos') : 'camera')
      return
    }
    let r: MediaRecorder
    try {
      r = criarGravador(stream.current, comSom)
    } catch {
      pararCamera()
      setFalha(true)
      setFase('escolher')
      return setErro('Este aparelho não conseguiu gravar pelo app. Use Escolher da galeria.')
    }
    setFalha(false)
    setBloqueio(null)
    const tipo = r.mimeType || tipoGravacao()!
    const partes: Blob[] = []
    r.ondataavailable = (e) => e.data.size && partes.push(e.data)
    r.onstop = () => {
      const medida = (performance.now() - inicio.current) / 1000
      pararCamera()
      void semEspelho(new Blob(partes, { type: tipo.split(';')[0] })).then((b) => usar(b, tipo, Math.min(medida, maxS)))
    }
    rec.current = r
    setFase('gravando')
    setSeg(0)
    setFrenteAberta(deFrente)
    setCamera((n) => n + 1)
    inicio.current = performance.now()
    try {
      r.start(1000)
    } catch {
      r.onstop = null
      pararCamera()
      setFalha(true)
      setFase('escolher')
      setErro('Este aparelho não conseguiu gravar pelo app. Use Escolher da galeria.')
    }
  }

  // Liga a câmera no vídeo da tela depois que ele existe (antes, na 1ª gravação o vídeo ainda não estava na tela e a
  // imagem ficava preta até tocar em Trocar câmera). play() explícito: o iPhone às vezes não começa sozinho.
  useEffect(() => {
    const v = ao.current
    if (fase !== 'gravando' || !v || !stream.current) return
    if (v.srcObject !== stream.current) v.srcObject = stream.current
    void v.play().catch(() => {})
  }, [fase, camera])

  // Treino escondido (a pessoa saiu dele, que segue montado em segundo plano): para a gravação e desliga a câmera;
  // o vídeo fica na prévia para enviar na volta.
  const escondido = useEscondido()
  useEffect(() => {
    if (escondido && fase === 'gravando' && rec.current?.state === 'recording') rec.current.stop()
  }, [escondido, fase])

  // Relógio da gravação; para sozinho no limite.
  useEffect(() => {
    if (fase !== 'gravando') return
    const t = setInterval(() => {
      const s = (performance.now() - inicio.current) / 1000
      setSeg(Math.floor(s))
      if (s >= maxS) rec.current?.state === 'recording' && rec.current.stop()
    }, 250)
    return () => clearInterval(t)
  }, [fase, maxS])

  const trocarCamera = () => {
    const nova = !frente
    setFrente(nova)
    if (rec.current?.state === 'recording') {
      rec.current.onstop = null
      rec.current.stop()
    }
    void gravar(nova)
  }

  const mandar = async () => {
    if (!gravado) return
    setEnviando(true)
    try {
      await enviar(gravado)
      fechar()
    } catch (e) {
      setErro(e instanceof Error && e.message ? e.message : 'Não deu para enviar. Tente de novo.')
      setEnviando(false)
    }
  }

  return (
    <Modal rotulo={titulo} aoFechar={fase === 'gravando' ? undefined : fechar}>
      <div className="space-y-3">
        <h2 className="text-lg font-bold">{titulo}</h2>
        {dica && fase === 'escolher' && <p className="text-sm text-slate-300">{dica}</p>}
        {fase === 'escolher' && (
          <div className="grid gap-2">
            {podeGravar() && bloqueio && (
              <div role="region" aria-label={bloqueio === 'microfone' ? 'Como liberar o microfone' : 'Como liberar a câmera'} className="space-y-2 rounded-xl border border-amber-700 bg-amber-950/50 p-3 text-sm text-amber-100">
                <p className="font-bold">{TITULO_BLOQUEIO[bloqueio]}</p>
                <p>O aparelho não pergunta de novo sozinho. Para liberar:</p>
                <ol className="list-decimal space-y-1 pl-5">
                  {passosLiberar(aparelhoDe(navigator.userAgent, navigator.maxTouchPoints, naTelaInicial()), bloqueio, marca.nomeCurto).map((p) => <li key={p}>{p}</li>)}
                </ol>
              </div>
            )}
            {/* getUserMedia é chamado direto no toque (sem await antes), para o navegador pedir a permissão. */}
            {podeGravar() && <Botao tipo="primario" onClick={() => (setFrente(false), setSemSom(false), void gravar(false, comAudio))}>{falha ? 'Tentar de novo' : 'Gravar agora'}</Botao>}
            {podeGravar() && bloqueio === 'microfone' && (
              <Botao tipo="secundario" onClick={() => (setFrente(false), setSemSom(true), void gravar(false, false))}>Gravar sem som</Botao>
            )}
            <label className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-600 bg-slate-800 px-4 text-base font-semibold text-slate-100">
              Escolher da galeria
              <input type="file" accept="video/mp4,video/webm,video/quicktime" className="sr-only" onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void usar(f, f.type)
              }} />
            </label>
            <p className="text-xs text-slate-400">Até {maxS} s.{comAudio && !semSom ? ' Com som.' : ' Gravado aqui vai sem som; da galeria, vai com o som do vídeo.'}</p>
          </div>
        )}
        {fase === 'gravando' && (
          <div className="space-y-2">
            {/* Sem espelho: mostra a imagem como ela é (igual ao vídeo gravado), também na frontal do iPhone, que o sistema espelha. */}
            <video ref={ao} autoPlay muted playsInline style={{ transform: transformPrevia(frenteAberta, sistemaEspelhaFrontal(navigator.userAgent, navigator.maxTouchPoints)) }} className="mx-auto max-h-[55vh] w-full rounded-xl bg-black object-contain" />
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-2 font-bold text-rose-300" role="timer"><span aria-hidden className="size-2.5 animate-pulse rounded-full bg-rose-400" /> Gravando · {seg} s de {maxS} s</span>
              <button type="button" onClick={trocarCamera} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-slate-300 ring-1 ring-slate-700">Trocar câmera</button>
            </div>
            <Botao tipo="perigo" className="w-full" onClick={() => rec.current?.state === 'recording' && rec.current.stop()}>Parar</Botao>
          </div>
        )}
        {fase === 'previa' && gravado && (
          <div className="space-y-2">
            <video src={url} controls playsInline className="mx-auto max-h-[55vh] w-full rounded-xl bg-black object-contain" />
            <p className="text-xs text-slate-400">{Math.round(gravado.duracaoS)} s · {(gravado.arquivo.size / 1048576).toFixed(1)} MB</p>
            <div className="flex gap-2">
              <Botao tipo="primario" className="flex-1" carregando={enviando} disabled={enviando} onClick={() => void mandar()}>Enviar</Botao>
              <Botao tipo="secundario" disabled={enviando} onClick={() => (setGravado(null), setFase('escolher'))}>Refazer</Botao>
            </div>
          </div>
        )}
        <p role="alert" className="text-sm text-red-300">{erro}</p>
        {fase !== 'gravando' && <Botao tipo="fantasma" className="w-full" disabled={enviando} onClick={fechar}>Cancelar</Botao>}
      </div>
    </Modal>
  )
}
