import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { aceitouPrivacidade, senhaJaConferida } from './lib/privacidade'
import { estadoSenha, EVENTO_SENHA } from './lib/senha'
import { CARENCIA_DIAS, liberado, type Usuario } from './lib/acesso'
import { doc, getDocFromServer } from 'firebase/firestore'
import { auth, db } from './lib/firebase'
import { pedirAcesso, temTotp } from './lib/acoes'
import { CaixaAceite } from './features/privacidade/Politica'
import { useUsuarioAtual } from './lib/hooks'
import { etapaCarregando, telaPronta } from './lib/log'
import { useInatividade } from './lib/inatividade'
import { emLinkCadastro } from './lib/cadastro'
import { tela as preguicosa, usePronta, type Baixavel } from './lib/telas'
import { Abertura, Aviso, Botao, Centro, Tela } from './ui'
import { PuxarRecarregar } from './PuxarRecarregar'
import { useSair } from './features/auth/BotaoSair'
import Politica from './features/privacidade/Politica'
import PagarPix, { PIX } from './features/aluno/PagarPix'
import DemoVencida from './features/demo/DemoVencida'

// Cada parte baixa só quando abre: o aluno nunca baixa o painel do coach (e vice-versa).
// Até a parte chegar, segue a mesma tela de abertura (sem tela em branco nem piscar).
const Coach = preguicosa(() => import('./features/coach/PainelCoach').then((m) => m.default))
const AlunoApp = preguicosa(() => import('./features/aluno/AlunoApp').then((m) => m.default))
const Entrar = preguicosa(() => import('./features/auth/Entrar').then((m) => m.default))
const SenhaSegura = preguicosa(() => import('./features/auth/SenhaSegura').then((m) => m.default))
const Aceite = preguicosa(() => import('./features/privacidade/Aceite').then((m) => m.default))
const Instalar = preguicosa(() => import('./features/instalar/Instalar').then((m) => m.default))
const AcaoEmail = preguicosa(() => import('./features/auth/AcaoEmail').then((m) => m.default))

// Papel da última conta deste aparelho: já começa a baixar a parte certa enquanto o login e o perfil carregam.
const PAPEL = 'forca-papel'
try {
  const papel = localStorage.getItem(PAPEL)
  if (papel) void (papel === 'coach' ? Coach : AlunoApp).baixar()
} catch {
  // sem armazenamento: baixa quando o perfil chegar
}

// /instalar, /privacidade e /acao (links dos e-mails do Firebase) são públicas (link enviado pelo WhatsApp): não depende de login.
export default function App() {
  if (location.pathname === '/acao') return <Tela chave="acao"><Suspense fallback={<Abertura />}><AcaoEmail /></Suspense></Tela>
  if (location.pathname === '/privacidade') return <Tela chave="privacidade"><Politica /></Tela>
  return location.pathname === '/instalar' ? <Tela chave="instalar"><Suspense fallback={<Abertura />}><Instalar /></Suspense></Tela> : <Principal />
}

function Principal() {
  const { user, perfil, carregando } = useUsuarioAtual()
  const [adiouSenha, setAdiouSenha] = useState(false) // sem internet na tela da senha: vale até fechar o app
  const [, senhaMudou] = useState(0) // login e tela da senha gravam no aparelho (lembrarSenha): só re-renderiza
  useEffect(() => {
    const f = () => senhaMudou((n) => n + 1)
    addEventListener(EVENTO_SENHA, f)
    return () => removeEventListener(EVENTO_SENHA, f)
  }, [])
  // Senha: fraca no login deste aparelho, ou nunca conferida (sessão antiga, aceite de antes de 2026-11-09). Só uma vez.
  // O Firebase avisa do login antes de `entrar()` gravar o resultado: `key` remonta a tela quando ele chega.
  const senha = user ? estadoSenha(user.uid) : null
  const precisaSenha = !!perfil && !adiouSenha && (senha === 'fraca' || (senha !== 'ok' && !senhaJaConferida(perfil)))
  let estagio = 'app'
  let tela: ReactNode
  let parte: Baixavel | null = null // parte do app que esta tela precisa já baixada
  // Mesma <Abertura> nos dois casos (só muda o texto/filhos): trocar de componente remontaria e reiniciaria logo, barra e texto.
  if (carregando) [estagio, tela] = ['abertura', <Abertura />]
  else if (!user) [estagio, tela, parte] = ['entrar', <Entrar />, Entrar]
  else if (!perfil) [estagio, tela] = ['abertura', <Abertura texto="Preparando sua conta…"><PerfilDemora /></Abertura>]
  else if (perfil.papel === 'coach') [tela, parte] = [<Coach uid={user.uid} email={perfil.email} nome={perfil.nome} />, Coach]
  else if (!liberado(perfil, new Date())) [estagio, tela] = ['sem-acesso', <SemAcesso uid={user.uid} perfil={perfil} />]
  else if (precisaSenha)
    [estagio, tela, parte] = ['senha', <SenhaSegura key={senha ?? '?'} uid={user.uid} fraca={senha === 'fraca'} adiar={perfil.privacidadeVersao ? () => setAdiouSenha(true) : undefined} />, SenhaSegura]
  // Adiou a senha (sem internet): também não aceita agora, senão a versão nova marcaria a senha como conferida.
  else if (!aceitouPrivacidade(perfil) && !adiouSenha) [estagio, tela, parte] = ['privacidade', <Aceite uid={user.uid} atualizou={!!perfil.privacidadeVersao} />, Aceite]
  else [tela, parte] = [<AlunoApp uid={user.uid} perfil={perfil} />, AlunoApp]
  // A parte ainda baixando: continua na abertura (mesma chave, nada remonta) e monta a tela quando chegar.
  const pronta = usePronta(parte)
  if (!pronta) [estagio, tela] = ['abertura', <Abertura />]
  const papel = perfil?.papel
  useEffect(() => {
    try {
      if (papel) localStorage.setItem(PAPEL, papel === 'coach' ? 'coach' : 'aluno')
    } catch {
      // sem armazenamento: só não pré-carrega na próxima abertura
    }
  }, [papel])
  // Cadastro pelo QR Code concluído (ou aluno já logado que abriu o link): tira /cadastro do endereço.
  useEffect(() => {
    if (user && emLinkCadastro()) history.replaceState(history.state, '', '/' + location.hash)
  }, [user])
  useEffect(() => {
    if (estagio === 'abertura') etapaCarregando(carregando && !user ? 'auth' : !pronta ? 'tela' : 'perfil')
    else telaPronta()
  }, [estagio, carregando, user, pronta])
  // Aluno aberto além da tolerância: força nova avaliação em pagoAte + 7 dias, senão ele ainda vê o treino e o servidor recusa as gravações.
  // Lead em demo: reavalia no demoAte (sem tolerância).
  const venceEm = perfil?.papel === 'coach' ? 0 : perfil?.status === 'demo' ? (perfil.demoAte?.toMillis() ?? 0) : !perfil?.pagoAte ? 0 : perfil.pagoAte.toMillis() + CARENCIA_DIAS * 86400_000
  const [tique, atualizar] = useState(0)
  useEffect(() => {
    const falta = venceEm - Date.now()
    if (falta <= 0) return
    const t = setTimeout(() => atualizar((n) => n + 1), Math.min(falta, 2 ** 31 - 1))
    return () => clearTimeout(t)
  }, [venceEm, tique])
  return (
    <>
      <PuxarRecarregar />
      {user && perfil && <Vigia papel={perfil.papel === 'coach' ? 'coach' : 'aluno'} />}
      <Tela chave={estagio}>{tela}</Tela>
    </>
  )
}

// Perfil que não chega: depois de 10 s confere no servidor. Existe: segue esperando.
// Não existe: deixa pedir acesso. Erro (offline/negado): oferece tentar de novo ou sair.
function PerfilDemora() {
  const [saindo, sairAgora] = useSair()
  const [demora, setDemora] = useState(false)
  const [estado, setEstado] = useState<'conferindo' | 'existe' | 'falta' | 'erro'>('conferindo')
  const [tentativa, setTentativa] = useState(0)
  const [nome, setNome] = useState(auth.currentUser?.displayName?.slice(0, 80) ?? '')
  const [aceito, setAceito] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDemora(true), 10_000)
    return () => clearTimeout(t)
  }, [])
  useEffect(() => {
    const u = auth.currentUser
    if (!demora || !u) return
    setEstado('conferindo')
    getDocFromServer(doc(db, 'usuarios', u.uid)).then((d) => setEstado(d.exists() ? 'existe' : 'falta'), () => setEstado('erro'))
  }, [demora, tentativa])
  const pode = estado === 'falta' && !!auth.currentUser?.email && !temTotp()
  function pedir() {
    setErro('')
    setEnviando(true)
    pedirAcesso(nome.trim()).catch((e) => {
      setEnviando(false)
      setErro(
        e?.message === 'ja-existe' ? 'Sua conta já existe. Feche e abra o app.'
        : e?.code === 'unavailable' || e?.code === 'failed-precondition' || e?.code === 'aborted' || !navigator.onLine ? 'Sem internet. Conecte-se e tente de novo.'
        : 'Não deu para pedir acesso. Fale com seu coach.',
      )
    })
  }
  return (
    <>
      {demora && (
        <div className="max-w-xs space-y-3 text-center text-sm text-slate-300">
          {pode ? (
            <>
              <p>Não encontramos seu cadastro. Peça acesso ao seu coach.</p>
              <input
                aria-label="Seu nome"
                placeholder="Seu nome"
                maxLength={80}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className="h-14 w-full rounded-2xl bg-white/10 px-4 text-base text-white"
              />
              <CaixaAceite marcada={aceito} onChange={setAceito} />
              {erro && <Aviso>{erro}</Aviso>}
              <Botao disabled={enviando || !aceito || !nome.trim()} onClick={pedir}>{enviando ? 'Enviando…' : 'Pedir acesso'}</Botao>
            </>
          ) : (
            <p>Não conseguimos abrir sua conta. Confira a internet ou fale com seu coach.</p>
          )}
          {estado === 'erro' && <Botao onClick={() => setTentativa((n) => n + 1)}>Tentar de novo</Botao>}
          <Botao disabled={saindo} onClick={sairAgora}>{saindo ? 'Saindo…' : 'Sair'}</Botao>
        </div>
      )}
    </>
  )
}

// Desconecta por inatividade; avisa se há cargas esperando internet.
function Vigia({ papel }: { papel: 'coach' | 'aluno' }) {
  const aviso = useInatividade(papel)
  return aviso ? (
    <div role="alert" className="fixed inset-x-0 top-0 z-50 bg-amber-950 px-4 pb-2 pt-topo text-center text-sm text-amber-200">
      Conecte-se à internet para salvar suas cargas antes de sair.
    </div>
  ) : null
}

function SemAcesso({ uid, perfil }: { uid: string; perfil: Usuario }) {
  const [saindo, sairAgora] = useSair()
  if (perfil.status === 'demo') return <DemoVencida /> // liberado() só falha no lead quando os 30 dias acabaram
  const aguardando = perfil.status === 'aguardando'
  const vencido = perfil.status === 'ativo' && !!PIX
  return (
    <Centro>
      <h1 className="text-2xl font-bold">{aguardando ? 'Cadastro recebido!' : 'Acesso pausado'}</h1>
      <p className="text-slate-400">
        {aguardando
          ? 'Seu coach vai liberar seu acesso em breve.'
          : perfil.status === 'ativo'
            ? 'Seu acesso está pausado: a mensalidade venceu há mais de 7 dias.'
            : 'Seu acesso está pausado. Fale com seu coach para reativar.'}
      </p>
      {vencido && <PagarPix uid={uid} perfil={perfil} />}
      <Botao disabled={saindo} onClick={sairAgora}>{saindo ? 'Saindo…' : 'Sair'}</Botao>
    </Centro>
  )
}
