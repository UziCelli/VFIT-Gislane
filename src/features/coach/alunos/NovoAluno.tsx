import { m } from 'motion/react'
import { agil } from '../../../movimento'
import { useRef, useState } from 'react'
import { rotuloAcademia, type Academia } from '../../../lib/academias'
import { criarAlunoComApp, criarAlunoPresencial } from '../../../lib/acoes'
import { registrarErro } from '../../../lib/log'
import { hojeMaisDias } from '../../../lib/acesso'
import { ir } from '../../../rota'
import { Aviso, Botao, Campo, campoBase, Cartao, flash, Msg, Pagina, Painel } from '../../../ui'
import { BotaoVoltar } from '../../../voltar'
import FormAcademia from '../../catalogo/FormAcademia'
import { useAcademias } from '../../catalogo/useAcademias'

export default function NovoAluno() {
  const [app, setApp] = useState(true)
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [pagoAte, setPagoAte] = useState(hojeMaisDias(30))
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  const criando = useRef(false)
  const academias = useAcademias()
  const [academiaId, setAcademiaId] = useState('')
  const [criada, setCriada] = useState<Academia | null>(null) // aparece no seletor antes de a lista atualizar
  const [novaAcademia, setNovaAcademia] = useState(false)
  const [criandoAcademia, setCriandoAcademia] = useState(false) // não cadastra o aluno no meio da gravação
  const todas = [...academias.lista, ...(criada && !academias.lista.some((x) => x.id === criada.id) ? [criada] : [])]

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (criandoAcademia) return
    setErro('')
    if (!app) {
      if (criando.current) return
      criando.current = true
      const { id, gravado } = criarAlunoPresencial({ nome: nome.trim(), academiaId: academiaId || undefined })
      ir('/aluno/' + id)
      gravado.catch((e) => {
        registrarErro('gravacao', `novo aluno: ${e?.code ?? e}`, e)
        alert('Não foi possível salvar o aluno. Tente de novo.')
        criando.current = false
      })
      return
    }
    setEnviando(true)
    try {
      const uid = await criarAlunoComApp({ nome: nome.trim(), email: email.trim(), pagoAte, academiaId: academiaId || undefined })
      flash.texto = 'Conta criada. O aluno recebeu um e-mail para criar a senha.'
      ir('/aluno/' + uid)
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Não foi possível criar a conta.')
      setEnviando(false)
    }
  }

  const aba = (ativo: boolean) => `relative flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${ativo ? 'text-white' : ''}`
  const pilula = <m.span layoutId="novo-aba" className="pointer-events-none absolute inset-0 z-0 rounded-lg bg-marca-500" transition={agil} />
  return (
    <Pagina titulo="Novo aluno" voltar={<BotaoVoltar para="/alunos" />}>
      <Cartao className="max-w-md">
        <form onSubmit={enviar} className="space-y-3">
          <div className="flex gap-1 rounded-xl bg-slate-800 p-1">
            <button type="button" className={aba(app)} onClick={() => setApp(true)}>
              {app && pilula}
              <span className="relative z-10">Usa o app</span>
            </button>
            <button type="button" className={aba(!app)} onClick={() => setApp(false)}>
              {!app && pilula}
              <span className="relative z-10">Presencial (sem app)</span>
            </button>
          </div>
          <Campo rotulo="Nome" required value={nome} onChange={(e) => setNome(e.target.value)} />
          <Painel aberto={app} className="-mx-1 px-1">
            <div className="space-y-3">
              <Campo rotulo="E-mail" type="email" required={app} value={email} onChange={(e) => setEmail(e.target.value)} />
              <Campo rotulo="Pago até" type="date" required={app} value={pagoAte} onChange={(e) => setPagoAte(e.target.value)} />
            </div>
          </Painel>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-slate-400">Academia (opcional)</span>
            <select aria-label="Academia" value={academiaId} onChange={(e) => setAcademiaId(e.target.value)} className={`${campoBase} min-h-11 px-2 outline-none focus:border-marca-500`}>
              <option value="">Sem academia</option>
              {todas.filter((x) => !x.arquivada).map((x) => <option key={x.id} value={x.id}>{rotuloAcademia(x)}</option>)}
            </select>
          </label>
          {academias.erro && <p className="text-xs text-red-300">Não foi possível carregar as academias. Dá para cadastrar o aluno sem elas.</p>}
          {novaAcademia ? (
            <FormAcademia existentes={todas} confirmado={!academias.carregando && !academias.cache && !academias.erro} onSalvo={(x) => (setCriada(x), setAcademiaId(x.id), setNovaAcademia(false), setErro(''))} onCancelar={() => setNovaAcademia(false)} onOcupado={setCriandoAcademia} />
          ) : (
            <button type="button" onClick={() => setNovaAcademia(true)} className="min-h-11 text-sm font-semibold text-marca-500">+ Nova academia</button>
          )}
          <Msg>{erro && <Aviso>{erro}</Aviso>}</Msg>
          <Botao tipo="primario" type="submit" className="w-full" disabled={enviando || criandoAcademia} carregando={enviando}>
            {enviando ? 'Criando…' : 'Cadastrar'}
          </Botao>
        </form>
      </Cartao>
    </Pagina>
  )
}
