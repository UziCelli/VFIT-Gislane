import { collection, query, where } from 'firebase/firestore'
import { useMemo, useState } from 'react'
import type { Usuario } from '../../../lib/acesso'
import { definirAcademiaPrincipal, desvincularAcademia, salvarMeso, vincularAcademia } from '../../../lib/acoes'
import { juntarResumos, LIMITES_ACADEMIA, planoDeMaquinas, rotuloAcademia, vinculosAluno, type Academia } from '../../../lib/academias'
import { docParaMesoSeguro, mesoDocUsavel, type MesoSalvo } from '../../../lib/conversores'
import { db } from '../../../lib/firebase'
import { useLista } from '../../../lib/hooks'
import { Botao, campoBase, Folha } from '../../../ui'
import { dataSP, mesoAtual } from '../../aluno/mesoAtual'
import FormAcademia from '../../catalogo/FormAcademia'
import { useAcademias } from '../../catalogo/useAcademias'
import { useMaquinas } from '../../catalogo/useMaquinas'

type Aluno = Usuario & { id: string }

// Folha "Aplicar academia": mostra o que muda nas máquinas do treino atual e dos próximos (planoDeMaquinas) e, com 2+
// máquinas servindo ao mesmo exercício, pede a escolha (vale para todos os treinos do aluno com esse exercício).
function AplicarAcademia({ a, academia, onFechar, onErro }: { a: Aluno; academia: Academia; onFechar: () => void; onErro: () => void }) {
  const mesos = useLista<MesoSalvo>(useMemo(() => query(collection(db, 'mesos'), where('alunoId', '==', a.id)), [a.id]))
  const maquinas = useMaquinas()
  const [escolhas, setEscolhas] = useState<Record<string, string>>({})
  const carregando = mesos.carregando || maquinas.carregando
  // Erro de leitura devolve lista vazia: sem esta trava, "nenhuma máquina na academia" removeria as associações do treino.
  const falhou = !!(mesos.erro || maquinas.erro)
  const alvos = useMemo(() => {
    const hoje = new Date()
    const atual = mesoAtual(mesos.dados, hoje)?.doc
    const futuros = mesos.dados.filter((d) => mesoDocUsavel(d) && d.inicio.slice(0, 10) > dataSP(hoje))
    return [...new Map([...(atual ? [atual] : []), ...futuros].map((d) => [d.id, d])).values()]
  }, [mesos.dados])
  const itens = useMemo(
    () => (falhou ? [] : alvos).map((d) => {
      const original = docParaMesoSeguro(d)!
      return { d, original, r: planoDeMaquinas(original, academia.id, maquinas.lista, escolhas) }
    }),
    [alvos, falhou, academia.id, maquinas.lista, escolhas],
  )
  const resumo = juntarResumos(itens.map((i) => i.r))
  // Exercícios com 2+ opções vêm do plano sem escolhas: continuam na lista (com a escolha atual e "Sem máquina") depois de escolher.
  const pendentes = useMemo(
    () => juntarResumos((falhou ? [] : alvos).map((d) => planoDeMaquinas(docParaMesoSeguro(d)!, academia.id, maquinas.lista))).escolher,
    [alvos, falhou, academia.id, maquinas.lista],
  )
  const idsPendentes = new Set(pendentes.map((x) => x.exercicioId))
  const associadas = resumo.associadas.filter((x) => !idsPendentes.has(x.exercicioId))
  const semConfirmar = mesos.cache || maquinas.cache

  const gravarPrincipal = () => definirAcademiaPrincipal(a.id, academia.id, a.academiaId).catch(onErro)
  const aplicar = () => {
    gravarPrincipal()
    for (const { d, original, r } of itens) {
      if (JSON.stringify(r.meso) !== JSON.stringify(original)) salvarMeso(d.id, a.id, d.nome, r.meso).gravado.catch(onErro)
    }
    onFechar()
  }

  return (
    <Folha titulo={`Aplicar ${rotuloAcademia(academia)}`} onFechar={onFechar}>
      {falhou ? (
        <p className="text-sm text-red-300">Não foi possível carregar máquinas/treinos. Tente de novo.</p>
      ) : carregando ? (
        <p className="text-sm text-slate-400">Carregando…</p>
      ) : (
        <>
          <p className="text-xs text-slate-400">
            {itens.length ? `Vale para o treino atual e os próximos (${itens.length}).` : 'Este aluno ainda não tem treino: só a academia é salva.'}
          </p>
          {associadas.length > 0 && (
            <div>
              <p className="text-sm font-semibold">Máquinas associadas · {associadas.length}</p>
              <ul className="mt-1 space-y-0.5 text-xs text-slate-400">
                {associadas.map((x) => <li key={x.exercicioId}>{x.exercicio} · {x.maquina}</li>)}
              </ul>
            </div>
          )}
          {pendentes.length > 0 && (
            <div>
              <p className="text-sm font-semibold">Escolha a máquina</p>
              <div className="mt-1 space-y-2">
                {pendentes.map((x) => (
                  <label key={x.exercicioId} className="flex flex-col gap-1 text-xs text-slate-400">
                    {x.exercicio}
                    <select
                      aria-label={`Máquina de ${x.exercicio}`}
                      value={escolhas[x.exercicioId] ?? ''}
                      onChange={(e) => setEscolhas((v) => ({ ...v, [x.exercicioId]: e.target.value }))}
                      className={`${campoBase} min-h-11 px-2 text-sm outline-none focus:border-marca-500`}
                    >
                      <option value="">Sem máquina</option>
                      {x.opcoes.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            </div>
          )}
          {resumo.semMaquina.length > 0 && (
            <div>
              <p className="text-sm font-semibold">Sem máquina nesta academia</p>
              <p className="mt-1 text-xs text-slate-400">{resumo.semMaquina.join(' · ')}</p>
            </div>
          )}
          {itens.length > 0 && !associadas.length && !pendentes.length && !resumo.semMaquina.length && (
            <p className="text-sm text-slate-400">Nada muda nas máquinas.</p>
          )}
          {maquinas.lista.some((m) => !m.academiaId) && (
            <p className="text-xs text-slate-400">Há máquinas sem academia. Use "Criar academias a partir dos locais" em Máquinas para associar todas.</p>
          )}
          {semConfirmar && <p className="text-xs text-amber-300">Sem internet. Conecte-se para aplicar ao treino.</p>}
        </>
      )}
      <div className="flex gap-2">
        <Botao tipo="primario" onClick={aplicar} disabled={carregando || falhou || semConfirmar}>Aplicar</Botao>
        <Botao tipo="fantasma" onClick={() => (gravarPrincipal(), onFechar())}>Só salvar vínculo</Botao>
      </div>
    </Folha>
  )
}

// Academias do aluno: várias vinculadas e uma principal opcional. Vincular só grava o vínculo; marcar a principal abre
// a folha que separa "Só salvar vínculo" de "Aplicar" às máquinas dos treinos. Os botões usam os ids do perfil, nunca a
// lista lida, e somem se a leitura das academias falhar: nada é desfeito por engano.
export default function AcademiasDoAluno({ a, onErro }: { a: Aluno; onErro: () => void }) {
  const academias = useAcademias()
  const [principal, setPrincipal] = useState<Academia | null>(null)
  const [criando, setCriando] = useState(false)
  const [erro, setErro] = useState('')
  const vinculos = vinculosAluno(a)
  const porId = new Map(academias.lista.map((x) => [x.id, x]))
  const livres = academias.lista.filter((x) => !x.arquivada && !vinculos.includes(x.id))
  const cheio = vinculos.length >= LIMITES_ACADEMIA.porAluno
  const falhou = !!academias.erro
  const vincular = (id: string) => vincularAcademia(a.id, id, a.academiaId).catch(onErro)

  return (
    <div className="space-y-3">
      {falhou && <p className="text-sm text-red-300">Não foi possível carregar as academias. Os vínculos continuam salvos.</p>}
      {erro && <p className="text-sm text-red-300">{erro}</p>}
      {!academias.carregando && vinculos.length === 0 && <p className="text-sm text-slate-400">Sem academia. O treino funciona normalmente.</p>}
      <ul className="divide-y divide-white/5">
        {vinculos.map((id) => {
          const x = porId.get(id)
          const ehPrincipal = a.academiaId === id
          const rotulo = x ? rotuloAcademia(x) : academias.carregando ? 'Carregando…' : 'Academia não carregada'
          return (
            <li key={id} aria-label={rotulo} className="py-2">
              <p className="text-sm font-semibold">
                {rotulo}
                {x?.arquivada && <span className="text-slate-400"> (arquivada)</span>}
                {ehPrincipal && <span className="ml-2 rounded-full bg-marca-500 px-2 text-xs text-white">Principal</span>}
              </p>
              {!falhou && (
                <div className="flex gap-4">
                  {ehPrincipal ? (
                    <button type="button" className="min-h-11 text-sm text-slate-300" onClick={() => definirAcademiaPrincipal(a.id, null, id).catch(onErro)}>Tirar principal</button>
                  ) : (
                    x && !x.arquivada && <button type="button" className="min-h-11 text-sm text-slate-300" onClick={() => setPrincipal(x)}>Tornar principal</button>
                  )}
                  <button type="button" className="min-h-11 text-sm text-slate-400" onClick={() => desvincularAcademia(a.id, id, a.academiaId).catch(onErro)}>Desvincular</button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {!falhou && !cheio && (criando ? (
        <FormAcademia existentes={academias.lista} confirmado={!academias.carregando && !academias.cache} onSalvo={(x) => (vincular(x.id), setCriando(false), setErro(''))} onCancelar={() => setCriando(false)} onErro={setErro} />
      ) : (
        <>
          {livres.length > 0 && (
            <select aria-label="Vincular academia" value="" onChange={(e) => e.target.value && vincular(e.target.value)} className={`${campoBase} min-h-11 w-full px-2 outline-none focus:border-marca-500`}>
              <option value="">Vincular academia…</option>
              {livres.map((x) => <option key={x.id} value={x.id}>{rotuloAcademia(x)}</option>)}
            </select>
          )}
          <button type="button" onClick={() => setCriando(true)} className="min-h-11 text-sm font-semibold text-marca-500">+ Nova academia</button>
        </>
      ))}
      <p className="text-xs text-slate-400">A principal (opcional) é a usada para escolher as máquinas do treino.</p>
      {principal && <AplicarAcademia a={a} academia={principal} onFechar={() => setPrincipal(null)} onErro={onErro} />}
    </div>
  )
}
