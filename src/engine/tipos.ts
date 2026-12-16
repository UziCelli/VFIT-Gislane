import type { Equipamento, Lateralidade, Modo, Unidade } from '../data/catalogo'
import type { MaquinaTreino } from './aparelho'

// Teto de exercícios por treino (sessão: divisão + adições). Era 10 até 15/12/2026; virou 30 para não limitar o
// coach na prática. Teto alto só de sanidade (tamanho do documento e tempo das simulações do polimento).
export const MAX_EXERCICIOS_TREINO = 30

export type Metodo = 'Dropset' | 'Biset' | 'Triset' | 'Superset' | 'Circuito' | 'Rest-pause' | 'Clusterset'

export type Escopo =
  | 'Todas as séries'
  | 'Série específica'
  | 'Última série'
  | 'Primeiras 2 séries'
  | 'Últimas 2 séries'
  | 'Primeiras 3 séries'
  | 'Últimas 3 séries'
  | 'Primeiras 4 séries'
  | 'Últimas 4 séries'

export interface AplicacaoMetodo {
  ativo: boolean
  semana: number
  treino: number
  exercicio: number // posição 1–MAX_EXERCICIOS_TREINO
  metodo: Metodo
  escopo: Escopo
  serie?: number
  grupo?: number
  // Campos de cada método: ver `limparMetodo` (engine/metodo.ts). Legado, aceitos mas ignorados: `adicional` e
  // `cargaEtapa` (todos os métodos), `pausaInternaS`/`blocos` fora de Circuito/Rest-pause/Clusterset.
  reducaoCarga?: number // Dropset: % tirado a cada drop (padrão 20)
  pausaInternaS?: number // Circuito: entre exercícios; Rest-pause: entre mini-séries; Clusterset: entre blocos
  blocos?: number // Clusterset: blocos; Rest-pause: série principal + mini-séries (blocos − 1 = mini-séries)
  repsPorBloco?: number // Clusterset: reps por bloco; Rest-pause: reps por mini-série (vazio = máximo)
  adicional?: number // legado, ignorado
  etapas?: number
  cargaEtapa?: (number | null)[] // legado, ignorado (a carga do drop é calculada)
  repsPadrao?: number // só Biset/Triset/Superset/Circuito
  repsEtapa?: (number | null)[]
}

export interface Slot {
  slotId: string
  nome: string
  pausaS?: number // pausa deste exercício; sem valor = pausa da posição (principais/auxiliares)
  doisLados?: boolean // carga por lado (2 halteres/articulado); sem valor = padrão do catálogo (src/lib/lados.ts)
  // Máquina que o aluno usa neste exercício (#261): projeção da escala no momento da escolha (o aluno não lê
  // `maquinas`; local e observação ficam só no catálogo). Vai junto na cópia do treino gravada no registro ao iniciar:
  // trocar depois não muda o treino já feito.
  maquina?: MaquinaTreino
  // Passo das setinhas ▲▼ da carga (kg) escolhido pelo coach (#423); sem valor = padrão do equipamento (engine/setas.ts).
  passoKg?: number
  // Atributos do exercício cadastrado pelo coach (#257), copiados no slot ao montar: o aluno não lê exerciciosProprios.
  // Só exercício fora do catálogo base usa (o catálogo base resolve pelo nome). Sem valor = ficha antiga: vale o nome.
  resumo?: ResumoExercicio
}

export interface ResumoExercicio {
  equipamento: Equipamento
  lateralidade: Lateralidade
  modo: Exclude<Modo, 'dinamico'>[] // vazio = dinâmico; no máximo um de 'excentrico' ou 'isometrico'
  unidade: Unidade // 'tempo' = isometria (segundos); 'reps' = movimentos
}

// Exercício de uma sessão editada na hora. `de` = posição do treino planejado cuja progressão (séries/reps)
// e pausa ele segue; sem `de` (exercício novo) = progressão padrão (ou auxiliares) e pausa do meso.
// Origem estável das novas edições: permanece nas trocas presenciais, mesmo se o plano mudar offline.
export type SlotSessao = Slot & { de?: number; origemSlotId?: string; origemIsometrica?: boolean; repsRegistradas?: number[]; pausaRegistradaS?: number }

// Treino de um dia (semana + treino) ajustado pelo coach no presencial. Substitui só aquela sessão:
// a lista de exercícios (divisão + trocas) e os métodos dela. Posições dos métodos = índice + 1 nesta lista.
export interface SessaoEditada {
  semana: number
  treino: number
  exercicios: SlotSessao[]
  metodos: AplicacaoMetodo[]
}

export type PolimentoExercicio = { nome: string; reps: number[]; degraus: 0 | 1 | 2; folga?: number }
export interface Meso {
  // Sobreposição por semana-treino e slot. A progressão normal fica intacta.
  polimentos?: Record<string, Record<string, PolimentoExercicio>>
  prescricoesRegistradas?: Record<string, { versao: 1; sessao: Sessao; metodos: AplicacaoMetodo[]; referenciaHistorica?: boolean } | null>
  prescricoesAnteriores?: Record<string, { versao: 1; sessao: Sessao; metodos: AplicacaoMetodo[] }[]>
  historicoIncerto?: string[]
  frequencia: number
  semanas: number
  inicio: string // YYYY-MM-DD
  pausaS: number // pausa dos auxiliares (posição 3+) e de todos se não houver pausaPrincipaisS
  pausaPrincipaisS?: number // pausa das posições 1–2; sem valor = pausaS
  divisao: Slot[][] // [treino-1][pos-1]
  trocas?: Record<string, Slot> // chave `${semana}-${treino}-${pos}`
  // Exercícios a mais só em certas semanas, no fim do treino (sem `de`: progressão padrão). Chave `${semana}-${treino}`;
  // o mesmo slotId em todas as semanas da adição.
  adicoes?: Record<string, Slot[]>
  // Ordem efetiva escolhida em "Trocas e adições" (#366): chave `${semana}-${treino}` -> slotIds na ordem do treino.
  // Só reposiciona trocas e adições; os planejados seguem a divisão. Sem chave = ordem de sempre. Ver `ordenarPlano`.
  ordens?: Record<string, string[]>
  // [semana-1][serie-1]. `padrao` é a progressão do exercício sem linha própria; sem ele vale o legado
  // (posições 1–2 = principais, 3–10 = auxiliares).
  progressao: { principais: (number | null)[][]; auxiliares: (number | null)[][]; padrao?: (number | null)[][] }
  metodos: AplicacaoMetodo[]
  progressaoPct?: number // % de volume por semana (padrão 5)
  limiteReps?: number // máximo de reps por série (padrão 15)
  // Teto de séries por exercício (1–6) para a progressão automática. Sem valor = ficha anterior ao teto: distribuição e
  // limite de 6 séries de sempre. Ficha com mais séries que o teto é mantida; só não ganha série nova.
  tetoSeries?: number
  tempoLimiteMin?: number // sem valor = sem aviso de tempo
  // true = o limite de tempo trava a progressão automática (avanço que não cabe fica de fora, ver limiteTempo.ts);
  // ausente = o limite é só aviso. Sem `tempoLimiteMin` não faz nada.
  tempoTrava?: boolean
  // Dias da semana de treino (0 = domingo … 6 = sábado), ordenados, um por treino (tamanho = frequencia).
  // Sem valor = sem agenda: o app sugere o próximo treino não feito da semana.
  dias?: number[]
  // Progressão própria de cada exercício: chave = slotId do slot da divisão, valor [semana-1][serie-1].
  // (Legado: chave `${treino}-${pos}`, ainda lida pelo motor até migrarProgressao.)
  progressaoExercicio?: Record<string, (number | null)[][]>
  // Receita da progressão: o que foi aplicado (progressão/redução) a partir da semana base (semana 1) e a
  // progressão como estava antes disso. Reaplicar refaz tudo da base, sem acumular. Edição manual a apaga.
  receita?: { antes: { progressao: Meso['progressao']; progressaoExercicio?: Record<string, (number | null)[][]> }; ops: OpReceita[] }
  // Sessões ajustadas na hora (presencial). Chave `${semana}-${treino}`. Nunca gravado pelo editor do meso.
  sessoes?: Record<string, SessaoEditada>
}

export type OpReceita =
  // `limite` e `prog` são os valores vigentes quando a operação foi aplicada: mudar "limite de reps" ou
  // "% por semana" depois não pode alterar o que a receita já fez (sem valor = o do meso, p.ex. receita antiga).
  // `tempo` (só na progressão): limite em minutos vigente quando aplicada com a trava de tempo ligada; sem valor = sem
  // trava (receita antiga ou trava desligada). A redução não leva: ela tira volume e volta à semana de antes dela;
  // as semanas em que ela retoma a progressão não são travadas (passar do limite ali só aparece como aviso).
  | { tipo: 'prog'; pct: number; de: number; ate: number; pausas: number[]; alvo: AlvoVolume; limite?: number; teto?: number; tempo?: number }
  | { tipo: 'red'; pct: number; de: number; ate: number; retorno: number; alvo: AlvoVolume; limite?: number; prog?: number; teto?: number }

// Onde um ajuste de volume se aplica.
export type AlvoVolume =
  | { tipo: 'todos' }
  | { tipo: 'treino'; treino: number }
  | { tipo: 'treinos'; treinos: number[] } // vários treinos, não precisam ser seguidos (um só continua gravado como 'treino')
  | { tipo: 'exercicio'; treino: number; pos: number }
  | { tipo: 'exercicio'; slotId: string }
  | { tipo: 'exercicios'; slotIds: string[] } // vários exercícios (proposta Físio: os que carregam a região com dor)

export type Cargas = Record<string /* slotId */, (number | null)[]> // índice = coluna: séries e depois etapas do dropset
export type Registros = Record<string /* `${semana}-${treino}` */, Cargas>

export interface ExercicioPrescrito {
  polimento?: PolimentoExercicio['degraus']
  folgaPolimento?: number
  pos: number
  slot: Slot
  n: number // séries da progressão
  reps: number[] // n séries + etapas do dropset
  repsBase?: number[] // séries antes dos métodos; preservadas para edição presencial de sessão registrada
  rotulo: string // '' sem método
  cargaSugerida: (number | null)[] // sempre null em prescrições novas; cópias antigas podem trazer a carga da etapa do drop
  pausaS: number // pausa resolvida: slot > principais (pos 1–2) > meso
  drops: { serie: number; etapa: number; reducao?: number }[] // coluna n + j = etapa `etapa` do drop da série `serie` (1-based)
}

export interface Sessao {
  semana: number
  treino: number
  inicioSemana: string // YYYY-MM-DD
  pausaS: number
  series: number // maior n entre os exercícios
  exercicios: ExercicioPrescrito[]
  tempoMin: number
}

// Dica de carga do coach para o aluno (#425). Fica em mesos/{id}.dicasCarga, FORA do tipo Meso (não é prescrição: o
// editor do meso e o conector nunca a leem, gravam ou copiam; só salvarDicaCarga mexe). Chave `${semana}-${treino}` ->
// slotId -> dica. `kg`: um número por série; em 2 lados, o kg de CADA lado (mesmo número nos dois). `aceitou`: o coach
// usou a sugestão sem mudar. `exercicio`, `maquina` (ref, null = sem máquina) e `doisLados`: o exercício como estava
// quando o coach gravou; se o coach trocar o exercício, a máquina ou a modalidade de lados no mesmo slot, a dica deixa de
// valer (100 kg numa máquina não vira 100 kg em outra, nem 100 kg no total vira 100 kg em cada lado) até gravar de novo.
// É só texto para o aluno: nunca preenche o campo de carga nem vira registro.
export interface AlvoDica {
  exercicio: string
  maquina: string | null
  doisLados: boolean
}
export interface DicaCarga extends AlvoDica {
  kg: number[]
  aceitou: boolean
}
export type DicasCarga = Record<string /* `${semana}-${treino}` */, Record<string /* slotId */, DicaCarga>>
