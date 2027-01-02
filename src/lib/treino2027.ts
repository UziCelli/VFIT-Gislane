// Treino em foco, mapa e lista (redesenho 2027, #171). DESLIGADO: sem VITE_TREINO_2027=1 a tela do treino é a de sempre.
// Padrão desligado; o Publicar (deploy.yml) liga nas duas marcas a partir de 04/01; ainda não publicado.
// Só o aluno, com o treino começado. Independente da VITE_INICIO_2027. Ver features/aluno/EtapasTreino.tsx.
export const TREINO_2027 = import.meta.env.VITE_TREINO_2027 === '1'
