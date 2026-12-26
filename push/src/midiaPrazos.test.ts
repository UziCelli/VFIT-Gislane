import { describe, expect, it } from 'vitest'
import * as base from './midia'
import { lerCampos, marcarPronto, mesoOficial, midiaOficial, publicarOrientacao, tokenTecnicoEmulador } from './midiaPrazos'
import { ORFAO_MS, RETENCAO_DIAS } from './prazos'

const ID = 'AbCdEfGhIjKlMnOpQrSt'

it('prazos comuns iguais aos do Worker de produção', () => {
  expect([ORFAO_MS, RETENCAO_DIAS]).toEqual([base.ORFAO_MS, base.RETENCAO_DIAS])
})

describe('publicação', () => {
  it('marcarPronto grava só status com a hora do servidor, exige o documento e devolve o commitTime', async () => {
    let corpo: any
    const f = (async (_u: string, i: RequestInit) => ((corpo = JSON.parse(i.body as string)), Response.json({ commitTime: '2026-12-22T12:00:00.500Z' }))) as unknown as typeof fetch
    expect(await marcarPronto('forca--app', ID, 'tok', f)).toBe(Date.parse('2026-12-22T12:00:00.500Z'))
    const w = corpo.writes[0]
    expect(w.updateMask.fieldPaths).toEqual(['status'])
    expect(w.update.fields).toEqual({ status: { stringValue: 'pronto' } })
    expect(w.updateTransforms).toEqual([{ fieldPath: 'prontoEm', setToServerValue: 'REQUEST_TIME' }])
    expect(w.currentDocument).toEqual({ exists: true })
    expect(await marcarPronto('forca--app', ID, 'tok', (async () => new Response('', { status: 403 })) as unknown as typeof fetch)).toBeNull()
    expect(await marcarPronto('forca--app', ID, 'tok', (async () => Response.json({})) as unknown as typeof fetch)).toBeNull()
  })
})

const s = (v: string) => ({ stringValue: v })
const responde = (r: () => Response | Promise<Response>) => (async () => r()) as unknown as typeof fetch

describe('prazos no Firestore', () => {
  it('lerCampos traz os vínculos e os horários do servidor', () => {
    const base = { tipo: s('execucao'), alunoId: s('ana'), autor: s('ana'), status: s('pronto'), bytes: { integerValue: '10' } }
    expect(lerCampos({
      ...base, exercicioId: s('supino'), sessao: { mapValue: { fields: { mesoId: s('m1') } } }, respondeA: s(ID),
      prontoEm: { timestampValue: '2026-12-22T12:00:00Z' }, primeiraRespostaEm: { timestampValue: '2026-12-23T12:00:00Z' }, primeiraRespostaId: s(ID),
    })).toEqual({
      tipo: 'execucao', alunoId: 'ana', autor: 'ana', status: 'pronto', bytes: 10, exercicioId: 'supino', mesoId: 'm1', respondeA: ID,
      prontoEm: Date.parse('2026-12-22T12:00:00Z'), primeiraRespostaEm: Date.parse('2026-12-23T12:00:00Z'), primeiraRespostaId: ID,
    })
  })

  const nome = (c: string) => `projects/forca--app/databases/(default)/documents/${c}`
  const achado = (c: string, fields: object) => responde(() => Response.json([{ found: { name: nome(c), fields, updateTime: '2026-12-10T00:00:00.123456Z' } }]))

  it('leitura oficial: só `missing` com o nome exato é inexistente; o resto é incerto', async () => {
    let corpo: any
    const f = (async (_u: string, i: RequestInit) => ((corpo = JSON.parse(i.body as string)), Response.json([{ missing: nome('mesos/m1') }]))) as unknown as typeof fetch
    expect(await mesoOficial('forca--app', 'm1', 'tok', f)).toBe('inexistente')
    expect(corpo).toEqual({ documents: [nome('mesos/m1')] })
    for (const status of [401, 403, 404, 500]) expect(await mesoOficial('forca--app', 'm1', 'tok', responde(() => new Response('', { status })))).toBeNull()
    for (const j of [{}, [], [{ missing: nome('mesos/m2') }], [{ found: { name: nome('mesos/m2'), fields: {} } }]])
      expect(await mesoOficial('forca--app', 'm1', 'tok', responde(() => Response.json(j)))).toBeNull()
    expect(await mesoOficial('forca--app', 'm1', 'tok', responde(() => Promise.reject(new Error('rede'))))).toBeNull()
  })

  it('mesoOficial: fim do ciclo e updateTime; sem aluno ou data válida é malformado', async () => {
    const fields = { alunoId: s('ana'), inicio: s('2026-12-07'), semanas: { integerValue: '3' } }
    expect(await mesoOficial('forca--app', 'm1', 'tok', achado('mesos/m1', fields))).toEqual({ alunoId: 'ana', fim: Date.parse('2026-12-28T03:00:00Z'), editadoEm: Date.parse('2026-12-10T00:00:00.123456Z') })
    for (const ruim of [{ alunoId: s('ana') }, { ...fields, alunoId: s('') }]) expect(await mesoOficial('forca--app', 'm1', 'tok', achado('mesos/m1', ruim))).toBe('malformado')
  })

  it('midiaOficial: "pronto" sem hora, resposta pela metade ou status estranho são incertos', async () => {
    const base = { tipo: s('execucao'), alunoId: s('ana'), autor: s('ana'), status: s('enviando'), bytes: { integerValue: '10' } }
    const ler = (fields: object) => midiaOficial('forca--app', ID, 'tok', achado(`midias/${ID}`, fields))
    expect(await ler(base)).toMatchObject({ status: 'enviando' })
    for (const ruim of [{ status: s('pronto') }, { status: s('outro') }, { primeiraRespostaId: s(ID) }, { respondeA: s('../x') }]) expect(await ler({ ...base, ...ruim })).toBeNull()
  })

  it('publicarOrientacao: um commit só, com a primeira resposta junto quando há execução', async () => {
    let corpo: any
    const f = (async (_u: string, i: RequestInit) => ((corpo = JSON.parse(i.body as string)), Response.json({ commitTime: '2026-12-22T12:00:00Z' }))) as unknown as typeof fetch
    expect(await publicarOrientacao('forca--app', ID, 'ZbCdEfGhIjKlMnOpQrSt', 'tok', f)).toBe(Date.parse('2026-12-22T12:00:00Z'))
    const [ori, exec] = corpo.writes
    expect(ori.update.name.endsWith(`/midias/${ID}`)).toBe(true)
    expect(ori.updateMask.fieldPaths).toEqual(['status'])
    expect(ori.updateTransforms).toEqual([{ fieldPath: 'prontoEm', setToServerValue: 'REQUEST_TIME' }])
    expect(ori.currentDocument).toEqual({ exists: true })
    expect(exec.update.fields).toEqual({ primeiraRespostaId: s(ID), respondida: { booleanValue: true } })
    expect(exec.updateMask.fieldPaths).toEqual(['primeiraRespostaId', 'respondida'])
    expect(exec.updateTransforms).toEqual([{ fieldPath: 'primeiraRespostaEm', setToServerValue: 'REQUEST_TIME' }])
    expect(exec.currentDocument).toEqual({ exists: true })
    await publicarOrientacao('forca--app', ID, null, 'tok', f)
    expect(corpo.writes).toHaveLength(1)
    for (const status of [400, 403, 404, 409]) expect(await publicarOrientacao('forca--app', ID, null, 'tok', responde(() => new Response('', { status })))).toBe('recusado')
    expect(await publicarOrientacao('forca--app', ID, null, 'tok', responde(() => new Response('', { status: 503 })))).toBeNull()
    expect(await publicarOrientacao('forca--app', ID, null, 'tok', responde(() => Promise.reject(new Error('rede'))))).toBeNull()
  })

  it('token técnico do emulador: sem assinatura, preso ao projeto da marca, 1 h', () => {
    const [h, p, assinatura] = tokenTecnicoEmulador('gislane-personal-trainer', 1000).split('.')
    const abrir = (x: string) => JSON.parse(Buffer.from(x, 'base64url').toString())
    expect(abrir(h)).toEqual({ alg: 'none', typ: 'JWT' })
    expect(abrir(p)).toMatchObject({
      aud: 'gislane-personal-trainer', iss: 'https://securetoken.google.com/gislane-personal-trainer', sub: 'servico-midia',
      servicoMidia: true, iat: 1000, exp: 4600, firebase: { sign_in_provider: 'custom' },
    })
    expect(assinatura).toBe('')
  })
})
