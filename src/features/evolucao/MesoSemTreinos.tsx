import { TEXTO_SEM_INTERNET } from '../../lib/hooks'
import { Botao, Cartao } from '../../ui'

// Evolução com o filtro "Este meso" num meso novo (nada registrado nele ainda). O seletor Tudo / Este meso continua
// à vista em cima; aqui o vazio diz o porquê e oferece a volta para "Tudo" (antes a tela ficava sem conteúdo e sem saída).
export default function MesoSemTreinos({ coach, semInternet, verTudo }: { coach: boolean; semInternet: boolean; verTudo: () => void }) {
  return (
    <Cartao className="py-8 text-center">
      <p className="text-lg font-semibold">{semInternet ? TEXTO_SEM_INTERNET : 'Este meso ainda não tem treinos'}</p>
      {!semInternet && <p className="mt-1 text-sm text-slate-400">{coach ? 'O primeiro treino registrado nele aparece aqui.' : 'Seu primeiro treino dele aparece aqui.'}</p>}
      <Botao tipo="secundario" onClick={verTudo} className="mt-4 min-h-11">Ver tudo</Botao>
    </Cartao>
  )
}
