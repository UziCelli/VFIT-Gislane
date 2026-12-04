import { describe, expect, it, vi } from 'vitest'
import { acessoComCache, appCheckOk, lerPermissao, podeAvisarPagamento, podeAvisarTreino, quemAvisaCoach, ehCoach, registrarAgendamento } from './acesso'

const AGORA = Date.parse('2026-10-01T12:00:00Z')
const perfil = (campos: Record<string, string>) => ({
  fields: Object.fromEntries(
    Object.entries(campos).map(([k, v]) => [k, k === 'pagoAte' ? { timestampValue: v } : { stringValue: v }]),
  ),
})
const resp = (corpo: unknown, status = 200) => Promise.resolve(Response.json(corpo, { status }))
const buscaCom = (corpo: unknown, status = 200) => vi.fn(() => resp(corpo, status)) as unknown as typeof fetch

describe('lerPermissao', () => {
  it('lê o perfil do aluno com o token dele', async () => {
    const buscar = buscaCom(perfil({ papel: 'aluno', status: 'ativo', pagoAte: '2026-10-10T00:00:00Z' }))
    expect(await lerPermissao('u1', 'tok', AGORA, 'forca--app', buscar)).toBe(true)
    const [url, init] = (buscar as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]
    expect(url).toBe('https://firestore.googleapis.com/v1/projects/forca--app/databases/(default)/documents/usuarios/u1')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
  })
  it('lê o perfil no projeto do token (Gislane)', async () => {
    const buscar = buscaCom(perfil({ papel: 'coach' }))
    expect(await lerPermissao('u1', 'tok', AGORA, 'gislane-personal-trainer', buscar)).toBe(true)
    expect((buscar as unknown as { mock: { calls: string[][] } }).mock.calls[0][0]).toMatch(/\/projects\/gislane-personal-trainer\//)
  })
  it('aluno ativo e em dia: permitido', async () => {
    const b = buscaCom(perfil({ papel: 'aluno', status: 'ativo', pagoAte: '2026-10-02T00:00:00Z' }))
    expect(await lerPermissao('u', 't', AGORA, 'forca--app', b)).toBe(true)
  })
  it('coach: permitido, mesmo sem status nem pagoAte', async () => {
    expect(await lerPermissao('u', 't', AGORA, 'forca--app', buscaCom(perfil({ papel: 'coach' })))).toBe(true)
  })
  it('vencido há 3 dias: ainda permitido (tolerância de 7 dias)', async () => {
    const b = buscaCom(perfil({ papel: 'aluno', status: 'ativo', pagoAte: '2026-09-28T12:00:00Z' }))
    expect(await lerPermissao('u', 't', AGORA, 'forca--app', b)).toBe(true)
  })
  it('pagamento vencido há mais de 7 dias: bloqueado', async () => {
    const b = buscaCom(perfil({ papel: 'aluno', status: 'ativo', pagoAte: '2026-09-24T12:00:00Z' }))
    expect(await lerPermissao('u', 't', AGORA, 'forca--app', b)).toBe(false)
  })
  it('aluno inativo, sem pagoAte ou aguardando: bloqueado', async () => {
    const casos: Record<string, string>[] = [
      { papel: 'aluno', status: 'inativo', pagoAte: '2026-12-01T00:00:00Z' },
      { papel: 'aluno', status: 'aguardando' },
      { papel: 'aluno', status: 'ativo' },
      { papel: 'aluno', status: 'ativo', pagoAte: 'lixo' },
    ]
    for (const c of casos) expect(await lerPermissao('u', 't', AGORA, 'forca--app', buscaCom(perfil(c)))).toBe(false)
  })
  it('perfil inexistente ou negado pelas regras: bloqueado', async () => {
    expect(await lerPermissao('u', 't', AGORA, 'forca--app', buscaCom({ error: {} }, 404))).toBe(false)
    expect(await lerPermissao('u', 't', AGORA, 'forca--app', buscaCom({ error: {} }, 403))).toBe(false)
  })
  it('falha de rede ou erro do Firestore: null (não agenda)', async () => {
    const cai = (() => Promise.reject(new TypeError('rede'))) as unknown as typeof fetch
    expect(await lerPermissao('u', 't', AGORA, 'forca--app', cai)).toBeNull()
    expect(await lerPermissao('u', 't', AGORA, 'forca--app', buscaCom({}, 503))).toBeNull()
    expect(await lerPermissao('u', 't', AGORA, 'forca--app', buscaCom({}, 429))).toBeNull()
  })
  it('uid com caracteres estranhos não muda o caminho', async () => {
    const buscar = buscaCom(perfil({ papel: 'coach' }))
    await lerPermissao('a/../b?x', 't', AGORA, 'forca--app', buscar)
    expect((buscar as unknown as { mock: { calls: string[][] } }).mock.calls[0][0]).toMatch(/usuarios\/a%2F\.\.%2Fb%3Fx$/)
  })
})

describe('acessoComCache', () => {
  it('guarda a decisão por 10 min e não lê de novo', async () => {
    const ler = vi.fn(async () => true as boolean | null)
    const a = await acessoComCache(undefined, AGORA, ler)
    expect(a.ok).toBe(true)
    const b = await acessoComCache(a.cache, AGORA + 9 * 60_000, ler)
    expect(b.ok).toBe(true)
    expect(ler).toHaveBeenCalledTimes(1)
    await acessoComCache(b.cache, AGORA + 10 * 60_000 + 1, ler)
    expect(ler).toHaveBeenCalledTimes(2)
  })
  it('também guarda o bloqueio', async () => {
    const ler = vi.fn(async () => false as boolean | null)
    const a = await acessoComCache(undefined, AGORA, ler)
    await acessoComCache(a.cache, AGORA + 1000, ler)
    expect(a.ok).toBe(false)
    expect(ler).toHaveBeenCalledTimes(1)
  })
  it('falha de leitura (null) não vai para o cache', async () => {
    const ler = vi.fn(async () => null as boolean | null)
    const a = await acessoComCache(undefined, AGORA, ler)
    expect(a).toEqual({ ok: null, cache: undefined })
    await acessoComCache(a.cache, AGORA + 1000, ler)
    expect(ler).toHaveBeenCalledTimes(2)
  })
})

describe('registrarAgendamento (limite)', () => {
  it('aceita 30 por minuto e barra o 31º', () => {
    let marcas: number[] = []
    for (let i = 0; i < 30; i++) {
      const r = registrarAgendamento(marcas, AGORA + i)
      expect(r).not.toBeNull()
      marcas = r!
    }
    expect(registrarAgendamento(marcas, AGORA + 30)).toBeNull()
  })
  it('libera de novo quando as marcas saem da janela de 1 min', () => {
    const marcas = Array.from({ length: 30 }, () => AGORA)
    expect(registrarAgendamento(marcas, AGORA + 59_999)).toBeNull()
    expect(registrarAgendamento(marcas, AGORA + 60_000)).toHaveLength(1)
  })
})

describe('podeAvisarTreino', () => {
  const chamadas = (b: typeof fetch) => (b as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls
  it('coach lendo o perfil de um aluno: 200, com o token de quem chama', async () => {
    const b = buscaCom(perfil({ papel: 'aluno', status: 'ativo' }))
    expect(await podeAvisarTreino('forca--app', 'coach1', 'aluno1', 'tok-coach', b)).toBe(200)
    expect(chamadas(b)[0][0]).toMatch(/projects\/forca--app\/.*usuarios\/aluno1$/)
    expect((chamadas(b)[0][1].headers as Record<string, string>).Authorization).toBe('Bearer tok-coach')
  })
  it('usa o projeto do token (Gislane)', async () => {
    const b = buscaCom(perfil({ papel: 'aluno' }))
    expect(await podeAvisarTreino('gislane-personal-trainer', 'c', 'a1', 't', b)).toBe(200)
    expect(chamadas(b)[0][0]).toMatch(/projects\/gislane-personal-trainer\//)
  })
  it('alunoId inválido: 400, sem ler nada', async () => {
    for (const id of [undefined, null, 42, '', 'a/b', '../x', 'a?b', 'a b', 'a:b', '__vapid', 'x'.repeat(129), {}, ['a']]) {
      const b = buscaCom(perfil({ papel: 'aluno' }))
      expect(await podeAvisarTreino('forca--app', 'c', id, 't', b)).toBe(400)
      expect(chamadas(b)).toHaveLength(0)
    }
  })
  it('alunoId igual ao próprio uid: 403, sem ler nada', async () => {
    const b = buscaCom(perfil({ papel: 'coach' }))
    expect(await podeAvisarTreino('forca--app', 'c1', 'c1', 't', b)).toBe(403)
    expect(chamadas(b)).toHaveLength(0)
  })
  it('alvo com papel coach: 403', async () => {
    expect(await podeAvisarTreino('forca--app', 'c1', 'c2', 't', buscaCom(perfil({ papel: 'coach' })))).toBe(403)
  })
  it('quem chama não pode ler o perfil (não é coach) ou ele não existe: 403', async () => {
    expect(await podeAvisarTreino('forca--app', 'a1', 'a2', 't', buscaCom({ error: {} }, 403))).toBe(403)
    expect(await podeAvisarTreino('forca--app', 'a1', 'a2', 't', buscaCom({ error: {} }, 404))).toBe(403)
    expect(await podeAvisarTreino('forca--app', 'a1', 'a2', 't', buscaCom({ error: {} }, 401))).toBe(403)
  })
  it('falha de rede ou erro do Firestore: 503', async () => {
    const cai = (() => Promise.reject(new TypeError('rede'))) as unknown as typeof fetch
    expect(await podeAvisarTreino('forca--app', 'c', 'a', 't', cai)).toBe(503)
    expect(await podeAvisarTreino('forca--app', 'c', 'a', 't', buscaCom({}, 500))).toBe(503)
    expect(await podeAvisarTreino('forca--app', 'c', 'a', 't', buscaCom({}, 429))).toBe(503)
  })
})

describe('registrarAgendamento com limite próprio', () => {
  it('3 por 10 min', () => {
    let marcas: number[] = []
    for (let i = 0; i < 3; i++) marcas = registrarAgendamento(marcas, AGORA + i, 3, 600_000)!
    expect(registrarAgendamento(marcas, AGORA + 10, 3, 600_000)).toBeNull()
    expect(registrarAgendamento(marcas, AGORA + 600_000 + 2, 3, 600_000)).toHaveLength(1)
  })
})

describe('X-Firebase-AppCheck', () => {
  const hdr = (b: typeof fetch) => ((b as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0][1].headers as Record<string, string>)
  it('repassa o cabeçalho ao Firestore quando válido', async () => {
    const b = buscaCom(perfil({ papel: 'coach' }))
    await lerPermissao('u', 'tok', AGORA, 'forca--app', b, 'ac-token_1.x')
    expect(hdr(b)['X-Firebase-AppCheck']).toBe('ac-token_1.x')
    expect(hdr(b).Authorization).toBe('Bearer tok')
  })
  it('ausente: chamada igual à de antes', async () => {
    const b = buscaCom(perfil({ papel: 'coach' }))
    await lerPermissao('u', 'tok', AGORA, 'forca--app', b)
    expect(hdr(b)).toEqual({ Authorization: 'Bearer tok' })
  })
  it('inválido é ignorado', async () => {
    for (const v of ['', 'a b', 'a\nb', 'x'.repeat(4097), 5, null]) {
      const b = buscaCom(perfil({ papel: 'coach' }))
      await lerPermissao('u', 'tok', AGORA, 'forca--app', b, v as string)
      expect(hdr(b)).toEqual({ Authorization: 'Bearer tok' })
    }
    expect(appCheckOk('x'.repeat(4096))).toBeDefined()
  })
  it('/treino-pronto também repassa', async () => {
    const b = buscaCom(perfil({ papel: 'aluno' }))
    await podeAvisarTreino('forca--app', 'c', 'a1', 't', b, 'ac')
    expect(hdr(b)['X-Firebase-AppCheck']).toBe('ac')
  })
})

describe('quemAvisaCoach', () => {
  const emDia = { papel: 'aluno', status: 'ativo', pagoAte: '2026-10-10T00:00:00Z', nome: 'Ana' }
  it('aluno ativo e em dia: devolve o nome lido do perfil (com o token dele)', async () => {
    const b = buscaCom(perfil(emDia))
    expect(await quemAvisaCoach('forca--app', 'u1', 'concluiu', 'tok', AGORA, b)).toEqual({ nome: 'Ana' })
    const [url, init] = (b as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0]
    expect(url).toMatch(/usuarios\/u1$/)
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok')
  })
  it('aluno bloqueado ou vencido: só o "Já paguei" passa', async () => {
    for (const p of [{ ...emDia, status: 'bloqueado' }, { ...emDia, pagoAte: '2026-09-01T00:00:00Z' }]) {
      expect(await quemAvisaCoach('forca--app', 'u1', 'concluiu', 't', AGORA, buscaCom(perfil(p)))).toBe(403)
      expect(await quemAvisaCoach('forca--app', 'u1', 'comentou', 't', AGORA, buscaCom(perfil(p)))).toBe(403)
      expect(await quemAvisaCoach('forca--app', 'u1', 'pagou', 't', AGORA, buscaCom(perfil(p)))).toEqual({ nome: 'Ana' })
    }
  })
  it('coach ou perfil sem papel de aluno: 403', async () => {
    expect(await quemAvisaCoach('forca--app', 'u1', 'pagou', 't', AGORA, buscaCom(perfil({ papel: 'coach', nome: 'V' })))).toBe(403)
    expect(await quemAvisaCoach('forca--app', 'u1', 'pagou', 't', AGORA, buscaCom({}))).toBe(403)
  })
  it('perfil negado ou inexistente: 403; falha de leitura: 503', async () => {
    expect(await quemAvisaCoach('forca--app', 'u1', 'pagou', 't', AGORA, buscaCom({}, 403))).toBe(403)
    expect(await quemAvisaCoach('forca--app', 'u1', 'pagou', 't', AGORA, buscaCom({}, 404))).toBe(403)
    expect(await quemAvisaCoach('forca--app', 'u1', 'pagou', 't', AGORA, buscaCom({}, 500))).toBe(503)
  })
})

describe('ehCoach', () => {
  it('só com papel coach lido do próprio perfil', async () => {
    expect(await ehCoach('forca--app', 'c1', 't', buscaCom(perfil({ papel: 'coach' })))).toBe(true)
    expect(await ehCoach('forca--app', 'c1', 't', buscaCom(perfil({ papel: 'aluno' })))).toBe(false)
  })
  it('negado ou sem resposta: não é coach', async () => {
    expect(await ehCoach('forca--app', 'c1', 't', buscaCom({}, 403))).toBe(false)
    expect(await ehCoach('forca--app', 'c1', 't', buscaCom({}, 500))).toBe(false)
  })
})

describe('podeAvisarPagamento', () => {
  it('coach: devolve o vencimento (dia de Brasília) lido do perfil do aluno', async () => {
    const b = buscaCom(perfil({ papel: 'aluno', pagoAte: '2026-11-05T02:59:59.999Z' })) // 04/11 23:59 em Brasília
    expect(await podeAvisarPagamento('forca--app', 'c1', 'a1', 'tok', AGORA, b)).toEqual({ venc: '2026-11-04' })
  })
  it('vencimento no passado ou ausente: avisa sem data', async () => {
    expect(await podeAvisarPagamento('forca--app', 'c1', 'a1', 't', AGORA, buscaCom(perfil({ papel: 'aluno', pagoAte: '2026-09-01T00:00:00Z' })))).toEqual({})
    expect(await podeAvisarPagamento('forca--app', 'c1', 'a1', 't', AGORA, buscaCom(perfil({ papel: 'aluno' })))).toEqual({})
  })
  it('mesmas barreiras do treino pronto: id inválido, próprio uid, alvo coach, sem permissão, falha de rede', async () => {
    expect(await podeAvisarPagamento('forca--app', 'c1', 'a/b', 't', AGORA, buscaCom(perfil({})))).toBe(400)
    expect(await podeAvisarPagamento('forca--app', 'c1', 'c1', 't', AGORA, buscaCom(perfil({})))).toBe(403)
    expect(await podeAvisarPagamento('forca--app', 'c1', 'c2', 't', AGORA, buscaCom(perfil({ papel: 'coach' })))).toBe(403)
    expect(await podeAvisarPagamento('forca--app', 'a1', 'a2', 't', AGORA, buscaCom({ error: {} }, 403))).toBe(403)
    expect(await podeAvisarPagamento('forca--app', 'c1', 'a1', 't', AGORA, buscaCom({ error: {} }, 500))).toBe(503)
  })
})
