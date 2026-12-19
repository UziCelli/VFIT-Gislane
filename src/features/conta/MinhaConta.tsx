import { useEffect, useState } from 'react'
import { FirebaseError } from 'firebase/app'
import { doc } from 'firebase/firestore'
import type { TotpSecret } from 'firebase/auth'
import { alterarEmail, ativarTotp, iniciarTotp, reautenticar, recuperarSenha, sair, sincronizarEmail, temTotp } from '../../lib/acoes'
import { chaveManual, codigoCompleto, limparCodigo, mensagemMfa } from '../../lib/mfa'
import { qrDataUrl } from '../../lib/qr'
import type { Usuario } from '../../lib/acesso'
import { db } from '../../lib/firebase'
import { useDoc } from '../../lib/hooks'
import { Aviso, Botao, Campo, Cartao, Msg, Pagina } from '../../ui'
import { IcCheck } from '../../icones'
import ChavesAvisos from './ChavesAvisos'
import ChaveEstimativaRm from './ChaveEstimativaRm'
import ChaveCargasLb from './ChaveCargasLb'
import SobreApp from './SobreApp'
import LinkConector from './LinkConector'
import { permissao } from '../aluno/AvisoNotificacoes'
import { AVISOS_COACH, AVISOS_VIDEO_COACH, inscreverAvisos } from '../../lib/push'
import { VIDEOS_PRIVADOS } from '../../lib/midias'

const SEM_INTERNET = 'Sem internet. Verifique sua conexão e tente de novo.'
const erros: Record<string, string> = {
  'auth/wrong-password': 'Senha atual incorreta',
  'auth/invalid-credential': 'Senha atual incorreta',
  'auth/email-already-in-use': 'Já existe uma conta com esse e-mail',
  'auth/invalid-email': 'E-mail inválido',
  'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos e tente de novo.',
  'auth/network-request-failed': SEM_INTERNET,
}
const mensagemErro = (e: unknown) =>
  (e instanceof FirebaseError && erros[e.code]) || 'Não deu para trocar o e-mail. Tente de novo.'

// Só coach: ativa o 2º fator (Google Authenticator) escaneando um QR code e confirmando com um código.
// Avisos que os alunos mandam ao coach. Valem para este aparelho.
function NotificacoesCoach() {
  const [p, setP] = useState(permissao)
  const pedir = async () => {
    try {
      await Notification.requestPermission()
    } catch {
      /* segue com o que o aparelho disser */
    }
    setP(permissao())
    void inscreverAvisos(true)
  }
  return (
    <Cartao className="space-y-2">
      <h2 className="font-semibold">Notificações</h2>
      {p === 'default' && (
        <Botao tipo="primario" className="w-full" onClick={pedir}>
          Ativar notificações neste aparelho
        </Botao>
      )}
      {p === 'granted' && <ChavesAvisos tipos={VIDEOS_PRIVADOS ? [...AVISOS_COACH, ...AVISOS_VIDEO_COACH] : AVISOS_COACH} coach />}
      {p == null && <p className="text-sm text-slate-400">Este aparelho não permite notificações. No iPhone, adicione o app à Tela de Início.</p>}
      {p === 'denied' && <p className="text-sm text-slate-400">Bloqueado no aparelho — libere nas configurações.</p>}
    </Cartao>
  )
}

function DuasEtapas() {
  const [ativa, setAtiva] = useState(temTotp)
  const [chave, setChave] = useState<{ secret: TotpSecret; uri: string } | null>(null)
  const [codigo, setCodigo] = useState('')
  const [senha, setSenha] = useState('')
  const [pedeSenha, setPedeSenha] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  // Tenta a ação; se o Firebase pedir login recente, pede a senha e tenta de novo.
  async function tentar(acao: () => Promise<void>) {
    setErro('')
    setOcupado(true)
    try {
      await acao()
    } catch (e) {
      const code = e instanceof FirebaseError ? e.code : undefined
      if (code === 'auth/requires-recent-login') {
        setPedeSenha(true)
        setErro('Por segurança, confirme sua senha para continuar.')
      } else setErro(mensagemMfa(code))
    } finally {
      setOcupado(false)
    }
  }

  const comecar = () => tentar(async () => setChave(await iniciarTotp()))
  const confirmar = () =>
    tentar(async () => {
      if (!chave) return
      await ativarTotp(chave.secret, codigo)
      setAtiva(true)
      setChave(null)
    })
  // Depois de reautenticar, a pessoa toca de novo em Ativar/Confirmar.
  const confirmarSenha = () =>
    tentar(async () => {
      await reautenticar(senha)
      setPedeSenha(false)
      setSenha('')
      setErro('Senha confirmada. Toque de novo para continuar.')
    })

  return (
    <Cartao className="space-y-3">
      <h2 className="font-semibold">Verificação em 2 etapas</h2>
      {ativa ? (
        <p className="text-sm text-emerald-400">Ativada <IcCheck className="inline size-4 align-[-2px]" /></p>
      ) : (
        <>
          <p className="text-sm text-slate-400">
            Além da senha, o login pede um código de 6 dígitos do app Google Authenticator.
          </p>
          {chave && !pedeSenha && (
            <div className="space-y-3">
              <p className="text-sm">Abra o Google Authenticator, toque em + e escaneie o QR code:</p>
              <img src={qrDataUrl(chave.uri)} alt="QR code para o Google Authenticator" className="mx-auto h-48 w-48 rounded bg-white p-2" />
              <p className="text-sm text-slate-400">
                Ou digite esta chave no app: <span className="break-all font-mono text-slate-200">{chaveManual(chave.secret.secretKey)}</span>
              </p>
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (codigoCompleto(codigo)) confirmar()
                }}
              >
                <Campo
                  rotulo="Código de 6 dígitos do Google Authenticator"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={codigo}
                  onChange={(e) => setCodigo(limparCodigo(e.target.value))}
                  required
                />
                <Botao tipo="primario" className="w-full" disabled={ocupado || !codigoCompleto(codigo)}>
                  {ocupado ? 'Confirmando…' : 'Confirmar e ativar'}
                </Botao>
              </form>
            </div>
          )}
          {pedeSenha && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                confirmarSenha()
              }}
            >
              <Campo rotulo="Senha atual" type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required />
              <Botao tipo="primario" className="w-full" disabled={ocupado}>
                Confirmar senha
              </Botao>
            </form>
          )}
          {!chave && !pedeSenha && (
            <Botao type="button" tipo="primario" className="w-full" disabled={ocupado} onClick={comecar}>
              {ocupado ? 'Gerando…' : 'Ativar'}
            </Botao>
          )}
        </>
      )}
      <Msg>{erro && <Aviso>{erro}</Aviso>}</Msg>
    </Cartao>
  )
}

// Só do coach (o aluno usa a ContaAluno). email = e-mail do perfil (usuarios/{uid}.email).
export default function MinhaConta({ uid, email, abrirTutorial }: { uid: string; email: string; abrirTutorial: () => void }) {
  const [novo, setNovo] = useState('')
  const [senha, setSenha] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const [ok, setOk] = useState('')
  const [enviandoSenha, setEnviandoSenha] = useState(false)
  const [saindo, setSaindo] = useState(false)
  const { dados: perfil, carregando } = useDoc<Usuario>(doc(db, 'usuarios', uid))

  // Depois de confirmar o link e entrar de novo, o perfil alcança o e-mail do login.
  useEffect(() => sincronizarEmail(uid, email), [uid, email])

  async function trocarEmail() {
    setErro('')
    setOk('')
    setEnviando(true)
    try {
      const destino = novo.trim()
      await alterarEmail(senha, destino)
      setOk(
        `Enviamos um link para ${destino}. Abra seu e-mail (confira o spam) e clique no link para confirmar. Depois, entre de novo com o e-mail novo.`,
      )
      setNovo('')
      setSenha('')
    } catch (e) {
      setErro(mensagemErro(e))
    } finally {
      setEnviando(false)
    }
  }

  async function trocarSenha() {
    setErro('')
    setOk('')
    setEnviandoSenha(true)
    try {
      await recuperarSenha(email)
      setOk(`Enviamos um link para ${email} para criar uma senha nova (confira o spam).`)
    } catch (e) {
      setErro(e instanceof FirebaseError && e.code === 'auth/network-request-failed' ? SEM_INTERNET : mensagemErro(e))
    } finally {
      setEnviandoSenha(false)
    }
  }

  function sairAgora() {
    setSaindo(true)
    sair().catch(() => setSaindo(false))
  }

  return (
    <Pagina titulo="Minha conta">
      <div className="mx-auto max-w-md space-y-4">
        <Cartao>
          <p className="text-sm text-slate-400">E-mail atual</p>
          <p className="break-all font-semibold">{email}</p>
        </Cartao>
        <Cartao>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              trocarEmail()
            }}
          >
            <h2 className="font-semibold">Trocar e-mail</h2>
            <Campo rotulo="Novo e-mail" type="email" autoComplete="email" value={novo} onChange={(e) => setNovo(e.target.value)} required />
            <Campo
              rotulo="Senha atual"
              type="password"
              autoComplete="current-password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              required
            />
            <Botao tipo="primario" className="w-full" disabled={enviando}>
              {enviando ? 'Enviando…' : 'Trocar e-mail'}
            </Botao>
          </form>
        </Cartao>
        {perfil?.papel === 'coach' && !carregando && (
          <Cartao>
            <ChaveEstimativaRm uid={uid} ligada={perfil.estimativaRm === true} falhou={() => setErro('Não deu para salvar. Tente de novo.')} />
            <div className="mt-4 border-t border-slate-800 pt-4">
              <ChaveCargasLb uid={uid} ligada={perfil.cargasEmLb === true} falhou={() => setErro('Não deu para salvar. Tente de novo.')} />
            </div>
          </Cartao>
        )}
        {perfil?.papel === 'coach' && !carregando && <NotificacoesCoach />}
        {perfil?.papel === 'coach' && !carregando && <DuasEtapas />}
        {perfil?.papel === 'coach' && !carregando && <LinkConector />}
        {perfil?.papel === 'coach' && !carregando && (
          <a href="#/uso-telas" className="flex min-h-11 items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 hover:border-slate-700">
            <span>
              <span className="block font-semibold">Uso das telas</span>
              <span className="block text-sm text-slate-400">Quais você mais e menos abre</span>
            </span>
            <span aria-hidden className="text-slate-400">›</span>
          </a>
        )}
        <Cartao>
          <SobreApp papel="coach" />
        </Cartao>
        <Msg>{erro && <Aviso>{erro}</Aviso>}</Msg>
        <Msg>{ok && <Aviso>{ok}</Aviso>}</Msg>
        <Botao type="button" className="w-full" onClick={abrirTutorial}>Como usar</Botao>
        <Botao type="button" className="w-full" disabled={enviandoSenha} onClick={trocarSenha}>
          {enviandoSenha ? 'Enviando…' : 'Trocar senha'}
        </Botao>
        <Botao type="button" className="w-full lg:hidden" disabled={saindo} onClick={sairAgora}>
          {saindo ? 'Saindo…' : 'Sair'}
        </Botao>
        <a href="/privacidade" className="block text-center text-sm text-slate-400 underline hover:text-slate-200">Política de Privacidade</a>
      </div>
    </Pagina>
  )
}
