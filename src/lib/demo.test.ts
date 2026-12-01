import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import { gerarTreinoDemo } from './demoTreino'
import { docParaMesoSeguro, mesoParaDoc } from './conversores'
import type { Anamnese, Respostas } from './anamnese'
import { anamneseDemoId, demoAteDe, doresDaAnamnese, linkWhatsAppCoach, mesoDemoId, pausadoAvisoMedico, podeVirarAluno, portaDemo, promoAberta, resumoLead, sugestaoDemo } from './demo'

const DIA = 86400_000
const agora = new Date('2026-12-01T12:00:00-03:00')
const ts = (ms: number) => Timestamp.fromMillis(ms)
const anam = (r: Respostas, liberadoEm: number | null = null): Anamnese => ({ id: 'a', alunoId: 'u', versao: 2, origem: 'aluno', r, em: 1, obsCoach: '', vistaEm: null, liberadoEm })

describe('promoAberta (espelha a regra)', () => {
  it('sem doc ou fechada: não', () => {
    expect(promoAberta(null, agora)).toBe(false)
    expect(promoAberta({ aberta: false }, agora)).toBe(false)
  })
  it('aberta sem data: sim; com data, só até ela', () => {
    expect(promoAberta({ aberta: true }, agora)).toBe(true)
    expect(promoAberta({ aberta: true, ate: ts(agora.getTime() + 1) }, agora)).toBe(true)
    expect(promoAberta({ aberta: true, ate: ts(agora.getTime()) }, agora)).toBe(false)
  })
})

describe('demoAteDe', () => {
  it('agora + 30 dias', () => expect(demoAteDe(agora).toMillis()).toBe(agora.getTime() + 30 * DIA))
})

describe('PAR-Q da demo', () => {
  const nao: Respostas = { coracao: false, dorPeito: false, tontura: false, doencaCronica: false, remedio: false, ossoArticulacao: false, supervisaoMedica: false }
  it('tudo "não": sem pausa', () => expect(pausadoAvisoMedico([anam(nao)])).toBe(false))
  it('qualquer "sim", mesmo o leve (remédio), pausa; liberadoEm do coach destrava', () => {
    expect(pausadoAvisoMedico([anam({ ...nao, remedio: true })])).toBe(true)
    expect(pausadoAvisoMedico([anam({ ...nao, remedio: true }, 5)])).toBe(false)
  })
  it('responder de novo com "não" não desfaz o "sim" sem liberação', () => {
    expect(pausadoAvisoMedico([anam({ ...nao, coracao: true }), anam(nao)])).toBe(true)
  })
  it('sem anamnese: não pausa (a porta pede a anamnese antes)', () => expect(pausadoAvisoMedico([])).toBe(false))
})

describe('portaDemo (ordem de segurança)', () => {
  const ok = { carregando: false, erro: false, semAnamnese: false, pausadoDemo: false, temMeso: false, confirmado: true }
  it('carregando e erro vêm antes de tudo', () => {
    expect(portaDemo({ ...ok, carregando: true })).toBe('carregando')
    expect(portaDemo({ ...ok, erro: true, temMeso: true })).toBe('erro')
  })
  it('sem anamnese -> anamnese; com sim pendente -> pausa, mesmo com treino já gravado', () => {
    expect(portaDemo({ ...ok, semAnamnese: true })).toBe('anamnese')
    expect(portaDemo({ ...ok, pausadoDemo: true })).toBe('pausa')
    expect(portaDemo({ ...ok, pausadoDemo: true, temMeso: true })).toBe('pausa')
  })
  it('cache ou gravação pendente não autoriza montar: sincronizar até o servidor confirmar', () => {
    expect(portaDemo({ ...ok, confirmado: false })).toBe('sincronizar')
    expect(portaDemo({ ...ok, confirmado: false, temMeso: true })).toBe('treino')
    expect(portaDemo({ ...ok, confirmado: false, pausadoDemo: true })).toBe('pausa')
    expect(portaDemo({ ...ok, confirmado: false, semAnamnese: true })).toBe('anamnese')
  })
  it('liberado: monta o treino; com treino, abre o app', () => {
    expect(portaDemo(ok)).toBe('montar')
    expect(portaDemo({ ...ok, temMeso: true })).toBe('treino')
  })
})

describe('anamnese do lead e virar aluno', () => {
  it('id fixo da anamnese', () => expect(anamneseDemoId('u1')).toBe('a_u1'))
  it('virar aluno com PAR-Q pendente exige confirmação explícita', () => {
    expect(podeVirarAluno(false, false)).toBe(true)
    expect(podeVirarAluno(true, false)).toBe(false)
    expect(podeVirarAluno(true, true)).toBe(true)
  })
})

describe('sugestaoDemo e dores', () => {
  it('usa a anamnese, com limites 2..5', () => {
    expect(sugestaoDemo({ diasSemana: 7, experiencia: 'mais2a', minutos: 'mais60' })).toEqual({ frequencia: 5, nivel: 'avancado', tempoMin: 75 })
    expect(sugestaoDemo({ diasSemana: 1, experiencia: '6ma2a', minutos: 'ate30' })).toEqual({ frequencia: 2, nivel: 'intermediario', tempoMin: 30 })
    expect(sugestaoDemo({})).toEqual({ frequencia: 3, nivel: 'iniciante', tempoMin: 60 })
  })
  it('dores: só articulações conhecidas', () => expect(doresDaAnamnese({ dores: ['joelho', 'outra', 'lombar'] })).toEqual(['joelho', 'lombar']))
  it('sem dores', () => expect(doresDaAnamnese({})).toEqual([]))
})

describe('resumoLead', () => {
  const lead = { demoAte: ts(agora.getTime() + 10 * DIA) }
  it('dias restantes, sem anamnese e sem treino', () => {
    expect(resumoLead(lead, [], false, agora)).toEqual({ diasRestantes: 10, vencido: false, semAnamnese: true, parqPendente: false, temTreino: false })
  })
  it('PAR-Q pendente e com treino', () => {
    const r = resumoLead(lead, [anam({ coracao: true })], true, agora)
    expect(r).toMatchObject({ semAnamnese: false, parqPendente: true, temTreino: true })
  })
  it('vencido', () => {
    expect(resumoLead({ demoAte: ts(agora.getTime() - 1) }, [], false, agora)).toMatchObject({ diasRestantes: null, vencido: true })
    expect(resumoLead({}, [], false, agora).vencido).toBe(true)
  })
})

describe('WhatsApp do coach', () => {
  it('número válido gera link com o texto; inválido ou ausente, null', () => {
    expect(linkWhatsAppCoach('5511999999999', 'Oi & tchau')).toBe('https://wa.me/5511999999999?text=Oi%20%26%20tchau')
    expect(linkWhatsAppCoach('123', 'x')).toBeNull()
    expect(linkWhatsAppCoach(undefined, 'x')).toBeNull()
  })
})

// A regra de mesos (mesoDemoValido em firestore.rules) é fechada: este teste garante que o gerador continua cabendo nela.
describe('treino demo cabe na regra do Firestore', () => {
  const regras = readFileSync('firestore.rules', 'utf8')
  const permitidos = (regras.match(/mesoDemoValido\(d\) \{\s*return d\.keys\(\)\.hasOnly\(\[([^\]]+)\]/)?.[1] ?? '').split(',').map((x) => x.trim().replace(/'/g, ''))

  it('lista de campos da regra encontrada', () => expect(permitidos).toContain('origem'))

  for (const frequencia of [2, 3, 4, 5] as const)
    for (const nivel of ['iniciante', 'intermediario', 'avancado'] as const)
      it(`${frequencia}x ${nivel}`, () => {
        const meso = gerarTreinoDemo({ frequencia, nivel, tempoMin: 90, inicio: '2026-12-01' })
        const doc = { nome: 'Treino demo', ...mesoParaDoc(meso), alunoId: 'u', origem: 'demo', criadoEm: 1, atualizadoEm: 1 }
        for (const k of Object.keys(doc)) expect(permitidos).toContain(k)
        expect(Object.keys(doc.divisao)).toHaveLength(frequencia)
        for (const l of Object.values(doc.divisao)) expect(l.length).toBeLessThanOrEqual(12)
        expect(doc.semanas).toBe(5)
        expect(doc.metodos).toEqual([])
        expect(doc.trocas).toEqual({})
        expect(doc.adicoes).toEqual({})
        expect(doc.progressaoExercicio ?? {}).toEqual({})
        for (const m of [doc.progressao.principais, doc.progressao.auxiliares, doc.progressao.padrao ?? {}]) {
          expect(Object.keys(m).length).toBeLessThanOrEqual(5)
          for (const l of Object.values(m)) expect(l.length).toBeLessThanOrEqual(6)
        }
        expect(doc.dias?.length ?? 0).toBeLessThanOrEqual(5)
        expect(docParaMesoSeguro(doc as never)).not.toBeNull() // slots só { slotId, nome }: passa na conferência estrita do demo
      })
  it('id fixo por lead', () => expect(mesoDemoId('abc')).toBe('demo-abc'))
})
