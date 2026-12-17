import { useState } from 'react'
import { linkCadastro } from '../../../lib/cadastro'
import { qrDataUrl } from '../../../lib/qr'
import { Botao, BotaoCopiar, Folha, Msg } from '../../../ui'

// QR Code que o coach mostra ao aluno: a câmera do celular abre direto o cadastro do app.
export default function QrCadastro({ onFechar }: { onFechar: () => void }) {
  const [copiado, setCopiado] = useState<boolean | null>(null)
  return (
    <Folha titulo="QR Code de cadastro" onFechar={onFechar}>
      <p className="text-sm text-slate-300">O aluno abre a câmera do celular, aponta para o QR Code e toca no aviso. Ele cai direto no cadastro.</p>
      <img src={qrDataUrl(linkCadastro)} alt="QR Code para o aluno se cadastrar" width={240} height={240} className="mx-auto size-[240px] rounded-xl bg-white p-3" />
      <p className="select-all break-all text-center text-sm text-slate-300">{linkCadastro}</p>
      <div className="grid grid-cols-2 gap-3">
        <BotaoCopiar texto={linkCadastro} aoCopiar={setCopiado}>Copiar link</BotaoCopiar>
        <Botao type="button" tipo="primario" onClick={onFechar}>Fechar</Botao>
      </div>
      <Msg>{copiado != null && (copiado
        ? <p role="status" className="text-center text-sm text-emerald-400">Link copiado</p>
        : <p role="alert" className="text-center text-sm text-amber-300">Não deu para copiar. Selecione o link.</p>)}</Msg>
    </Folha>
  )
}
