// Botão "Ciente" do aviso de mensalidade vencida: quando liga e para onde leva. Puro; a tela fica em AvisoAtraso.
export function ciente({ lendo, falhou, semRegistroNoAparelho, semInternet, rotaTreino }: {
  lendo: boolean // treinos ou registros do ciclo atual ainda não lidos
  falhou: boolean // erro ao ler os registros
  semRegistroNoAparelho: boolean // lista vazia vinda só do aparelho: pode não ter sido baixada
  semInternet: boolean
  rotaTreino: string | null // treino de hoje por fazer, se houver
}) {
  // Sem certeza, nunca uma rota de treino. Sem internet o leitor pode demorar a responder: o aluno não fica preso.
  const incerto = lendo || falhou || semRegistroNoAparelho
  return { ligado: !lendo || semInternet, rota: (!incerto && rotaTreino) || '/' }
}
