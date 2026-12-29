import { describe, expect, it } from 'vitest'
import { rotaCiente } from './avisoAtraso'

const TREINO = '/treino/m/1/1'
const certa = { carregando: false, cache: false, pendente: false, erro: null }
const base = { mesos: certa, registros: certa, lidoDe: 'ana|m', de: 'ana|m', rotaTreino: TREINO }

describe('para onde leva o "Ciente" do aviso de atraso', () => {
  it('as duas consultas confirmadas pelo servidor: treino de hoje', () => {
    expect(rotaCiente(base)).toBe(TREINO)
  })
  it('sem treino por fazer ou sem ciclo atual: app', () => {
    expect(rotaCiente({ ...base, rotaTreino: null })).toBe('/')
  })
  it('cache com registros, mas incompleto (o de hoje foi feito em outro aparelho): app, antes e depois do servidor', () => {
    expect(rotaCiente({ ...base, registros: { ...certa, cache: true } })).toBe('/')
    expect(rotaCiente({ ...base, rotaTreino: null })).toBe('/') // chegou o do servidor: já feito
  })
  it.each([
    ['registros pendentes', { registros: { ...certa, pendente: true } }],
    ['registros lendo', { registros: { ...certa, carregando: true } }],
    ['erro nos registros', { registros: { ...certa, erro: new Error('x') } }],
    ['mesos em cache', { mesos: { ...certa, cache: true } }],
    ['mesos pendentes', { mesos: { ...certa, pendente: true } }],
    ['mesos lendo', { mesos: { ...certa, carregando: true } }],
    ['erro nos mesos', { mesos: { ...certa, erro: new Error('x') } }],
    ['dados ainda do aluno anterior', { de: 'bia|m' }],
    ['dados ainda do ciclo anterior', { de: 'ana|n' }],
    ['nada lido ainda', { lidoDe: undefined }],
  ])('%s: app', (_, mudou) => {
    expect(rotaCiente({ ...base, ...mudou })).toBe('/')
  })
})
