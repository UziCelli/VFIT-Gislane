// Report do beta: reports/{id automático}. Regras em firestore.rules ("reports").
// Abre ao balançar o celular ou tocando no selo Beta. Leva o print da tela (tirado na hora) e mais prints, se a pessoa quiser.
// Os prints vão comprimidos (JPEG em data URL) dentro do próprio documento: o projeto é Spark e não tem Storage.
// Privacidade: o print mostra a tela de quem reporta; só o coach lê, marca como lido e apaga.
export const TIPOS_REPORT = [
  { id: 'bug', rotulo: 'Algo deu errado' },
  { id: 'tela', rotulo: 'Tela para melhorar' },
  { id: 'ideia', rotulo: 'Ideia' },
] as const
export type TipoReport = (typeof TIPOS_REPORT)[number]['id']

export const TEXTO_MAX_REPORT = 1000
export const PRINTS_MAX = 3
// 3 prints de até ~280 mil caracteres cabem com folga no limite de 1 MiB do documento.
export const PRINT_MAX = 280_000
export const PRINT_LARGURA = 720 // px: legível no celular e leve

export type NovoReport = {
  tipo: TipoReport
  texto?: string
  tela: string
  versao: string
  aparelho: string
  prints: string[]
  autorId: string
  papel: 'aluno' | 'coach'
}
export type Report = NovoReport & { id: string; em: Date | null; lido?: boolean }

export const rotuloTipoReport = (id: string) => TIPOS_REPORT.find((t) => t.id === id)?.rotulo ?? id

const cortar = (s: unknown, n: number) => String(s ?? '').slice(0, n)
export const ehPrintValido = (p: unknown): p is string => typeof p === 'string' && p.startsWith('data:image/jpeg;base64,') && p.length <= PRINT_MAX

// Monta o documento sem campos undefined (o Firestore recusa), com textos cortados e só prints válidos.
export function montarReport(e: { tipo: TipoReport; texto: string; tela: string; versao: string; aparelho: string; prints: string[] }, uid: string, papel: 'aluno' | 'coach'): NovoReport {
  const texto = e.texto.trim().slice(0, TEXTO_MAX_REPORT)
  return {
    tipo: e.tipo,
    ...(texto ? { texto } : {}),
    tela: cortar(e.tela, 100),
    versao: cortar(e.versao, 40),
    aparelho: cortar(e.aparelho, 200),
    prints: e.prints.filter(ehPrintValido).slice(0, PRINTS_MAX),
    autorId: uid,
    papel,
  }
}

// Precisa de alguma coisa para o coach entender: texto ou pelo menos um print.
export const podeEnviarReport = (texto: string, prints: string[]) => texto.trim() !== '' || prints.length > 0

// Nome da tela para o coach ("#/aluno/abc/evolucao" vira "/aluno/…/evolucao"): sem ids, que não dizem nada.
export const telaLegivel = (hash: string) =>
  (hash.replace(/^#/, '').split('?')[0] || '/')
    .split('/')
    .map((p) => (/^[A-Za-z0-9_-]{15,}$/.test(p) ? '…' : p))
    .join('/')

// Texto para colar para quem vai corrigir (agente, desenvolvedor): nunca leva o nome de quem reportou.
export const textoParaCorrigir = (r: Pick<Report, 'tipo' | 'texto' | 'tela' | 'versao' | 'aparelho' | 'papel' | 'prints'>) =>
  [
    `Report do beta (${rotuloTipoReport(r.tipo)}, ${r.papel === 'coach' ? 'coach' : 'aluno'})`,
    `Tela: ${telaLegivel(r.tela)}`,
    `Versão: ${r.versao || 'indisponível'}`,
    `Aparelho: ${r.aparelho}`,
    `Prints: ${r.prints.length}`,
    r.texto ? `\n"${r.texto.trim()}"` : '',
  ]
    .filter(Boolean)
    .join('\n')

// Ponte entre quem pede para abrir o report (selo, balanço, onboarding) e a folha do report.
// Durante o teste do onboarding, o balanço só confirma o teste e não abre a folha.
type Ouvinte = () => void
const ouvintes = new Set<Ouvinte>()
let teste: Ouvinte | null = null
export function aoPedirReport(f: Ouvinte): () => void {
  ouvintes.add(f)
  return () => ouvintes.delete(f)
}
export function pedirReport() {
  ouvintes.forEach((f) => f())
}
export function testarBalanco(f: Ouvinte | null) {
  teste = f
}
// O balanço vai para o teste do onboarding (se houver) em vez de abrir a folha.
export function balancou(): 'teste' | 'report' {
  if (teste) {
    teste()
    return 'teste'
  }
  return 'report'
}

// Reabrir o mini onboarding do beta (Conta → Sobre o app) sem passar função por várias telas.
const abrirOnboarding = new Set<Ouvinte>()
export function aoPedirOnboardingBeta(f: Ouvinte): () => void {
  abrirOnboarding.add(f)
  return () => abrirOnboarding.delete(f)
}
export function pedirOnboardingBeta() {
  abrirOnboarding.forEach((f) => f())
}
