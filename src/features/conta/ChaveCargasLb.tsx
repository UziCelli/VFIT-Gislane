import { salvarCargasEmLb } from '../../lib/acoes'
import { Chave } from './ChavesAvisos'

// Chave "Ver cargas em lb" do coach (#450), em Minha conta. Guarda no próprio perfil (`cargasEmLb`).
// As cargas continuam gravadas em kg: a chave só converte a tela (semana dos alunos e presencial), ida e volta.
export default function ChaveCargasLb({ uid, ligada, falhou }: { uid: string; ligada: boolean; falhou?: () => void }) {
  return (
    <div className="space-y-1">
      <div className="flex min-h-12 items-center gap-3">
        <span className="flex-1 text-base font-semibold">Ver cargas em lb</span>
        <Chave ligada={ligada} rotulo="Ver cargas em lb" onChange={(v) => salvarCargasEmLb(uid, v).catch(() => falhou?.())} />
      </div>
      <p className="text-sm text-slate-400">Mostra as cargas dos alunos em libras na semana e no presencial. O aluno anota em kg ou lb, como a máquina dele; o app converte.</p>
    </div>
  )
}
