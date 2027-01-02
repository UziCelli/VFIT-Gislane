// Início com a fila "Para você" e barra de 4 abas (redesenho 2027, recorte 3). DESLIGADO: sem VITE_INICIO_2027=1 a tela,
// as abas e as rotas são as de sempre. Padrão desligado; o Publicar (deploy.yml) liga
// nas duas marcas a partir de 04/01; ainda não publicado.
export const INICIO_2027 = import.meta.env.VITE_INICIO_2027 === '1'

export const ABA_CONTA = INICIO_2027 ? 'Você' : 'Conta' // nome da aba do aluno, para textos que mandam ir até ela
