import { describe, expect, it } from 'vitest'
import { ADIAR, aplicarAcao, acaoConviteOk, contar, decidirApp, decidirPush, ENTRE_ABORDAGENS, MAX_ABORDAGENS, noPublico, PAUSA_RESPOSTA, CICLO, pularPesquisa, type EstadoConvite } from './convite'

const DIA = 86_400_000
const T0 = Date.parse('2026-12-14T15:00:00Z') // 12h em Brasília
const pronto: EstadoConvite = { treinos: 2 }

describe('convite: quando pode convidar', () => {
  it('só depois de 2 treinos concluídos', () => {
    expect(decidirApp({ treinos: 1 }, {}, T0)).toMatchObject({ pode: false, motivo: 'poucos-treinos' })
    expect(decidirApp(pronto, {}, T0)).toMatchObject({ pode: true, nova: true })
  })

  it('nunca durante o treino', () => {
    expect(decidirApp(pronto, { iniciouEm: T0 - 3600_000 }, T0).motivo).toBe('treinando')
    expect(decidirApp(pronto, { descansoPendente: true }, T0).motivo).toBe('treinando')
    expect(decidirApp(pronto, { iniciouEm: T0 - 3600_000, concluiuEm: T0 - 60_000 }, T0).pode).toBe(true)
    expect(decidirApp(pronto, { iniciouEm: T0 - 4 * 3600_000 }, T0).pode).toBe(true) // esqueceu de concluir
  })

  it('o mesmo convite fica aberto 3 dias sem contar de novo', () => {
    const d = decidirApp(pronto, {}, T0)
    const depois = decidirApp(d.estado, {}, T0 + DIA)
    expect(depois).toMatchObject({ pode: true, nova: false })
    expect(depois.estado.ciclo?.n).toBe(1)
  })

  it('no máximo 2 abordagens por ciclo de 60 dias, com 7 dias entre elas', () => {
    const e1 = decidirApp(pronto, {}, T0).estado
    expect(decidirApp(e1, {}, T0 + 5 * DIA)).toMatchObject({ pode: false, motivo: 'limite' })
    const e2 = decidirApp(e1, {}, T0 + ENTRE_ABORDAGENS)
    expect(e2).toMatchObject({ pode: true, nova: true })
    expect(e2.estado.ciclo?.n).toBe(MAX_ABORDAGENS)
    expect(decidirApp(e2.estado, {}, T0 + 20 * DIA).motivo).toBe('limite')
    expect(decidirApp(e2.estado, {}, T0 + CICLO)).toMatchObject({ pode: true, nova: true }) // ciclo novo
  })

  it('push não sai no dia de aviso de mensalidade nem com o convite do app aberto', () => {
    expect(decidirPush(pronto, { prioritarioEm: T0 - 3600_000 }, T0).motivo).toBe('prioritario')
    expect(decidirPush(pronto, { prioritarioEm: T0 - DIA }, T0).pode).toBe(true)
    const aberto = decidirApp(pronto, {}, T0).estado
    expect(decidirPush(aberto, {}, T0 + DIA).pode).toBe(false)
  })
})

describe('convite: ações do aluno', () => {
  it('responder ou pausar = 60 dias sem convite', () => {
    for (const acao of ['respondeu', 'pausar'] as const) {
      const e = aplicarAcao(pronto, acao, T0)
      expect(e.pausaAte).toBe(T0 + PAUSA_RESPOSTA)
      expect(decidirApp(e, {}, T0 + 59 * DIA).motivo).toBe('pausa')
      expect(decidirApp(e, {}, T0 + PAUSA_RESPOSTA).pode).toBe(true)
    }
  })

  it('"Agora não" = 14 dias e sem lembrete neste ciclo', () => {
    const aberto = decidirApp(pronto, {}, T0).estado
    const e = aplicarAcao(aberto, 'agora-nao', T0)
    expect(decidirApp(e, {}, T0 + 13 * DIA).motivo).toBe('adiado')
    expect(decidirApp(e, {}, T0 + ADIAR).motivo).toBe('limite')
    expect(decidirApp(e, {}, T0 + CICLO).pode).toBe(true)
  })

  it('"Não me convide" vale até reativar; reativar não zera a pausa', () => {
    const e = aplicarAcao(pronto, 'nao-convidar', T0)
    expect(decidirApp(e, {}, T0 + 400 * DIA).motivo).toBe('recusou')
    const pausado = aplicarAcao(aplicarAcao(pronto, 'respondeu', T0), 'nao-convidar', T0)
    const r = aplicarAcao(pausado, 'reativar', T0 + DIA)
    expect(r.recusou).toBeUndefined()
    expect(decidirApp(r, {}, T0 + DIA).motivo).toBe('pausa')
  })

  it('só aceita as ações conhecidas', () => {
    expect(acaoConviteOk('abordar')).toBe(true)
    expect(acaoConviteOk('apagar')).toBe(false)
  })
})

describe('convite: público e contagem', () => {
  it('piloto vazio não convida ninguém; todos convida qualquer aluno', () => {
    expect(noPublico(null, 'a')).toBe(false)
    expect(noPublico({ publico: 'piloto', piloto: [] }, 'a')).toBe(false)
    expect(noPublico({ publico: 'piloto', piloto: ['a'] }, 'a')).toBe(true)
    expect(noPublico({ publico: 'todos' }, 'z')).toBe(true)
  })

  it('conta só totais', () => {
    expect(contar(contar(undefined, 'push'), 'push')).toEqual({ push: 2 })
  })
})

describe('convite: pesquisa mensal antiga segue as escolhas do aluno', () => {
  const agora = 1_000 * CICLO
  it('pula com recusa, pausa ou adiamento e logo depois de um convite', () => {
    expect(pularPesquisa({}, agora)).toBe(false)
    expect(pularPesquisa({ recusou: true }, agora)).toBe(true)
    expect(pularPesquisa({ pausaAte: agora + 1 }, agora)).toBe(true)
    expect(pularPesquisa({ adiadoAte: agora + 1 }, agora)).toBe(true)
    expect(pularPesquisa({ pausaAte: agora - 1, adiadoAte: agora - 1 }, agora)).toBe(false)
    expect(pularPesquisa({ ciclo: { inicio: agora - 1, n: 1, ultima: agora - 1 } }, agora)).toBe(true)
    expect(pularPesquisa({ ciclo: { inicio: agora - ENTRE_ABORDAGENS, n: 1, ultima: agora - ENTRE_ABORDAGENS } }, agora)).toBe(false)
  })
})
