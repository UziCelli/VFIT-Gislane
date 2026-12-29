import { describe, expect, it } from 'vitest'
import { ciente } from './avisoAtraso'

const TREINO = '/treino/m/1/1'
const lido = { lendo: false, falhou: false, semRegistroNoAparelho: false, semInternet: false, rotaTreino: TREINO }

describe('botão "Ciente" do aviso de atraso', () => {
  it('com tudo lido, leva ao treino de hoje; sem treino (ou sem ciclo), ao app', () => {
    expect(ciente(lido)).toEqual({ ligado: true, rota: TREINO })
    expect(ciente({ ...lido, rotaTreino: null })).toEqual({ ligado: true, rota: '/' })
  })
  it('lendo (inclusive na troca de ciclo): desligado e nunca com rota de treino', () => {
    expect(ciente({ ...lido, lendo: true })).toEqual({ ligado: false, rota: '/' })
  })
  it('sem internet e sem resposta: liga e leva ao app', () => {
    expect(ciente({ ...lido, lendo: true, semInternet: true })).toEqual({ ligado: true, rota: '/' })
  })
  it('sem internet com os registros no aparelho: leva ao treino', () => {
    expect(ciente({ ...lido, semInternet: true })).toEqual({ ligado: true, rota: TREINO })
  })
  it('erro ao ler os registros: não dá para saber o treino', () => {
    expect(ciente({ ...lido, falhou: true })).toEqual({ ligado: true, rota: '/' })
  })
  it('nenhum registro no aparelho, sem confirmação do servidor: não dá para saber o treino', () => {
    expect(ciente({ ...lido, semRegistroNoAparelho: true })).toEqual({ ligado: true, rota: '/' })
  })
})
