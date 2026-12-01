// Demo grátis (docs/plano-demo-planos-agenda.md, fase 1b). Funções puras; a gravação fica em acoes.ts.
// config/demo = { aberta, ate?, whatsapp? } por projeto (marca). O cadastro lê e, com a promo aberta, nasce 'demo' por 30 dias.
import { Timestamp } from 'firebase/firestore'
import type { NivelDemo } from '../engine/demo'
import { ARTICULACOES } from './anatomia'
import { avisoMedico, type Anamnese, type Respostas } from './anamnese'
import { DIAS_DEMO } from './acesso'

const DIA = 86400_000

export interface PromoDemo {
  aberta: boolean
  ate?: Timestamp // fim da promo (cadastros depois disso nascem 'aguardando'); sem valor = aberta até o coach fechar
  whatsapp?: string // número do coach (só dígitos, DDI+DDD+número) para o botão "Falar com o coach"
}

// Igual à regra (promoAberta em firestore.rules). Doc ausente = fechada.
export function promoAberta(p: PromoDemo | null | undefined, agora: Date) {
  return !!p && p.aberta === true && (!p.ate || agora.getTime() < p.ate.toMillis())
}

// demoAte do cadastro: agora + 30 dias (a regra aceita até 31 dias, folga para o relógio do aparelho).
export const demoAteDe = (agora: Date) => Timestamp.fromMillis(agora.getTime() + DIAS_DEMO * DIA)

// WhatsApp do coach (número só com dígitos). Sem número configurado: null (a tela mostra só a orientação).
export const digitosWhatsApp = (v: string) => v.replace(/\D/g, '')
export const whatsappValido = (v: string) => /^[0-9]{10,15}$/.test(v)
export const linkWhatsAppCoach = (numero: string | undefined, texto: string) =>
  numero && whatsappValido(numero) ? `https://wa.me/${numero}?text=${encodeURIComponent(texto)}` : null

// PAR-Q com algum "sim" e o coach ainda não liberou: sem treino. Vale para QUALQUER anamnese do lead (responder de novo
// com "não" não desfaz; só `liberadoEm` do coach). Mais rígido que o `pausadoSaude` (só os 4 sins graves) do aluno comum.
export const pausadoAvisoMedico = (docs: Anamnese[]) => docs.some((d) => avisoMedico(d.r) && d.liberadoEm === null)

// Dores da anamnese que o gerador entende (ids de articulação; "outra" fica de fora).
export const doresDaAnamnese = (r: Respostas): string[] =>
  Array.isArray(r.dores) ? r.dores.filter((d) => (ARTICULACOES as readonly string[]).includes(d)) : []

export interface SugestaoDemo {
  frequencia: 2 | 3 | 4 | 5
  nivel: NivelDemo
  tempoMin: number
}

// Pré-preenche o formulário com o que a pessoa já respondeu na anamnese (ela pode mudar).
export function sugestaoDemo(r: Respostas): SugestaoDemo {
  const dias = typeof r.diasSemana === 'number' ? Math.min(5, Math.max(2, r.diasSemana)) : 3
  const nivel: NivelDemo = r.experiencia === 'mais2a' ? 'avancado' : r.experiencia === '6ma2a' ? 'intermediario' : 'iniciante'
  const tempoMin = ({ ate30: 30, '30a45': 45, '45a60': 60, mais60: 75 } as Record<string, number>)[String(r.minutos)] ?? 60
  return { frequencia: dias as SugestaoDemo['frequencia'], nivel, tempoMin }
}

// Id fixo do meso da demo: 1 por lead (a regra exige este id e só deixa criar).
export const mesoDemoId = (uid: string) => `demo-${uid}`

// Id fixo da anamnese do lead: a regra do meso demo lê este caminho. O lead só cria (uma vez) e nunca altera.
export const anamneseDemoId = (uid: string) => `a_${uid}`

// "Virar aluno" com "sim" no PAR-Q sem liberação do coach: só com confirmação explícita (o aluno pago só trava nos 4 sins graves).
export const podeVirarAluno = (parqPendente: boolean, confirmouRisco: boolean) => !parqPendente || confirmouRisco

export interface ResumoLead {
  diasRestantes: number | null // null = demo vencida (ou sem demoAte)
  vencido: boolean
  semAnamnese: boolean
  parqPendente: boolean // algum "sim" no PAR-Q sem liberadoEm do coach: sem treino
  temTreino: boolean // já gravou o treino demo (ou o coach montou um)
}

// Linha da lista de Leads do coach. `anamneses` = só as do lead; `temMeso` = tem algum meso do lead.
export function resumoLead(lead: { demoAte?: Timestamp }, anamneses: Anamnese[], temMeso: boolean, agora: Date): ResumoLead {
  const falta = lead.demoAte ? lead.demoAte.toMillis() - agora.getTime() : 0
  return {
    diasRestantes: falta > 0 ? Math.ceil(falta / DIA) : null,
    vencido: falta <= 0,
    semAnamnese: anamneses.length === 0,
    parqPendente: pausadoAvisoMedico(anamneses),
    temTreino: temMeso,
  }
}

// Qual tela do lead em demo vem antes do app. Ordem de segurança: sem leitura confiável nada abre; sem anamnese ou com
// "sim" no PAR-Q sem liberação do coach, nada de treino; com tudo certo e sem treino ainda, monta o treino demo.
// `confirmado` = leitura do servidor (nem cache nem gravação pendente): só ela libera a montagem; antes disso, 'sincronizar'.
export function portaDemo(a: { carregando: boolean; erro: boolean; semAnamnese: boolean; pausadoDemo: boolean; temMeso: boolean; confirmado: boolean }) {
  if (a.carregando) return 'carregando'
  if (a.erro) return 'erro'
  if (a.semAnamnese) return 'anamnese'
  if (a.pausadoDemo) return 'pausa'
  if (a.temMeso) return 'treino'
  return a.confirmado ? 'montar' : 'sincronizar'
}
