import { useRef, useState } from 'react'
import type { Usuario } from '../../../lib/acesso'
import { candidatosAoVinculo, rotuloAcademia, type Academia } from '../../../lib/academias'
import { ACADEMIA_INDISPONIVEL, vincularAcademia } from '../../../lib/acoes'
import { registrarErro } from '../../../lib/log'
import { Aviso, Botao, Campo } from '../../../ui'

const plural = (n: number) => (n === 1 ? '1 aluno vinculado' : `${n} alunos vinculados`)

// Vincular alunos existentes pela academia (#530): só soma o vínculo, o mesmo da ficha do aluno. Principal, máquinas e
// treinos não mudam. `pronto` = alunos e academia confirmados pelo servidor; sem isso não se grava.
export default function VincularAlunos({ academia, alunos, pronto, onVoltar }: { academia: Academia; alunos: readonly (Usuario & { id: string })[]; pronto: boolean; onVoltar: () => void }) {
  const [busca, setBusca] = useState('')
  const [marcados, setMarcados] = useState<readonly string[]>([])
  const [gravando, setGravando] = useState(false)
  const [feito, setFeito] = useState('')
  const [erro, setErro] = useState('')
  const emCurso = useRef(false)
  const candidatos = candidatosAoVinculo(alunos, academia.id)
  const termo = busca.trim().toLowerCase()
  const visiveis = candidatos.filter((a) => a.nome.toLowerCase().includes(termo))
  const escolhidos = candidatos.filter((a) => marcados.includes(a.id))

  // Um aluno por vez: falha de um não desfaz os outros, e os que falharam continuam marcados para repetir.
  const vincular = async () => {
    if (emCurso.current || !pronto || academia.arquivada) return
    emCurso.current = true
    setGravando(true)
    setErro('')
    setFeito('')
    const falhas: string[] = []
    let feitos = 0
    let academiaIndisponivel = false
    for (const a of escolhidos) {
      try {
        await vincularAcademia(a.id, academia.id)
        feitos++
        setMarcados((m) => m.filter((id) => id !== a.id))
      } catch (e) {
        registrarErro('gravacao', `academias: ${(e as { code?: string })?.code ?? e}`, e)
        if ((e as Error)?.message === ACADEMIA_INDISPONIVEL) {
          academiaIndisponivel = true
          break
        }
        falhas.push(a.nome)
      }
    }
    if (feitos) setFeito(`${plural(feitos)}.`)
    const avisos = [
      ...(academiaIndisponivel ? ['Academia arquivada ou removida. Confira a lista.'] : []),
      ...(falhas.length ? [`Não vinculou: ${falhas.join(' · ')}. Confira a lista e a internet.`] : []),
    ]
    if (avisos.length) setErro(avisos.join(' '))
    emCurso.current = false
    setGravando(false)
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold">Vincular alunos · {rotuloAcademia(academia)}</p>
      <p className="text-xs text-slate-400">Principal e treinos não mudam.</p>
      {erro && <Aviso>{erro}</Aviso>}
      {feito && <p role="status" className="text-sm text-slate-300">{feito}</p>}
      {academia.arquivada ? (
        <p className="text-sm text-amber-300">Academia arquivada. Reative para vincular.</p>
      ) : !pronto ? (
        <p className="text-sm text-amber-300">Lista não confirmada. Conecte-se para vincular.</p>
      ) : candidatos.length === 0 ? (
        <p className="text-sm text-slate-400">Nenhum aluno para vincular.</p>
      ) : (
        <>
          <Campo rotulo="Buscar aluno" value={busca} onChange={(e) => setBusca(e.target.value)} />
          {visiveis.length === 0 && <p className="text-sm text-slate-400">Nenhum aluno com esse nome.</p>}
          <ul className="divide-y divide-white/5">
            {visiveis.map((a) => (
              <li key={a.id}>
                <label className="flex min-h-11 items-center gap-3 text-sm">
                  <input type="checkbox" className="h-5 w-5 accent-marca-500" disabled={gravando} checked={marcados.includes(a.id)} onChange={(e) => setMarcados((m) => (e.target.checked ? [...m, a.id] : m.filter((id) => id !== a.id)))} />
                  {a.nome}
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="flex gap-2">
        {pronto && !academia.arquivada && candidatos.length > 0 && (
          <Botao tipo="primario" disabled={gravando || escolhidos.length === 0} onClick={vincular}>{gravando ? 'Vinculando…' : `Vincular (${escolhidos.length})`}</Botao>
        )}
        <Botao tipo="fantasma" disabled={gravando} onClick={onVoltar}>Voltar</Botao>
      </div>
    </div>
  )
}
