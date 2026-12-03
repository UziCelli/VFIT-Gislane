import { useState } from 'react'
import SeletorDiaHora from '../agenda/SeletorDiaHora'
import { IcSeta } from '../../icones'
import { Aviso, Botao, Folha } from '../../ui'

export interface OpcaoMudar {
  titulo: string
  sub: string
  desligada?: boolean // sub diz o motivo
  confirma?: string // ação destrutiva: pergunta dentro da folha
  botao?: string // rótulo do botão de confirmar
  onFazer: () => void
}
export type OpcoesMudar = { outro?: Omit<OpcaoMudar, 'onFazer' | 'confirma' | 'botao'>; acoes: OpcaoMudar[] }

// Folha "Mudar" de uma aula: menu de opções grandes; "Outro horário" abre o seletor de dia e hora (tocar já salva);
// ações destrutivas pedem confirmação aqui mesmo. Só apresentação: quem chama grava.
export default function MudarAula({ titulo, opcoes, destinos, erro, ocupado, onOutro, onFechar }: {
  titulo: string
  opcoes: OpcoesMudar
  destinos: number[] // horários livres da semana da aula (para "Outro horário")
  erro: string
  ocupado: boolean
  onOutro: (t: number) => void
  onFechar: () => void
}) {
  const [vista, setVista] = useState<'menu' | 'outro' | number>('menu') // número = índice da ação em confirmação (lê sempre as opções atuais)
  const botao = (o: OpcaoMudar | NonNullable<OpcoesMudar['outro']>, onClick: () => void) => (
    <button key={o.titulo} type="button" disabled={o.desligada || ocupado} onClick={onClick} className="vidro-tenue flex min-h-14 w-full items-center gap-3 rounded-xl px-4 py-2 text-left disabled:opacity-50">
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold">{o.titulo}</span>
        <span className="block text-sm text-slate-400">{o.sub}</span>
      </span>
      <IcSeta className="size-5 shrink-0 text-slate-500" />
    </button>
  )
  return (
    <Folha titulo={titulo} onFechar={onFechar}>
      {erro && <Aviso>{erro}</Aviso>}
      {vista === 'menu' ? (
        <div className="space-y-2">
          {opcoes.outro && botao(opcoes.outro, () => setVista('outro'))}
          {opcoes.acoes.map((o, i) => botao(o, () => (o.confirma ? setVista(i) : o.onFazer())))}
          <Botao className="w-full" onClick={onFechar}>Fechar</Botao>
        </div>
      ) : vista === 'outro' ? (
        <div className="space-y-3">
          {destinos.length === 0 ? <p className="text-sm text-slate-400">Sem horário livre nesta semana. Fale com o coach.</p> : <SeletorDiaHora opcoes={destinos} escolhido={null} desligado={ocupado} onEscolher={onOutro} />}
          <Botao className="w-full" disabled={ocupado} onClick={() => setVista('menu')}>Voltar</Botao>
        </div>
      ) : opcoes.acoes[vista] ? (
        <div className="space-y-3">
          <p className="text-sm">{opcoes.acoes[vista].confirma}</p>
          <div className="flex gap-2">
            <Botao tipo="alerta" carregando={ocupado} disabled={ocupado} onClick={opcoes.acoes[vista].onFazer}>{opcoes.acoes[vista].botao ?? 'Confirmar'}</Botao>
            <Botao disabled={ocupado} onClick={() => setVista('menu')}>Voltar</Botao>
          </div>
        </div>
      ) : null}
    </Folha>
  )
}
