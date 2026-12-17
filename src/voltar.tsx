import { IcVoltar } from './icones'
import { voltar } from './rota'

// "Voltar" padrão das telas internas: volta à tela anterior; se o app abriu nesta tela, vai para `para`.
// Regra: só tela em que se ENTRA vindo de outra tem Voltar. Aba do menu principal não tem (seria redundante), e trocar
// entre funções irmãs da mesma tela usa `trocarRota` (não cria entrada: o Voltar sai da tela). `soCelular`: some no
// computador (lg), onde a tela é item do menu lateral.
// `aoVoltar` troca o comportamento (ex.: presencial volta sempre à lista do aluno, não ao aluno anterior do grupo).
// Fora de ui.tsx porque importa o roteador (ui.tsx é usado em testes sem navegador).
export const BotaoVoltar = ({ para = '/', aoVoltar, soCelular }: { para?: string; aoVoltar?: () => void; soCelular?: boolean }) => (
  <button type="button" onClick={() => (aoVoltar ? aoVoltar() : voltar(para))} className={`mb-2 -ml-1 inline-flex min-h-11 items-center gap-1 pr-4 text-[15px] text-slate-300 hover:text-white${soCelular ? ' lg:hidden' : ''}`}>
    <IcVoltar className="icone-voltar size-5" /> Voltar
  </button>
)
