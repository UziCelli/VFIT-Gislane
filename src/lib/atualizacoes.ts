// Histórico de atualizações (Conta → Sobre o app). Funções puras; os textos ficam em src/data/atualizacoes.ts.
// Regras (docs/plano-historico-atualizacoes.md): "Em uso" é sempre o __VERSAO__ do bundle aberto;
// versao.json mais nova vira só "Disponível"; cada nota tem público (coach e/ou aluno) e, se preciso, marca.

export type Publico = 'coach' | 'aluno'
export type MarcaId = 'vfit' | 'gislane'

export type Nota = {
  publico: readonly Publico[]
  titulo: string
  texto: string
  onde?: string // só aparece para o coach: onde clicar
}

export type Atualizacao = {
  id: string // único; nunca o número da PR no lugar da versão
  data: string // AAAA-MM-DD da publicação confirmada (horário de São Paulo)
  versao?: string // __VERSAO__ da build publicada, só se confirmado
  marcas?: readonly MarcaId[] // sem campo = publicada nas duas marcas
  notas: readonly Nota[]
}

export type AtualizacaoVisivel = { id: string; data: string; emUso: boolean; notas: Nota[] }

// Só o que vale para esta marca e este papel; entrada sem nota para o papel some. Mais recente primeiro.
export function historicoPara(lista: readonly Atualizacao[], papel: Publico, marca: string, emUso: string): AtualizacaoVisivel[] {
  return lista
    .filter((a) => !a.marcas || a.marcas.some((m) => m === marca))
    .map((a) => ({
      id: a.id,
      data: a.data,
      emUso: !!a.versao && a.versao === emUso,
      notas: a.notas.filter((n) => n.publico.includes(papel)).map((n) => (papel === 'coach' ? n : { ...n, onde: undefined })),
    }))
    .filter((a) => a.notas.length > 0)
    .sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0))
}

// __VERSAO__ = "AAAA-MM-DD HH:MM" em UTC sem sufixo (vite.config.ts). Nunca ler como hora local.
const FORMATO = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/

const dataHoraSP = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

// "11/12/2026 19:30" (São Paulo) ou null se o identificador não estiver no formato esperado.
export function rotuloVersao(v: string | null | undefined): string | null {
  const m = v?.match(FORMATO)
  if (!m) return null
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5])
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 16).replace('T', ' ') !== v) return null
  return dataHoraSP.format(ms).replace(',', '')
}

// "Disponível" só quando o versao.json traz build válida e MAIS NOVA que a em uso (nunca substitui a em uso).
export const temVersaoNova = (emUso: string, disponivel: string | null | undefined) =>
  !!disponivel && rotuloVersao(disponivel) !== null && rotuloVersao(emUso) !== null && disponivel > emUso

// "2026-12-11" -> "11/12/2026" (data de calendário, sem fuso).
export const dataCurtaAtualizacao = (d: string) => {
  const m = d.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : d
}
