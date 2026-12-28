// Presencial (#546): qual aula da agenda o coach está atendendo agora. Só sugere: não confirma presença, não grava nada e
// não olha treino. Sem margem inventada: só vale aula em andamento (início até a duração da agenda) e sem sobreposição.
import { compromissosNoPeriodo, type Compromisso, type DadosAgenda } from './agendaCoach'
import { diaSP, inicioDoDiaSP } from './acesso'
import { sobrepoe } from './aulas'

const DIA = 24 * 3600_000

export type SugestaoPresencial =
  | { tipo: 'sugerida'; aula: Compromisso }
  // `opcoes` = para a escolha manual: as aulas de hoje e as em andamento.
  | { tipo: 'escolher'; motivo: 'incerto' | 'nenhuma' | 'varias'; opcoes: Compromisso[] }

// `d` null = alguma leitura da agenda ainda carregando ou com erro.
export function sugerirPresencial(d: DadosAgenda | null, agora: number): SugestaoPresencial {
  if (!d) return { tipo: 'escolher', motivo: 'incerto', opcoes: [] }
  const hoje = inicioDoDiaSP(diaSP(agora))
  // Desde ontem: uma aula que começou antes da meia-noite pode estar em andamento. Até amanhã inteiro: uma aula das 23:30
  // se sobrepõe à das 00:00 seguinte. As opções manuais continuam só as de hoje e as em andamento.
  const marcados = compromissosNoPeriodo(d, hoje - DIA, hoje + 2 * DIA).filter((c) => !c.riscada && !c.falta)
  const emAndamento = (c: Compromisso) => c.inicio <= agora && sobrepoe(c.inicio, agora, d.duracaoMin)
  const aulas = marcados.filter((c) => c.tipo === 'aula')
  const atuais = aulas.filter(emAndamento)
  const opcoes = aulas.filter((c) => (c.inicio >= hoje && c.inicio < hoje + DIA) || emAndamento(c))
  if (atuais.length === 0) return { tipo: 'escolher', motivo: 'nenhuma', opcoes }
  const [aula] = atuais
  if (marcados.some((c) => c !== aula && sobrepoe(aula.inicio, c.inicio, d.duracaoMin))) return { tipo: 'escolher', motivo: 'varias', opcoes }
  return { tipo: 'sugerida', aula }
}
