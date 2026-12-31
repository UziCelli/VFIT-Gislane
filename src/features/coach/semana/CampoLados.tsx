import type { CelulaLados } from '../../../lib/lados'
import { fmt } from './format'
import LoadInput, { type Coletor } from './LoadInput'
import type { RefObject } from 'react'
import { degrauEmNiveis, type Degrau } from '../../../engine'
import { paraUnidade, rotuloUnidade, type Unidade } from '../../../lib/unidade'

// Carga de um exercício de 2 lados. Um campo ("kg cada lado": esq = dir) ou, com `ed`, dois campos E | D.
// Célula antiga (só o número inteiro, sem lados) nunca é reescrita: o campo fica vazio, o número aparece em
// "anotado antes", e apagar um campo vazio não faz nada.
export default function CampoLados({
  cel,
  ed,
  onGravar,
  aoConferir,
  placeholder,
  placeholderD,
  referencia,
  referenciaD,
  baseSetas,
  baseSetasD,
  className = 'w-16',
  disabled,
  proximo,
  passo,
  unidade = 'kg',
  rotulo,
  botoes,
  legenda,
  feita,
  semSetas,
  coleta,
  coletaDir,
}: {
  feita?: boolean // ver LoadInput
  semSetas?: boolean
  coleta?: RefObject<Coletor | null>
  coletaDir?: RefObject<Coletor | null>
  botoes?: { nome: string; rotulo: string } // treino em foco: −/+ (ver LoadInput), por lado quando separados
  legenda?: string
  rotulo: string // "Exercício, S1": nome acessível dos campos (#528)
  unidade?: Unidade // #450: campos em lb (o LoadInput converte); a gravação continua em kg
  passo?: Degrau | null // setinhas ▲▼ (#423): degrau de UM lado
  proximo?: boolean // Enter ("Próximo") pula para o campo seguinte (ver LoadInput)
  cel: CelulaLados
  ed: boolean
  onGravar: (esq: number | null, dir: number | null) => void
  aoConferir?: (pendente: boolean) => void // ver LoadInput
  placeholder?: number | string | null // "semana passada" (esquerdo, ou o único campo)
  placeholderD?: number | string | null
  referencia?: number | null // "confere?" (ver LoadInput): esquerdo, ou o único campo
  referenciaD?: number | null
  baseSetas?: number | null // setinhas: base do primeiro toque (esquerdo, ou o único campo)
  baseSetasD?: number | null
  className?: string
  disabled?: boolean
}) {
  const nome = `${rotulo}, carga em ${rotuloUnidade(unidade, degrauEmNiveis(passo))}`
  const salvar = (esq: number | null, dir: number | null) => {
    if (esq == null && dir == null) {
      if (cel.esq == null && cel.antigo != null) return // vazio sobre célula antiga: não apaga
      return onGravar(null, null)
    }
    onGravar(esq ?? 0, dir ?? 0)
  }
  return (
    <div className={className}>
      {ed ? (
        // Um lado por linha: cada campo fica com a largura inteira da coluna (lado a lado ficavam estreitos demais).
        <div className="flex flex-col gap-1">
          {legenda && <p aria-hidden className="text-center text-xs text-slate-400">{legenda}</p>}
          <label className="flex items-center gap-1">
            <span className="w-3 text-xs font-bold text-slate-400">E</span>
            <LoadInput botoes={botoes && { ...botoes, rotulo: `${botoes.rotulo}, lado esquerdo`, linha: true }} feita={feita} semSetas={semSetas} coleta={coleta} className="min-w-0 flex-1" ariaLabel={`${nome}, lado esquerdo`} unidade={unidade} passo={passo} disabled={disabled} proximo={proximo} valor={cel.esq} placeholder={placeholder} referencia={referencia} baseSetas={baseSetas} aoConferir={aoConferir} onSalvar={(v) => salvar(v, cel.dir)} />
          </label>
          <label className="flex items-center gap-1">
            <span className="w-3 text-xs font-bold text-slate-400">D</span>
            <LoadInput botoes={botoes && { ...botoes, rotulo: `${botoes.rotulo}, lado direito`, linha: true }} feita={feita} semSetas={semSetas} coleta={coletaDir} ariaLabel={`${nome}, lado direito`} className="min-w-0 flex-1" unidade={unidade} passo={passo} disabled={disabled} proximo={proximo} valor={cel.dir} placeholder={placeholderD} referencia={referenciaD} baseSetas={baseSetasD} aoConferir={aoConferir} onSalvar={(v) => salvar(cel.esq, v)} />
          </label>
        </div>
      ) : (
        <LoadInput botoes={botoes} legenda={legenda} feita={feita} semSetas={semSetas} coleta={coleta} className="w-full" ariaLabel={`${nome}, cada lado`} unidade={unidade} passo={passo} disabled={disabled} proximo={proximo} valor={cel.esq} placeholder={placeholder} referencia={referencia} baseSetas={baseSetas} aoConferir={aoConferir} onSalvar={(v) => salvar(v, v)} />
      )}
      {cel.antigo != null && <span className="block text-[10px] leading-tight text-slate-500">anotado antes: {fmt(paraUnidade(cel.antigo, unidade))} {rotuloUnidade(unidade, degrauEmNiveis(passo))}</span>}
    </div>
  )
}

// Botão do exercício: abre/fecha os campos E | D. Fica escondido (aberto) quando já há lados diferentes gravados.
export function BotaoLadosDiferentes({ aberto, onAlternar }: { aberto: boolean; onAlternar: () => void }) {
  return (
    <button type="button" aria-pressed={aberto} onClick={onAlternar} className="min-h-11 rounded-lg px-3 text-xs font-semibold text-marca-400 ring-1 ring-slate-700">
      {aberto ? 'mesmo peso nos lados' : 'lados diferentes'}
    </button>
  )
}
