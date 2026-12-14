import { useEffect, useState } from 'react'
import marca from '@marca/marca.json'
import { ATUALIZACOES } from '../../data/atualizacoes'
import { dataCurtaAtualizacao, historicoPara, rotuloVersao, temVersaoNova, type AtualizacaoVisivel, type Publico } from '../../lib/atualizacoes'
import { buscarAtualizacao, versaoDisponivel, type ResultadoBusca } from '../../lib/atualizar'
import { pedirOnboardingBeta, pedirReport } from '../../lib/reports'
import { IcBaixar } from '../../icones'
import { Botao, Painel } from '../../ui'

// Versão do bundle aberto (sempre __VERSAO__, funciona offline) e, à parte, a mais nova já baixada.
export function VersaoEmUso({ emUso, disponivel }: { emUso: string; disponivel: string | null }) {
  const rotulo = rotuloVersao(emUso)
  return (
    <div>
      <p className="text-sm text-slate-400">Versão em uso</p>
      {rotulo ? (
        <>
          <p className="font-semibold">{rotulo}</p>
          <p className="select-all text-xs text-slate-400">Identificador {emUso} UTC</p>
        </>
      ) : (
        <p className="font-semibold">Versão indisponível</p>
      )}
      {temVersaoNova(emUso, disponivel) && (
        <p className="mt-2 flex items-start gap-2 text-sm text-marca-300">
          <IcBaixar className="mt-0.5 size-4 shrink-0" />
          <span>Disponível: {rotuloVersao(disponivel)}. Toque em Buscar atualização para usar.</span>
        </p>
      )}
    </div>
  )
}

export function ListaAtualizacoes({ itens }: { itens: AtualizacaoVisivel[] }) {
  if (!itens.length) return <p className="text-sm text-slate-400">Nenhuma atualização registrada ainda.</p>
  return (
    <ul className="space-y-4">
      {itens.map((a) => (
        <li key={a.id} className="space-y-2">
          <p className="text-xs text-slate-400">
            {dataCurtaAtualizacao(a.data)}
            {a.emUso && ' · Em uso'}
          </p>
          {a.notas.map((n) => (
            <div key={n.titulo}>
              <p className="text-sm font-semibold">{n.titulo}</p>
              <p className="text-sm text-slate-300">{n.texto}</p>
              {n.onde && <p className="text-xs text-slate-400">Onde: {n.onde}</p>}
            </div>
          ))}
        </li>
      ))}
    </ul>
  )
}

const AVISO_BUSCA: Partial<Record<ResultadoBusca | 'buscando', string>> = {
  buscando: 'Procurando versão nova…',
  'em-dia': 'Você já está na versão mais nova.',
  'sem-conexao': 'Sem conexão. Tente de novo com internet.',
  recarregar: 'Atualizando…',
  reinstalar: 'Atualizando…',
}

// Procura a versão publicada e, se houver uma mais nova, recarrega o app já nela.
export function BuscarAtualizacao({ papel }: { papel: Publico }) {
  const [estado, setEstado] = useState<ResultadoBusca | 'buscando' | null>(null)
  const buscar = () => {
    setEstado('buscando')
    buscarAtualizacao().then(setEstado, () => setEstado('sem-conexao'))
  }
  const ocupado = estado === 'buscando' || estado === 'recarregar' || estado === 'reinstalar'
  return (
    <div className="space-y-1">
      <Botao type="button" tipo={papel === 'aluno' ? 'vidro' : 'secundario'} className="w-full" disabled={ocupado} carregando={ocupado} onClick={buscar}>
        Buscar atualização
      </Botao>
      {estado && <p role="status" className="text-sm text-slate-400">{AVISO_BUSCA[estado]}</p>}
    </div>
  )
}

// Conta → Sobre o app, a mesma para coach (MinhaConta) e aluno (ContaAluno), nas duas marcas.
export default function SobreApp({ papel }: { papel: Publico }) {
  const [disponivel, setDisponivel] = useState<string | null>(null)
  const [aberto, setAberto] = useState(false)
  useEffect(() => {
    let vivo = true
    versaoDisponivel().then((v) => vivo && setDisponivel(v))
    return () => {
      vivo = false
    }
  }, [])
  const itens = historicoPara(ATUALIZACOES, papel, marca.id, __VERSAO__)
  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 font-semibold">
        Sobre o app <span className="rounded-full bg-marca-500/15 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-marca-300">Beta</span>
      </h2>
      <p className="text-sm text-slate-400">O app está em beta e vai continuar mudando. Viu um problema ou teve uma ideia? Toque no selo Beta, na borda direita da tela.</p>
      <div className="flex gap-2">
        <Botao type="button" className="flex-1" onClick={pedirReport}>Reportar agora</Botao>
        <Botao type="button" tipo="fantasma" className="flex-1" onClick={pedirOnboardingBeta}>Como reportar</Botao>
      </div>
      <VersaoEmUso emUso={__VERSAO__} disponivel={disponivel} />
      <BuscarAtualizacao papel={papel} />
      <Botao type="button" tipo={papel === 'aluno' ? 'vidro' : 'secundario'} className="w-full" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        Histórico de atualizações
      </Botao>
      <Painel aberto={aberto}>
        <ListaAtualizacoes itens={itens} />
      </Painel>
    </section>
  )
}
