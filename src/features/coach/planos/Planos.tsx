import { collection, query, where } from 'firebase/firestore'
import { useMemo, useState } from 'react'
import type { Usuario } from '../../../lib/acesso'
import { ativarPlano, criarPlano, editarPlano } from '../../../lib/acoes'
import { db } from '../../../lib/firebase'
import { TEXTO_SEM_INTERNET, useLista, useSemInternet } from '../../../lib/hooks'
import { registrarErro } from '../../../lib/log'
import { problemaPlano, resumoPlano, rotuloTipo, temAulas, TIPOS, type DadosPlano, type PlanoComId, type TipoPlano } from '../../../lib/planos'
import { usePlanos } from '../../../lib/usePlanos'
import { BotaoVoltar } from '../../../voltar'
import { Aviso, Botao, Campo, Cartao, Pagina } from '../../../ui'
import { reais } from '../../aluno/PagarPix'

const GRAVAR = 'Não deu para gravar. Tente de novo.'

// Tela Planos (fase 2): planos dos alunos presenciais que usam o app. A cobrança segue pelo Pix (mensalidade do perfil).
export default function Planos() {
  const planos = usePlanos()
  const alunos = useLista<Usuario>(useMemo(() => query(collection(db, 'usuarios'), where('papel', '==', 'aluno')), []))
  const semInternet = useSemInternet()
  const [criando, setCriando] = useState(false)
  const [editando, setEditando] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const falha = (e: unknown) => {
    registrarErro('gravacao', `plano: ${(e as { code?: string })?.code ?? e}`, e)
    setErro(GRAVAR)
  }
  // Alunos com este plano (não conta arquivado: já saiu da carteira).
  const usam = (id: string) => alunos.dados.filter((a) => a.planoId === id && a.status !== 'arquivado')
  const carregando = planos.carregando || alunos.carregando

  return (
    <Pagina titulo="Planos" voltar={<BotaoVoltar para="/alunos" />} acoes={!criando && <Botao tipo="primario" onClick={() => { setCriando(true); setEditando(null) }}>Novo plano</Botao>}>
      {erro && <div className="mb-4"><Aviso>{erro}</Aviso></div>}
      {criando && (
        <div className="mb-4">
          <FormPlano
            rotuloSalvar="Criar plano"
            onCancelar={() => setCriando(false)}
            onSalvar={(d) => {
              setErro('')
              criarPlano(d).catch(falha)
              setCriando(false)
            }}
          />
        </div>
      )}
      {carregando && planos.dados.length === 0 ? (
        <p className="text-slate-400">Carregando…</p>
      ) : planos.dados.length === 0 && !criando ? (
        <Cartao className="text-slate-400">{semInternet ? TEXTO_SEM_INTERNET : 'Nenhum plano ainda. Toque em Novo plano para criar o primeiro.'}</Cartao>
      ) : (
        <ul className="space-y-3">
          {planos.dados.map((p) => (
            <li key={p.id}>
              {editando === p.id ? (
                <FormPlano
                  plano={p}
                  nAlunos={usam(p.id).length}
                  rotuloSalvar="Salvar"
                  onCancelar={() => setEditando(null)}
                  onSalvar={(d, atualizar) => {
                    setErro('')
                    editarPlano(p.id, d, atualizar ? usam(p.id).map((a) => a.id) : []).catch(falha)
                    setEditando(null)
                  }}
                />
              ) : (
                <CartaoPlano p={p} n={usam(p.id).length} onEditar={() => { setEditando(p.id); setCriando(false) }} onAtivo={() => { setErro(''); ativarPlano(p.id, !p.ativo).catch(falha) }} />
              )}
            </li>
          ))}
        </ul>
      )}
    </Pagina>
  )
}

function CartaoPlano({ p, n, onEditar, onAtivo }: { p: PlanoComId; n: number; onEditar: () => void; onAtivo: () => void }) {
  return (
    <Cartao className={`space-y-2 ${p.ativo ? '' : 'opacity-70'}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-bold">{p.nome}</p>
          <p className="text-sm">{reais(p.valor)}{p.tipo === 'pacote' ? ' o pacote' : '/mês'}</p>
          <p className="text-xs text-slate-400">{rotuloTipo(p.tipo)}</p>
        </div>
        {!p.ativo && <span className="rounded-full bg-slate-700 px-2 py-1 text-xs font-semibold text-slate-300">Desativado</span>}
      </div>
      <p className="text-sm text-slate-300">{resumoPlano(p)}</p>
      <p className="text-xs text-slate-400">{n === 0 ? 'Nenhum aluno usa' : n === 1 ? '1 aluno usa' : `${n} alunos usam`}</p>
      <div className="flex flex-wrap gap-2">
        <Botao onClick={onEditar}>Editar</Botao>
        <Botao tipo={p.ativo ? 'alerta' : 'primario'} onClick={onAtivo}>{p.ativo ? 'Desativar' : 'Reativar'}</Botao>
      </div>
      {!p.ativo && n > 0 && <p className="text-xs text-slate-400">Quem já usa continua com o plano; ele só some da lista para novos alunos.</p>}
    </Cartao>
  )
}

const num = (v: string) => (v.trim() === '' ? NaN : Number(v.replace(',', '.')))

function FormPlano({ plano, nAlunos = 0, rotuloSalvar, onSalvar, onCancelar }: {
  plano?: PlanoComId
  nAlunos?: number
  rotuloSalvar: string
  onSalvar: (d: DadosPlano, atualizarMensalidades: boolean) => void
  onCancelar: () => void
}) {
  const [tipo, setTipo] = useState<TipoPlano>(plano?.tipo ?? 'mensal')
  const [nome, setNome] = useState(plano?.nome ?? '')
  const [valor, setValor] = useState(plano ? String(plano.valor) : '')
  const [aulas, setAulas] = useState(plano && temAulas(plano.tipo) ? String(plano.aulasSemana) : '2')
  const [remarc, setRemarc] = useState(plano && temAulas(plano.tipo) ? String(plano.remarcacoesSemana) : '1')
  const [pacote, setPacote] = useState(plano?.aulasPacote ? String(plano.aulasPacote) : '10')
  const [avali, setAvali] = useState<string | null>(plano && plano.tipo !== 'online' ? String(plano.avaliacoesMes) : null)
  const [atualizar, setAtualizar] = useState(false) // desmarcada por padrão
  // Editar não troca o tipo de um plano com alunos (um aluno de pacote ficaria sem pacoteInicio).
  const tipoFixo = !!plano && nAlunos > 0
  const avaliPadrao = tipo === 'hibrida' ? '1' : '0'
  const dados: DadosPlano = {
    nome,
    valor: num(valor),
    tipo,
    aulasSemana: temAulas(tipo) ? num(aulas) : undefined,
    remarcacoesSemana: temAulas(tipo) ? num(remarc) : undefined,
    aulasPacote: tipo === 'pacote' ? num(pacote) : undefined,
    avaliacoesMes: tipo === 'online' ? undefined : num(avali ?? avaliPadrao),
  }
  const problema = problemaPlano(dados)
  const mudouValor = !!plano && dados.valor !== plano.valor
  return (
    <Cartao>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (!problema) onSalvar({ ...dados, nome: nome.trim() }, mudouValor && atualizar)
        }}
      >
        <h2 className="text-base font-bold">{plano ? 'Editar plano' : 'Novo plano'}</h2>
        {tipoFixo ? (
          <p className="text-sm text-slate-300">Tipo: <span className="font-semibold">{rotuloTipo(tipo)}</span> (não muda enquanto há alunos no plano)</p>
        ) : (
          <div role="radiogroup" aria-label="Tipo do plano" className="grid grid-cols-2 gap-2">
            {TIPOS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={tipo === t.id}
                onClick={() => setTipo(t.id)}
                className={`min-h-14 rounded-2xl border px-3 py-2 text-left text-sm font-semibold ${tipo === t.id ? 'border-marca-500 bg-marca-950/60 text-white' : 'border-slate-700 text-slate-300'}`}
              >
                {t.nome}
              </button>
            ))}
          </div>
        )}
        <p className="text-xs text-slate-400">{TIPOS.find((t) => t.id === tipo)!.ajuda}</p>
        <Campo rotulo="Nome" maxLength={40} value={nome} onChange={(e) => setNome(e.target.value)} />
        <Campo rotulo={tipo === 'pacote' ? 'Valor do pacote (R$)' : 'Valor por mês (R$)'} type="number" inputMode="decimal" min={0} step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} />
        {tipo === 'pacote' && <Campo rotulo="Aulas no pacote" type="number" inputMode="numeric" min={1} max={200} step={1} value={pacote} onChange={(e) => setPacote(e.target.value)} />}
        {temAulas(tipo) && (
          <div className="grid grid-cols-2 gap-3">
            <Campo rotulo="Aulas por semana" type="number" inputMode="numeric" min={1} max={7} step={1} value={aulas} onChange={(e) => setAulas(e.target.value)} />
            <Campo rotulo="Remarcações por semana" type="number" inputMode="numeric" min={0} max={2} step={1} value={remarc} onChange={(e) => setRemarc(e.target.value)} />
          </div>
        )}
        {tipo !== 'online' && (
          <Campo rotulo="Avaliações físicas por mês" type="number" inputMode="numeric" min={0} max={4} step={1} value={avali ?? avaliPadrao} onChange={(e) => setAvali(e.target.value)} />
        )}
        {mudouValor && nAlunos > 0 && (
          <label className="flex min-h-11 items-start gap-2 text-sm">
            <input type="checkbox" checked={atualizar} onChange={(e) => setAtualizar(e.target.checked)} className="mt-1 size-4" />
            <span>Atualizar a mensalidade dos {nAlunos} alunos deste plano</span>
          </label>
        )}
        {problema && nome !== '' && <p className="text-sm text-amber-300">{problema}</p>}
        <div className="flex flex-wrap gap-2">
          <Botao tipo="primario" disabled={!!problema}>{rotuloSalvar}</Botao>
          <Botao type="button" onClick={onCancelar}>Cancelar</Botao>
        </div>
      </form>
    </Cartao>
  )
}
