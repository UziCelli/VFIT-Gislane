// Histórico do aluno para o coach (pedido do Victor, 01/12/2026): check-ins e cardio com médias e tendência.
// Funções puras (testadas em historicoAluno.test.ts). Dado de saúde: só na tela do coach, nunca em log ou push.
import { diaNumero, type CardioDoc, type TipoCardio } from './cardio'
import { PERGUNTAS_CHECKIN, somaRecuperacao, type CampoCheckin, type Checkin } from './checkin'

const DIA_MS = 86_400_000
const JANELA_DIAS = 28 // "últimas 4 semanas" contra as 4 anteriores
// Diferença mínima entre as médias para dizer que melhorou ou piorou (escala 1–5; na recuperação, 3–15).
const LIMIAR = 0.5
const LIMIAR_RECUPERACAO = 1

export type Tendencia = 'melhorou' | 'piorou' | 'igual' | null // null = sem dado suficiente para comparar
export type LinhaResumo = { id: CampoCheckin | 'recuperacao'; rotulo: string; media: number | null; anterior: number | null; tendencia: Tendencia; max: number }
export type ResumoCheckins = { linhas: LinhaResumo[]; n: number; nAnterior: number }

const media = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)
const umaCasa = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10)

export function tendencia(atual: number | null, anterior: number | null, limiar = LIMIAR): Tendencia {
  if (atual == null || anterior == null) return null
  const d = atual - anterior
  return d >= limiar ? 'melhorou' : d <= -limiar ? 'piorou' : 'igual'
}

const ROTULOS: Record<CampoCheckin, string> = { sono: 'Sono', estresse: 'Estresse', cansaco: 'Cansaço', alimentacao: 'Alimentação' }
export const rotuloCampo = (c: CampoCheckin) => ROTULOS[c]

// Médias das últimas 4 semanas e das 4 anteriores, por pergunta e na recuperação (sono + estresse + cansaço).
// Sempre 1 = ruim e 5 = ótimo, então "subiu" é sempre "melhorou". Check-in sem data (envio pendente) conta como agora.
export function resumoCheckins(lista: Checkin[], agora: number): ResumoCheckins {
  const corte = agora - JANELA_DIAS * DIA_MS
  const corteAnterior = corte - JANELA_DIAS * DIA_MS
  const quando = (c: Checkin) => c.em?.toMillis() ?? agora
  const atuais = lista.filter((c) => quando(c) > corte && quando(c) <= agora)
  const antes = lista.filter((c) => quando(c) > corteAnterior && quando(c) <= corte)
  const linha = (id: LinhaResumo['id'], rotulo: string, valor: (c: Checkin) => number, max: number, limiar: number): LinhaResumo => {
    const a = umaCasa(media(atuais.map(valor)))
    const b = umaCasa(media(antes.map(valor)))
    return { id, rotulo, media: a, anterior: b, tendencia: tendencia(a, b, limiar), max }
  }
  return {
    linhas: [
      linha('recuperacao', 'Recuperação', somaRecuperacao, 15, LIMIAR_RECUPERACAO),
      ...PERGUNTAS_CHECKIN.map((p) => linha(p.id, ROTULOS[p.id], (c) => c[p.id], 5, LIMIAR)),
    ],
    n: atuais.length,
    nAnterior: antes.length,
  }
}

// Faixa de uma nota 1–5 (estratificação): 1–2 baixa, 3 média, 4–5 boa.
export type Faixa = 'baixa' | 'media' | 'boa'
export const faixaNota = (n: number): Faixa => (n <= 2 ? 'baixa' : n === 3 ? 'media' : 'boa')

// Faixa de uma média (13/12/2026, check-in mais visual): na escala 1–5 de cada nota; a recuperação (3–15) é dividida por 3.
// Abaixo de 2,5 baixa, abaixo de 3,5 média, senão boa (mesmo corte da nota inteira: 2 baixa, 3 média, 4 boa). Sem média: null.
export function faixaMedia(media: number | null, max: number): Faixa | null {
  if (media == null || !Number.isFinite(media)) return null
  const v = max === 15 ? media / 3 : media
  return v < 2.5 ? 'baixa' : v < 3.5 ? 'media' : 'boa'
}

// Palavra da faixa em cada pergunta, para a cor nunca falar sozinha. Estresse: nota baixa = estresse ALTO (1 = ruim).
const PALAVRAS: Record<LinhaResumo['id'], Record<Faixa, string>> = {
  recuperacao: { baixa: 'recuperação baixa', media: 'recuperação média', boa: 'recuperação boa' },
  sono: { baixa: 'dormindo mal', media: 'sono regular', boa: 'dormindo bem' },
  estresse: { baixa: 'estresse alto', media: 'estresse médio', boa: 'tranquilo' },
  cansaco: { baixa: 'cansado', media: 'um pouco cansado', boa: 'descansado' },
  alimentacao: { baixa: 'comendo mal', media: 'alimentação regular', boa: 'comendo bem' },
}
export const palavraFaixa = (id: LinhaResumo['id'], f: Faixa) => PALAVRAS[id][f]

export type SemanaCardio = { inicio: number; min: number; dias: number } // inicio = segunda (dia numérico)
export type ResumoCardio = { semanas: SemanaCardio[]; min4s: number; dias4s: number; semMinutos4s: number; tipoMaisFeito: TipoCardio | null; lista: CardioDoc[] }

export const segundaDe = (dia: number) => dia - ((dia + 3) % 7) // dia 0 (01/01/1970) foi quinta

// Últimas `n` semanas (segunda a domingo, a atual por último) e totais dos últimos 28 dias.
// `semMinutos4s`: dias registrados sem os minutos (contam em dias, não em minutos).
export function resumoCardio(lista: CardioDoc[], hoje: number, n = 8): ResumoCardio {
  const validos = lista.filter((c) => Number.isFinite(diaNumero(c.dia)) && diaNumero(c.dia) <= hoje)
  const atual = segundaDe(hoje)
  const semanas: SemanaCardio[] = Array.from({ length: n }, (_, i) => ({ inicio: atual - (n - 1 - i) * 7, min: 0, dias: 0 }))
  for (const c of validos) {
    const s = semanas.find((x) => x.inicio === segundaDe(diaNumero(c.dia)))
    if (!s) continue
    s.dias++
    s.min += c.min ?? 0
  }
  const recentes = validos.filter((c) => diaNumero(c.dia) > hoje - JANELA_DIAS)
  const contagem = new Map<TipoCardio, number>()
  for (const c of recentes) if (c.tipo) contagem.set(c.tipo, (contagem.get(c.tipo) ?? 0) + 1)
  const tipoMaisFeito = [...contagem].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
  return {
    semanas,
    min4s: recentes.reduce((t, c) => t + (c.min ?? 0), 0),
    dias4s: recentes.length,
    semMinutos4s: recentes.filter((c) => !c.min).length,
    tipoMaisFeito,
    lista: [...validos].sort((a, b) => b.dia.localeCompare(a.dia)),
  }
}
