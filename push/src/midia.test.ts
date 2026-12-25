import { describe, expect, it } from 'vitest'
import { assinar, conferir, faixa, faltando, idOk, LINK_MS, lerCampos, lerMidia, limitarFaixa, marcarPronto, MAX_BYTES, MAX_RESPOSTA, PARTE, partesDe, podeApagar, retomar, tamanhoParte, validarInicio, mesoOficial, midiaOficial, publicarOrientacao, tokenTecnicoEmulador, type Meta } from './midia'

const ID = 'AbCdEfGhIjKlMnOpQrSt'
const chave = () => crypto.subtle.importKey('raw', new Uint8Array(32).fill(7), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])

describe('validarInicio', () => {
  it('aceita id de 20 letras/números, tamanho até 50 MB e vídeo mp4/webm/mov', () => {
    expect(validarInicio({ id: ID, bytes: 1000, mime: 'video/mp4' })).toEqual({ id: ID, bytes: 1000, mime: 'video/mp4' })
    expect(validarInicio({ id: ID, bytes: MAX_BYTES, mime: 'video/quicktime' })).not.toBeNull()
  })
  it('recusa id estranho, tamanho 0/fracionado/grande demais e tipo que não é vídeo', () => {
    for (const c of [
      { id: '../x', bytes: 10, mime: 'video/mp4' },
      { id: ID, bytes: 0, mime: 'video/mp4' },
      { id: ID, bytes: 1.5, mime: 'video/mp4' },
      { id: ID, bytes: MAX_BYTES + 1, mime: 'video/mp4' },
      { id: ID, bytes: 10, mime: 'text/html' },
      null,
    ])
      expect(validarInicio(c)).toBeNull()
  })
  it('idOk', () => {
    expect(idOk(ID)).toBe(true)
    expect(idOk(ID + 'a')).toBe(false)
    expect(idOk('AbCdEfGhIjKlMnOpQr/t')).toBe(false)
  })
})

describe('partes', () => {
  it('divide em partes de 1 MiB; a última pode ser menor', () => {
    expect(partesDe(1)).toBe(1)
    expect(partesDe(PARTE)).toBe(1)
    expect(partesDe(PARTE + 1)).toBe(2)
    expect(tamanhoParte(PARTE + 10, 0)).toBe(PARTE)
    expect(tamanhoParte(PARTE + 10, 1)).toBe(10)
  })
  it('faltando: retomar envia só o que não chegou', () => {
    expect(faltando({ partes: 4, recebidas: [0, 2] })).toEqual([1, 3])
    expect(faltando({ partes: 2, recebidas: [1, 0] })).toEqual([])
  })
})

describe('faixa (Range)', () => {
  it('sem Range = arquivo inteiro', () => expect(faixa(null, 100)).toBeNull())
  it('formatos aceitos', () => {
    expect(faixa('bytes=0-9', 100)).toEqual({ inicio: 0, fim: 9 })
    expect(faixa('bytes=90-', 100)).toEqual({ inicio: 90, fim: 99 })
    expect(faixa('bytes=-10', 100)).toEqual({ inicio: 90, fim: 99 })
    expect(faixa('bytes=50-500', 100)).toEqual({ inicio: 50, fim: 99 })
  })
  it('inválidos = 416', () => {
    for (const r of ['bytes=100-', 'bytes=5-1', 'bytes=-0', 'bytes=-', 'items=0-1', 'bytes=0-1,3-4']) expect(faixa(r, 100)).toBe('invalida')
  })
  it('resposta limitada a 8 MiB', () => expect(limitarFaixa({ inicio: 0, fim: 50 * PARTE })).toEqual({ inicio: 0, fim: MAX_RESPOSTA - 1 }))
})

describe('link assinado', () => {
  it('confere projeto, id e validade; recusa adulterado, vencido ou longo demais', async () => {
    const k = await chave()
    const agora = 1_000_000
    const exp = agora + LINK_MS
    const sig = await assinar(k, 'forca--app', ID, exp)
    expect(await conferir(k, 'forca--app', ID, String(exp), sig, agora)).toBe('forca--app')
    // outra marca, outro vídeo, validade mexida, vencido, além de 10 min
    expect(await conferir(k, 'gislane-personal-trainer', ID, String(exp), sig, agora)).toBeNull()
    expect(await conferir(k, 'forca--app', 'ZbCdEfGhIjKlMnOpQrSt', String(exp), sig, agora)).toBeNull()
    expect(await conferir(k, 'forca--app', ID, String(exp - 1), sig, agora)).toBeNull()
    expect(await conferir(k, 'forca--app', ID, String(exp), sig, exp + 1)).toBeNull()
    const longe = agora + LINK_MS + 1
    expect(await conferir(k, 'forca--app', ID, String(longe), await assinar(k, 'forca--app', ID, longe), agora)).toBeNull()
    expect(await conferir(k, 'forca--app', ID, String(exp), 'lixo!', agora)).toBeNull()
  })
})

describe('Firestore com o token de quem chama', () => {
  const campos = { alunoId: { stringValue: 'ana' }, autor: { stringValue: 'ana' }, tipo: { stringValue: 'execucao' }, status: { stringValue: 'enviando' }, bytes: { integerValue: '123' } }
  it('lerCampos exige tipo, uids e bytes', () => {
    expect(lerCampos(campos)).toEqual({ alunoId: 'ana', autor: 'ana', tipo: 'execucao', status: 'enviando', bytes: 123 })
    expect(lerCampos({ ...campos, tipo: { stringValue: 'foto' } })).toBe(false)
    expect(lerCampos({ ...campos, autor: { stringValue: 'a/b' } })).toBe(false)
  })
  it('lerMidia: 403/404 = sem permissão; 500/rede = não sabe; usa o token e o projeto do pedido', async () => {
    const urls: string[] = []
    const ok = (async (u: string, i: RequestInit) => {
      urls.push(`${u} ${(i.headers as Record<string, string>).Authorization}`)
      return Response.json({ fields: campos })
    }) as unknown as typeof fetch
    expect(await lerMidia('gislane-personal-trainer', ID, 'tok', ok)).toMatchObject({ alunoId: 'ana' })
    expect(urls[0]).toBe(`https://firestore.googleapis.com/v1/projects/gislane-personal-trainer/databases/(default)/documents/midias/${ID} Bearer tok`)
    for (const [s, esperado] of [[403, false], [404, false], [500, null]] as const)
      expect(await lerMidia('forca--app', ID, 'tok', (async () => new Response('', { status: s })) as unknown as typeof fetch)).toBe(esperado)
    expect(await lerMidia('forca--app', ID, 'tok', (async () => { throw new Error('rede') }) as unknown as typeof fetch)).toBeNull()
  })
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

describe('retomar envio', () => {
  const meta = (x: Partial<Meta>): Meta => ({
    projeto: 'forca--app', id: ID, autor: 'ana', alunoId: 'ana', tipo: 'execucao', bytes: 3 * PARTE, mime: 'video/mp4',
    partes: 3, recebidas: [0], criadoEm: 0, completo: false, avisado: false, ...x,
  })
  it('mesmo arquivo do mesmo autor devolve só as partes que faltam', () => {
    expect(retomar(meta({}), { autor: 'ana', bytes: 3 * PARTE, mime: 'video/mp4' })).toEqual({ faltam: [1, 2] })
  })
  it('já completo: nada a reenviar, o app só repete a confirmação', () => {
    expect(retomar(meta({ recebidas: [0, 1, 2], completo: true }), { autor: 'ana', bytes: 3 * PARTE, mime: 'video/mp4' })).toEqual({ faltam: [] })
  })
  it('outro autor, tamanho ou formato é outro arquivo', () => {
    expect(retomar(meta({}), { autor: 'bia', bytes: 3 * PARTE, mime: 'video/mp4' })).toBe('conflito')
    expect(retomar(meta({}), { autor: 'ana', bytes: 2 * PARTE, mime: 'video/mp4' })).toBe('conflito')
    expect(retomar(meta({}), { autor: 'ana', bytes: 3 * PARTE, mime: 'video/webm' })).toBe('conflito')
  })
})

describe('podeApagar', () => {
  it('autor cancela só envio não confirmado; coach apaga o de outra pessoa; aluno estranho não', () => {
    expect(podeApagar({ autor: 'ana', status: 'enviando' }, 'ana', false)).toBe(200)
    expect(podeApagar({ autor: 'ana', status: 'pronto' }, 'ana', false)).toBe(409)
    expect(podeApagar({ autor: 'coach', status: 'pronto' }, 'coach', true)).toBe(409)
    expect(podeApagar({ autor: 'ana', status: 'pronto' }, 'coach', true)).toBe(200)
    expect(podeApagar({ autor: 'ana', status: 'enviando' }, 'bia', false)).toBe(403)
  })
})
