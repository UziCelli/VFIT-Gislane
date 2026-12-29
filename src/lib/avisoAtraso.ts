// Botão "Ciente" do aviso de mensalidade vencida: para onde leva. Puro; a tela fica em AvisoAtraso.
// O botão fica sempre ligado. Só leva ao treino com as duas consultas confirmadas pelo servidor: o aparelho
// pode ter registros antigos sem o treino já feito em outro. Qualquer dúvida, app.
type Leitura = { carregando: boolean; cache: boolean; pendente: boolean; erro: unknown }

export function rotaCiente({ mesos, registros, lidoDe, de, rotaTreino }: {
  mesos: Leitura
  registros: Leitura
  lidoDe: string | undefined // aluno e ciclo para os quais a leitura já começou
  de: string // aluno e ciclo deste render
  rotaTreino: string | null // treino de hoje por fazer, se houver
}) {
  const certa = (l: Leitura) => !l.carregando && !l.cache && !l.pendente && !l.erro
  return (lidoDe === de && certa(mesos) && certa(registros) && rotaTreino) || '/'
}
