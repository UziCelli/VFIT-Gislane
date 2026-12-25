import { useState } from 'react'
import type { Usuario } from '../../../lib/acesso'
import { contarVinculos, rotuloAcademia, type Academia } from '../../../lib/academias'
import { arquivarAcademia } from '../../../lib/acoes'
import { registrarErro } from '../../../lib/log'
import { Aviso, Botao, Folha } from '../../../ui'
import FormAcademia from '../../catalogo/FormAcademia'
import { useAcademias } from '../../catalogo/useAcademias'
import VincularAlunos from './VincularAlunos'

// Alunos → Gerenciar → Academias: criar, editar, arquivar, reativar e vincular alunos existentes. Arquivar só tira a unidade das novas escolhas.
// `contagemConfirmada`: a lista de alunos veio do servidor. Sem isso, "0 vinculados" pode ser só falha de leitura.
export default function ListaAcademias({ alunos, contagemConfirmada, onFechar }: { alunos: readonly (Usuario & { id: string })[]; contagemConfirmada: boolean; onFechar: () => void }) {
  const academias = useAcademias()
  const [aberta, setAberta] = useState<Academia | 'nova' | null>(null)
  const [arquivando, setArquivando] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [vinculando, setVinculando] = useState<string | null>(null)
  const confirmado = !academias.carregando && !academias.cache && !academias.erro
  const [gravando, setGravando] = useState(false)
  const marcar = async ({ id }: Academia, arquivada: boolean) => {
    if (!confirmado) return setErro('Sem internet. Conecte-se para salvar.')
    setGravando(true)
    setErro('')
    try {
      await arquivarAcademia(id, arquivada)
      setArquivando(null)
    } catch (e) {
      registrarErro('gravacao', `academias: ${(e as { code?: string })?.code ?? e}`, e)
      setErro('Não deu para gravar. Tente de novo.')
    }
    setGravando(false)
  }
  const ordenadas = [...academias.lista].sort((a, b) => Number(!!a.arquivada) - Number(!!b.arquivada))

  const alvo = academias.lista.find((a) => a.id === vinculando)

  return (
    <Folha titulo="Academias" onFechar={onFechar}>
      {erro && <Aviso>{erro}</Aviso>}
      {academias.erro ? (
        <p className="text-sm text-red-300">Não foi possível carregar as academias. Nenhum vínculo foi mudado.</p>
      ) : academias.carregando ? (
        <p className="text-sm text-slate-400">Carregando…</p>
      ) : alvo ? (
        <VincularAlunos academia={alvo} alunos={alunos} pronto={contagemConfirmada && confirmado} onVoltar={() => setVinculando(null)} />
      ) : (
        <>
          {aberta ? (
            <FormAcademia key={aberta === 'nova' ? 'nova' : aberta.id} inicial={aberta === 'nova' ? undefined : aberta} existentes={academias.lista} confirmado={confirmado} onSalvo={() => (setAberta(null), setErro(''))} onCancelar={() => setAberta(null)} />
          ) : (
            <Botao onClick={() => setAberta('nova')}>Nova academia</Botao>
          )}
          {academias.cache && <p className="text-xs text-amber-300">Sem confirmação do servidor. Conecte-se para mudar.</p>}
          {academias.lista.length === 0 && <p className="text-sm text-slate-400">Nenhuma academia ainda.</p>}
          <ul className="divide-y divide-white/5">
            {ordenadas.map((a) => {
              const n = contarVinculos(alunos, a.id)
              return (
                <li key={a.id} aria-label={rotuloAcademia(a)} className="py-2">
                  <p className="text-sm font-semibold">{rotuloAcademia(a)}{a.arquivada && <span className="text-slate-400"> (arquivada)</span>}</p>
                  <p className="text-xs text-slate-400">{contagemConfirmada ? `Alunos vinculados: ${n.ligados} · como principal: ${n.principal}` : 'Contagem de alunos não confirmada'}</p>
                  {a.obs && <p className="text-xs text-slate-400">{a.obs}</p>}
                  {arquivando === a.id && contagemConfirmada ? (
                    <div className="mt-1 space-y-2">
                      <p className="text-xs text-amber-300">
                        Sai das novas escolhas. Os {n.ligados} vínculo(s) continuam ({n.principal} como principal) e os próximos treinos desses alunos seguem usando as máquinas dela. Treinos, máquinas e histórico não mudam.
                      </p>
                      <div className="flex gap-2">
                        <Botao tipo="primario" disabled={!confirmado || !contagemConfirmada || gravando} onClick={() => marcar(a, true)}>Confirmar arquivamento</Botao>
                        <Botao tipo="fantasma" onClick={() => setArquivando(null)}>Cancelar</Botao>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-4">
                      {!a.arquivada && <button type="button" className="min-h-11 text-sm font-semibold text-slate-200" onClick={() => (setVinculando(a.id), setAberta(null), setErro(''))}>Vincular alunos</button>}
                      <button type="button" className="min-h-11 text-sm text-slate-300" onClick={() => (setAberta(a), setErro(''))}>Editar</button>
                      <button type="button" className="min-h-11 text-sm text-slate-300 disabled:opacity-50" disabled={!confirmado || gravando || (!a.arquivada && !contagemConfirmada)} onClick={() => (a.arquivada ? marcar(a, false) : setArquivando(a.id))}>
                        {a.arquivada ? 'Reativar' : 'Arquivar'}
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Folha>
  )
}
