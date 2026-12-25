// #549 (PR2): folha de cópia de método — destinos equivalentes, prévia do que entra e do que é pulado, um só confirmar.
import { useState } from 'react'
import { semanasTexto, type AplicacaoMetodo, type Meso } from '../../../engine'
import { Botao, Folha } from '../../../ui'
import { destinosDoMetodo, naoEquivalentes, origensDoTreino, parearTreino, planejarCopia, type ItemCopia, type OrigemCopia, type PosicaoNaSemana, type Protegido } from './copiarMetodos'

export type Copiar = { tipo: 'linha'; origem: OrigemCopia; nome: string } | { tipo: 'treino'; treino: number }

interface Props {
  meso: Meso
  semana: number
  copiar: Copiar
  protegidoAgora: () => Protegido // lido no desenho e de novo no toque: a semana pode ter virado
  onFechar: () => void
  onCopiar: (metodos: AplicacaoMetodo[], aplicacoes: number) => void
}

const chaveDestino = (d: { treino: number; slotId: string }) => `${d.treino}:${d.slotId}`
const aplica = (i: ItemCopia) => i.situacao === 'aplica' || i.situacao === 'substitui'
export const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

const onde = (posicoes: PosicaoNaSemana[], total: number) => posicoes.map((p) => `posição ${p.pos} · ${semanasTexto(p.semanas, total)}`).join('; ')

// Junta as semanas do mesmo destino, método e motivo numa linha só.
function agrupar(itens: ItemCopia[], total: number) {
  const grupos = new Map<string, { i: ItemCopia; semanas: number[] }>()
  for (const i of itens) {
    const chave = JSON.stringify([i.treino, i.nome, i.metodo, i.situacao, i.motivo, i.afetados, i.suspenso])
    const g = grupos.get(chave) ?? { i, semanas: [] }
    g.semanas.push(i.semana)
    grupos.set(chave, g)
  }
  return [...grupos].map(([chave, { i, semanas }]) => ({ chave, i, texto: `Treino ${i.treino} · ${i.nome} · ${i.metodo} · ${semanasTexto(semanas, total)}` }))
}

export default function FolhaCopiar({ meso, semana, copiar, protegidoAgora, onFechar, onCopiar }: Props) {
  const linha = copiar.tipo === 'linha' ? copiar : null
  const candidatos = linha ? destinosDoMetodo(meso, linha.origem, semana) : []
  const outraConfig = linha ? naoEquivalentes(meso, linha.origem, semana) : []
  const origens = linha ? [linha.origem] : origensDoTreino(meso, (copiar as { treino: number }).treino, semana)
  const outros = linha ? [] : Array.from({ length: meso.frequencia }, (_, i) => i + 1).filter((t) => t !== (copiar as { treino: number }).treino)
  // Só o par inequívoco vem marcado.
  const [marcados, setMarcados] = useState(() => new Set(candidatos.filter((c) => !c.ambiguo).map(chaveDestino)))
  const [para, setPara] = useState<number | null>(outros.length === 1 ? outros[0] : null)
  const [substituir, setSubstituir] = useState(false)
  const [mudou, setMudou] = useState(false)

  const par = para == null ? null : parearTreino(meso, origens, para, semana)
  const destinos = linha ? candidatos.filter((c) => marcados.has(chaveDestino(c))) : (par?.destinos ?? [])
  const planejar = (trocar: boolean) => planejarCopia(meso, origens, destinos, protegidoAgora(), semana, trocar)
  const plano = planejar(substituir)
  // Quem perde método se marcar "substituir": só o que o plano substituiria de fato (sobreposição do lote não conta).
  const trocas = (substituir ? plano : planejar(true)).itens.filter((i) => i.situacao === 'substitui')
  const vao = plano.itens.filter(aplica)
  const jaTem = plano.itens.filter((i) => i.situacao === 'jaTem')
  const fora = plano.itens.filter((i) => i.situacao === 'pulada' || i.situacao === 'conflito')
  const afetados = [...new Set(trocas.flatMap((i) => (i.afetados ?? []).map((a) => `Treino ${i.treino} · ${a}`)))]

  function confirmar() {
    const agora = planejar(substituir)
    if (JSON.stringify(agora.itens) !== JSON.stringify(plano.itens)) return setMudou(true)
    onCopiar(agora.metodos, agora.itens.filter(aplica).length)
  }

  const marcar = (chave: string) => {
    const novo = new Set(marcados)
    if (!novo.delete(chave)) novo.add(chave)
    setMarcados(novo)
    setSubstituir(false)
  }
  const lista = (titulo: string, itens: ItemCopia[], cor: string) => itens.length > 0 && (
    <section className="space-y-1">
      <div className="text-sm font-semibold text-slate-300">{titulo}</div>
      <ul className="space-y-1">
        {agrupar(itens, meso.semanas).map(({ chave, i, texto }) => (
          <li key={chave} className={`break-words text-sm ${cor}`}>
            {texto}
            {i.motivo && <span className="block text-slate-400">{i.motivo}</span>}
            {i.suspenso && <span className="block text-amber-300">Suspenso pelo polimento nesta semana.</span>}
          </li>
        ))}
      </ul>
    </section>
  )

  return (
    <Folha titulo={linha ? `Copiar ${linha.origem.metodo} · ${linha.nome}` : `Copiar métodos · Treino ${(copiar as { treino: number }).treino}`} onFechar={onFechar}>
      {linha && (candidatos.length === 0 ? (
        <p className="text-sm text-slate-400">Nenhum outro exercício igual neste mesociclo (mesmo aparelho, lados e máquina).</p>
      ) : (
        <fieldset className="space-y-1">
          <legend className="mb-1 text-sm font-semibold text-slate-300">Para onde</legend>
          {candidatos.map((c) => (
            <label key={chaveDestino(c)} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" checked={marcados.has(chaveDestino(c))} onChange={() => marcar(chaveDestino(c))} />
              <span className="min-w-0 break-words">
                Treino {c.treino} · {c.nome}
                <span className="block text-slate-400">{onde(c.posicoes, meso.semanas)}{c.ambiguo ? ' · repetido no treino: escolha' : ''}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ))}
      {outraConfig.length > 0 && (
        <ul className="space-y-1 text-sm text-slate-400">
          {outraConfig.map((c) => (
            <li key={chaveDestino(c)} className="break-words">Não copia para Treino {c.treino} · {c.nome} ({onde(c.posicoes, meso.semanas)}): {c.motivo}.</li>
          ))}
        </ul>
      )}
      {!linha && (
        <section className="space-y-2">
          <div className="text-sm font-semibold text-slate-300">Para qual treino</div>
          <div className="flex flex-wrap gap-1.5">
            {outros.map((t) => (
              <Botao key={t} aria-pressed={para === t} tipo={para === t ? 'primario' : undefined} onClick={() => { setPara(t); setSubstituir(false) }}>Treino {t}</Botao>
            ))}
          </div>
          {outros.length === 0 && <p className="text-sm text-slate-400">Este mesociclo tem um treino só.</p>}
          {par && par.semPar.length > 0 && (
            <ul className="space-y-1 text-sm text-slate-400">
              {par.semPar.map((s, i) => <li key={i} className="break-words">Não copia {s.nome}: {s.motivo}.</li>)}
            </ul>
          )}
        </section>
      )}
      {vao.length > 0 && <p className="text-sm text-slate-300">Vale para {semanasTexto(vao.map((i) => i.semana), meso.semanas)} (você está na semana {semana}).</p>}
      {lista('Vai copiar', vao, 'text-slate-100')}
      {lista('Já tem igual', jaTem, 'text-slate-400')}
      {lista('Fica de fora', fora, 'text-slate-300')}
      {afetados.length > 0 && (
        <label className="flex min-h-11 items-center gap-2 text-sm text-amber-300">
          <input type="checkbox" checked={substituir} onChange={() => setSubstituir(!substituir)} />
          <span className="min-w-0 break-words">Substituir o que já existe. Muda: {afetados.join(', ')}.</span>
        </label>
      )}
      {mudou && <p role="alert" className="text-sm text-amber-300">A semana mudou. Confira a lista e toque de novo.</p>}
      {plano.itens.length > 0 && <p role="status" className="text-sm font-semibold">{contar(vao.length, 'aplicação', 'aplicações')} · {contar(fora.length, 'pulada', 'puladas')}</p>}
      <Botao tipo="primario" className="w-full" disabled={!vao.length} onClick={confirmar}>Copiar</Botao>
    </Folha>
  )
}
