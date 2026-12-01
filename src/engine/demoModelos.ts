// Modelos de base do treino demo (src/engine/demo.ts). Só dados: nomes EXATOS do catálogo.
// Cada exercício: [nome, ...alternativas]. As alternativas (1 ou 2) trocam o exercício quando ele carrega
// uma articulação com dor; ficam no mesmo padrão/grupo sempre que o catálogo permite (posteriores de coxa só
// têm alternativa de glúteo/quadril, pois todo flexor de joelho carrega o joelho). As posições 1 e 2 são os compostos.
export type ModeloExercicio = readonly [nome: string, ...alternativas: string[]]

const CORPO_A: ModeloExercicio[] = [
  ['Leg Press 45', 'Elevação Pélvica Barra', 'Agachamento Máquina'],
  ['Supino Reto Máquina', 'Supino Reto Halter', 'Peck Deck'],
  ['Puxada Frente Aberta', 'Remada Baixa com Triângulo'],
  ['Mesa Flexora', 'Elevação Pélvica Halter'],
  ['Desenvolvimento Máquina', 'Elevação Lateral Halter'],
  ['Rosca Direta Halter', 'Rosca Martelo Cabo'],
  ['Abdominal Máquina Crunch', 'Abdominal Máquina com Alças'],
]
const CORPO_B: ModeloExercicio[] = [
  ['Agachamento Livre Halter', 'Elevação Pélvica Barra', 'Leg Press Horizontal'],
  ['Supino Inclinado Halter', 'Supino Inclinado Máquina', 'Crossover no Cabo'],
  ['Remada Articulada Tradicional Aberta', 'Remada Sentada Aberta'],
  ['Stiff Halter', 'Elevação Pélvica Máquina Tradicional', 'Cadeira Abdutora'],
  ['Elevação Lateral Halter', 'Elevação Lateral Máquina Sentado(a)'],
  ['Tríceps Pulley Corda', 'Tríceps Máquina'],
  ['Panturrilha em Pé Máquina', 'Panturrilha Sentado Máquina'],
]
const CORPO_C: ModeloExercicio[] = [
  ['Leg Press Horizontal', 'Elevação Pélvica Máquina Guiada', 'Agachamento Hack 45º'],
  ['Supino Reto Halter', 'Peck Deck Articulado', 'Flexão de Braços'],
  ['Puxada Frente Neutra', 'Remada Baixa Barra Neutra'],
  ['Cadeira Extensora Tradicional', 'Cadeira Adutora', 'Elevação Pélvica Halter'],
  ['Crucifixo Inverso Peck Deck', 'Crucifixo Inverso com Halter (sentado(a))'],
  ['Rosca Martelo Halter', 'Rosca Direta Cabo'],
  ['Abdominal Infra no Solo', 'Abdominal Máquina Crunch'],
]

const SUPERIOR_A: ModeloExercicio[] = [
  ['Supino Reto Halter', 'Supino Reto Máquina', 'Peck Deck'],
  ['Puxada Frente Aberta', 'Remada Sentada Aberta'],
  ['Desenvolvimento Halter', 'Desenvolvimento Máquina'],
  ['Remada Baixa com Triângulo', 'Remada Articulada Tradicional Fechada'],
  ['Elevação Lateral Halter', 'Elevação Lateral Máquina Sentado(a)'],
  ['Tríceps Pulley Corda', 'Tríceps Máquina'],
  ['Rosca Direta Halter', 'Rosca Martelo Cabo'],
  ['Abdominal Máquina Crunch', 'Abdominal Máquina com Alças'],
]
const INFERIOR_B: ModeloExercicio[] = [
  ['Leg Press 45', 'Elevação Pélvica Barra', 'Agachamento Máquina'],
  ['Stiff Halter', 'Elevação Pélvica Máquina Tradicional', 'Cadeira Abdutora'],
  ['Cadeira Extensora Tradicional', 'Cadeira Adutora', 'Elevação Pélvica Halter'],
  ['Mesa Flexora', 'Elevação Pélvica Halter'],
  ['Elevação Pélvica Barra', 'Glúteo Coice Máquina', 'Elevação Pélvica Halter'],
  ['Cadeira Abdutora', 'Abdução Cabo'],
  ['Panturrilha em Pé Máquina', 'Panturrilha Sentado Máquina'],
  ['Abdominal Infra no Solo', 'Abdominal Máquina Crunch'],
]
const SUPERIOR_A2: ModeloExercicio[] = [
  ['Supino Inclinado Halter', 'Supino Inclinado Máquina', 'Crossover no Cabo'],
  ['Remada Articulada Tradicional Aberta', 'Remada Sentada Aberta'],
  ['Desenvolvimento Máquina', 'Elevação Lateral Máquina Sentado(a)'],
  ['Puxada Frente Supinada', 'Remada Baixa Barra Aberta'],
  ['Crucifixo Inverso Peck Deck', 'Crucifixo Inverso com Halter (sentado(a))'],
  ['Crossover no Cabo', 'Peck Deck'],
  ['Tríceps Francês Cabo', 'Tríceps Máquina'],
  ['Rosca Scott Máquina', 'Rosca Martelo Halter'],
]
const INFERIOR_B2: ModeloExercicio[] = [
  ['Agachamento Livre Halter', 'Elevação Pélvica Barra', 'Leg Press Horizontal'],
  ['Stiff Barra', 'Elevação Pélvica Máquina Tradicional', 'Cadeira Abdutora'],
  ['Afundo Halter', 'Glúteo Coice na Polia', 'Cadeira Adutora'],
  ['Cadeira Flexora', 'Elevação Pélvica Halter'],
  ['Elevação Pélvica Máquina Tradicional', 'Glúteo Coice Máquina'],
  ['Cadeira Abdutora', 'Abdução Cabo'],
  ['Panturrilha Sentado Máquina', 'Panturrilha em Pé Máquina'],
  ['Abdominal Infra no Solo', 'Abdominal Máquina Crunch'],
]

const PEITO_TRICEPS: ModeloExercicio[] = [
  ['Supino Reto Barra', 'Supino Reto Halter', 'Supino Reto Máquina'],
  ['Supino Inclinado Halter', 'Supino Inclinado Máquina'],
  ['Crucifixo Inclinado Halter', 'Peck Deck', 'Crossover no Cabo'],
  ['Tríceps Pulley Corda', 'Tríceps Máquina'],
  ['Tríceps Francês Cabo', 'Tríceps Coice Apoiado'],
  ['Flexão de Braços', 'Crossover no Cabo'],
]
const COSTAS_BICEPS: ModeloExercicio[] = [
  ['Puxada Frente Aberta', 'Puxada Aberta Máquina'],
  ['Remada Curvada com Barra', 'Remada Baixa Barra Neutra', 'Remada Articulada Tradicional Aberta'],
  ['Remada Unilateral (serrote)', 'Remada Sentada Aberta'],
  ['Crucifixo Inverso Peck Deck', 'Crucifixo Inverso com Halter (sentado(a))'],
  ['Rosca Direta Barra', 'Rosca Direta Cabo'],
  ['Rosca Martelo Halter', 'Rosca Martelo Cabo'],
]
const QUADRICEPS: ModeloExercicio[] = [
  ['Agachamento Livre Barra', 'Leg Press 45', 'Elevação Pélvica Barra'],
  ['Leg Press 45', 'Agachamento Máquina', 'Elevação Pélvica Máquina Tradicional'],
  ['Cadeira Extensora Tradicional', 'Cadeira Adutora', 'Elevação Pélvica Halter'],
  ['Afundo Halter', 'Glúteo Coice Máquina'],
  ['Cadeira Abdutora', 'Abdução Cabo'],
  ['Panturrilha em Pé Máquina', 'Panturrilha Sentado Máquina'],
  ['Abdominal Máquina Crunch', 'Abdominal Máquina com Alças'],
]
const OMBROS_ABDOME: ModeloExercicio[] = [
  ['Desenvolvimento Halter', 'Desenvolvimento Máquina', 'Elevação Lateral Halter'],
  ['Remada Alta Barra W', 'Remada Alta na Polia com Corda'],
  ['Elevação Lateral Halter', 'Elevação Lateral Máquina Sentado(a)', 'Elevação Lateral no Cabo'],
  ['Crucifixo Inverso Peck Deck', 'Crucifixo Inverso com Halter (sentado(a))'],
  ['Elevação Frontal Halter', 'Elevação Frontal no Cabo'],
  ['Encolhimento Halter', 'Encolhimento Cabo'],
  ['Abdominal Infra no Solo', 'Abdominal Máquina Crunch'],
]
const POSTERIOR_GLUTEO: ModeloExercicio[] = [
  ['Stiff Barra', 'Elevação Pélvica Barra', 'Cadeira Abdutora'],
  ['Elevação Pélvica Barra', 'Elevação Pélvica Halter', 'Glúteo Coice Máquina'],
  ['Mesa Flexora', 'Elevação Pélvica Halter'],
  ['Cadeira Flexora', 'Elevação Pélvica Máquina Tradicional'],
  ['Glúteo Coice na Polia', 'Glúteo Coice Máquina'],
  ['Cadeira Abdutora', 'Abdução Cabo'],
  ['Panturrilha Sentado Máquina', 'Panturrilha em Pé Máquina'],
  ['Abdominal Infra no Solo', 'Abdominal Máquina Crunch'],
]

// Divisão por frequência: lista de treinos (A, B, ...).
export const MODELOS_DEMO: Record<2 | 3 | 4 | 5, ModeloExercicio[][]> = {
  2: [CORPO_A, CORPO_B],
  3: [CORPO_A, CORPO_B, CORPO_C],
  4: [SUPERIOR_A, INFERIOR_B, SUPERIOR_A2, INFERIOR_B2],
  5: [PEITO_TRICEPS, COSTAS_BICEPS, QUADRICEPS, OMBROS_ABDOME, POSTERIOR_GLUTEO],
}
