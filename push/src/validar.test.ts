import { describe, expect, it } from 'vitest'
import { b64u } from './b64'
import { alvosDe, comAparelho, endpointOk, semAparelho, validarEsquecer, type Fixa, inicioDoDiaBrasilia, nomeAgenda, nomeTarefas, pularTarefa, nomeDO, passoAgenda, prefixoAgenda, uidOk, validarAvisos, chavesDoDia, validarDesligados, validarRecado, validarAlunoIds, tipoCoachOk, nomeLimpo, nomeCoaches, validarFimEm, validarInscricao, validarDetalhe, nomeCampanha, ehCampanha, campanhaLigada, filtrarCampanha, validarCampanha, mudarCampanha, mudarPublico, respostaCampanha, HISTORICO_CAMPANHA } from './validar'

const p256dh = b64u(new Uint8Array([4, ...new Array(64).fill(7)]))
const auth = b64u(new Uint8Array(16).fill(9))
const boa = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh, auth } }

describe('validarInscricao', () => {
  it('aceita inscrição de serviços de push conhecidos', () => {
    expect(validarInscricao(boa)).not.toBeNull()
    for (const e of [
      'https://web.push.apple.com/QAbc',
      'https://updates.push.services.mozilla.com/wpush/v2/xyz',
      'https://wns2-par02p.notify.windows.com/w/?token=1',
    ])
      expect(validarInscricao({ ...boa, endpoint: e })).not.toBeNull()
  })
  it('rejeita endpoint que não é https ou não é de serviço de push', () => {
    for (const e of [
      'http://fcm.googleapis.com/x',
      'https://exemplo.com/x',
      'https://evil.com/fcm.googleapis.com',
      'https://fcm.googleapis.com.evil.com/x',
      'https://user:pw@fcm.googleapis.com/x',
      'lixo',
      '',
    ])
      expect(validarInscricao({ ...boa, endpoint: e })).toBeNull()
  })
  it('rejeita chaves com tamanho errado', () => {
    expect(validarInscricao({ ...boa, keys: { p256dh: b64u(new Uint8Array(65)), auth } })).toBeNull() // não começa com 0x04
    expect(validarInscricao({ ...boa, keys: { p256dh, auth: b64u(new Uint8Array(8)) } })).toBeNull()
    expect(validarInscricao({ ...boa, keys: { p256dh: 'não-base64!', auth } })).toBeNull()
  })
  it('rejeita formato inválido', () => {
    for (const s of [null, undefined, 1, 'x', {}, { endpoint: boa.endpoint }, { endpoint: 1, keys: boa.keys }]) expect(validarInscricao(s)).toBeNull()
  })
  it('devolve só os campos necessários', () => {
    expect(validarInscricao({ ...boa, extra: 'x' })).toEqual({ endpoint: boa.endpoint, keys: { p256dh, auth } })
  })
})

describe('validarFimEm', () => {
  const agora = 1_800_000_000_000
  it('aceita entre agora+1 s e agora+15 min', () => {
    expect(validarFimEm(agora + 1000, agora)).toBe(true)
    expect(validarFimEm(agora + 15 * 60_000, agora)).toBe(true)
  })
  it('rejeita fora da janela ou não numérico', () => {
    expect(validarFimEm(agora + 999, agora)).toBe(false)
    expect(validarFimEm(agora + 15 * 60_000 + 1, agora)).toBe(false)
    expect(validarFimEm(agora - 5000, agora)).toBe(false)
    for (const v of ['1', null, undefined, NaN, Infinity]) expect(validarFimEm(v, agora)).toBe(false)
  })
})

describe('uidOk e nomeDO', () => {
  it('aceita uid do Firebase e recusa o que poderia colidir ou escapar', () => {
    expect(uidOk('aB3xYz0123456789ABCDEFGH0123')).toBe(true)
    for (const u of ['', '__vapid', 'a:b', 'a/b', 'a b', 'x'.repeat(129), 42, null, undefined]) expect(uidOk(u)).toBe(false)
  })
  it('VFIT = uid puro; Gislane = projeto:uid', () => {
    expect(nomeDO('forca--app', 'u1')).toBe('u1')
    expect(nomeDO('gislane-personal-trainer', 'u1')).toBe('gislane-personal-trainer:u1')
  })
})

describe('validarAvisos', () => {
  const ok = { projeto: 'forca--app', avisos: [{ uid: 'u1', tipo: 'vence-3d' }, { uid: 'u2', tipo: 'vence-hoje' }] }
  it('aceita projeto da lista e os dois tipos', () => {
    expect(validarAvisos(ok)).toEqual({ ...ok, inicio: false })
    expect(validarAvisos({ ...ok, projeto: 'gislane-personal-trainer' })?.projeto).toBe('gislane-personal-trainer')
    expect(validarAvisos({ projeto: 'forca--app', avisos: [] })?.avisos).toEqual([])
  })
  it('aceita 20 e recusa 21', () => {
    const mk = (n: number) => ({ projeto: 'forca--app', avisos: Array.from({ length: n }, (_, i) => ({ uid: `u${i}`, tipo: 'vence-hoje' })) })
    expect(validarAvisos(mk(20))).not.toBeNull()
    expect(validarAvisos(mk(21))).toBeNull()
  })
  it('recusa projeto desconhecido, tipo fora do contrato e uid inválido', () => {
    expect(validarAvisos({ ...ok, projeto: 'outro' })).toBeNull()
    expect(validarAvisos({ ...ok, projeto: undefined })).toBeNull()
    expect(validarAvisos({ ...ok, avisos: [{ uid: 'u1', tipo: 'vencido' }] })).toBeNull()
    expect(validarAvisos({ ...ok, avisos: [{ uid: 'a/b', tipo: 'vence-hoje' }] })).toBeNull()
    expect(validarAvisos({ ...ok, avisos: [{ uid: '__vapid', tipo: 'vence-hoje' }] })).toBeNull()
  })
  it('recusa formatos errados', () => {
    for (const c of [null, 'x', 1, [], {}, { projeto: 'forca--app' }, { projeto: 'forca--app', avisos: {} }, { projeto: 'forca--app', avisos: [null] }]) expect(validarAvisos(c)).toBeNull()
  })
})

describe('validarAvisos: lembrete do treino', () => {
  it('aceita o tipo antes-treino', () => {
    expect(validarAvisos({ projeto: 'forca--app', avisos: [{ uid: 'u1', tipo: 'antes-treino' }] })?.avisos[0].tipo).toBe('antes-treino')
  })
  it('aceita o tipo treino-hoje', () => {
    expect(validarAvisos({ projeto: 'forca--app', avisos: [{ uid: 'u1', tipo: 'treino-hoje' }] })?.avisos[0].tipo).toBe('treino-hoje')
  })
})

describe('validarAvisos: agendado (quando)', () => {
  const agora = 1_800_000_000_000
  const c = (extra: object) => ({ projeto: 'forca--app', avisos: [{ uid: 'u1', tipo: 'treino-hoje' }], ...extra })
  it('sem quando: envio imediato, como antes', () => {
    expect(validarAvisos(c({}), agora)).toEqual({ projeto: 'forca--app', avisos: [{ uid: 'u1', tipo: 'treino-hoje' }], inicio: false })
  })
  it('aceita de 1 min a 36 h à frente e lê inicio', () => {
    expect(validarAvisos(c({ quando: agora + 60_000 }), agora)?.quando).toBe(agora + 60_000)
    expect(validarAvisos(c({ quando: agora + 36 * 3600_000, inicio: true }), agora)).toMatchObject({ quando: agora + 36 * 3600_000, inicio: true })
    expect(validarAvisos(c({ quando: agora + 3600_000, inicio: 'sim' }), agora)?.inicio).toBe(false)
    expect(validarAvisos({ projeto: 'forca--app', avisos: [], quando: agora + 3600_000, inicio: true }, agora)?.avisos).toEqual([])
  })
  it('recusa passado, longe demais e o que não é inteiro', () => {
    for (const quando of [agora, agora - 1, agora + 59_000, agora + 36 * 3600_000 + 1, 1.5, '1800000000000', null, NaN, Infinity]) expect(validarAvisos(c({ quando }), agora)).toBeNull()
  })
})

describe('agenda de avisos', () => {
  const t = 1_800_000_000_000
  const k = (quando: number, id: string) => `${prefixoAgenda(quando)}${id}`
  it('nome e prefixo não colidem com uid nem entre horas', () => {
    expect(nomeAgenda('forca--app')).toBe('__agenda:forca--app')
    expect(uidOk(nomeAgenda('forca--app'))).toBe(false)
    expect(prefixoAgenda(5)).toBe('ag:0000000000005:')
    expect(k(t, 'a').startsWith(prefixoAgenda(t))).toBe(true)
  })
  it('antes da hora: nada dispara e o alarme fica na hora mais próxima', () => {
    expect(passoAgenda([k(t + 5000, 'b'), k(t + 1000, 'a')], t)).toEqual({ disparar: undefined, descartar: [], alarme: t + 1000 })
    expect(passoAgenda([k(t + 5000, 'b')], 0).alarme).toBe(t + 5000)
  })
  it('na hora: dispara um lote por vez e rearma em 1 s enquanto houver lote vencido', () => {
    expect(passoAgenda([k(t, 'b'), k(t, 'a'), k(t + 86400_000, 'c')], t + 10)).toEqual({ disparar: k(t, 'a'), descartar: [], alarme: t + 1010 })
    expect(passoAgenda([k(t, 'b'), k(t + 86400_000, 'c')], t + 2000)).toEqual({ disparar: k(t, 'b'), descartar: [], alarme: t + 86400_000 })
    expect(passoAgenda([k(t, 'b')], t)).toEqual({ disparar: k(t, 'b'), descartar: [], alarme: undefined })
  })
  it('mais de 3 h atrasado ou chave estranha: descarta sem enviar', () => {
    expect(passoAgenda([k(t, 'a'), 'ag:x:1', k(t + 4 * 3600_000, 'b')], t + 3 * 3600_000 + 1)).toEqual({ disparar: undefined, descartar: [k(t, 'a'), 'ag:x:1'], alarme: t + 4 * 3600_000 })
    expect(passoAgenda([], t)).toEqual({ disparar: undefined, descartar: [], alarme: undefined })
  })
  it('início do dia em Brasília (UTC-3)', () => {
    expect(inicioDoDiaBrasilia(Date.parse('2026-10-13T06:47:00-03:00'))).toBe(Date.parse('2026-10-13T00:00:00-03:00'))
    expect(inicioDoDiaBrasilia(Date.parse('2026-10-13T23:59:59-03:00'))).toBe(Date.parse('2026-10-13T00:00:00-03:00'))
    expect(inicioDoDiaBrasilia(Date.parse('2026-10-13T00:00:00-03:00'))).toBe(Date.parse('2026-10-13T00:00:00-03:00'))
  })
})

describe('validarDesligados', () => {
  it('sem o campo: nada desligado', () => {
    expect(validarDesligados(undefined)).toEqual([])
  })
  it('aceita só tipos conhecidos, sem repetir', () => {
    expect(validarDesligados(['lembrete', 'pagou', 'lembrete'])).toEqual(['lembrete', 'pagou'])
    expect(validarDesligados([])).toEqual([])
  })
  it('recusa tipo desconhecido e formato errado', () => {
    for (const v of [['descanso'], ['x'], [1], 'lembrete', {}, null, Array(20).fill('pagou')]) expect(validarDesligados(v)).toBeNull()
  })
})

describe('tipoCoachOk', () => {
  it('só os avisos do aluno para o coach', () => {
    for (const t of ['iniciou', 'concluiu', 'comentou', 'cardio', 'checkin', 'pagou', 'remarcou', 'avaliacao', 'desmarcou', 'reposicao']) expect(tipoCoachOk(t)).toBe(true)
    for (const t of ['treino', 'recado', 'lembrete', '', null, 1, undefined]) expect(tipoCoachOk(t)).toBe(false)
  })
})

describe('validarAlunoIds', () => {
  it('aceita de 1 a 15 uids e tira repetidos', () => {
    expect(validarAlunoIds({ alunoIds: ['a1', 'a1', 'a2'] })).toEqual(['a1', 'a2'])
    expect(validarAlunoIds({ alunoIds: Array.from({ length: 15 }, (_, i) => `a${i}`) })).toHaveLength(15)
  })
  it('recusa vazio, mais de 15, uid inválido e corpo estranho', () => {
    for (const c of [null, {}, { alunoIds: [] }, { alunoIds: 'a1' }, { alunoIds: ['../x'] }, { alunoIds: Array.from({ length: 16 }, (_, i) => `a${i}`) }]) expect(validarAlunoIds(c)).toBeNull()
  })
})

describe('validarRecado', () => {
  it('aceita de 1 a 15 alunos e texto de 1 a 200 letras (aparado)', () => {
    expect(validarRecado({ alunoIds: ['a1'], texto: '  Amanhã não tem aula.  ' })).toEqual({ alunoIds: ['a1'], texto: 'Amanhã não tem aula.' })
    expect(validarRecado({ alunoIds: Array.from({ length: 15 }, (_, i) => `a${i}`), texto: 'x'.repeat(200) })).not.toBeNull()
  })
  it('tira repetidos e troca quebras de linha por espaço', () => {
    expect(validarRecado({ alunoIds: ['a1', 'a1'], texto: 'oi\n\ntudo\tbem' })).toEqual({ alunoIds: ['a1'], texto: 'oi tudo bem' })
  })
  it('recusa lista vazia, mais de 15, uid inválido, texto vazio ou longo', () => {
    const t = 'oi'
    for (const c of [
      null, {}, { alunoIds: [], texto: t }, { alunoIds: 'a1', texto: t }, { alunoIds: ['a/b'], texto: t }, { alunoIds: ['__vapid'], texto: t },
      { alunoIds: Array.from({ length: 16 }, (_, i) => `a${i}`), texto: t },
      { alunoIds: ['a1'] }, { alunoIds: ['a1'], texto: '   ' }, { alunoIds: ['a1'], texto: 'x'.repeat(201) }, { alunoIds: ['a1'], texto: 5 },
    ]) expect(validarRecado(c)).toBeNull()
  })
})

describe('nomeLimpo', () => {
  it('apara, tira caracteres de controle e limita a 60', () => {
    expect(nomeLimpo('  Ana \n Paula ')).toBe('Ana Paula')
    expect(nomeLimpo('x'.repeat(80))).toHaveLength(60)
  })
  it('sem nome: texto neutro', () => {
    for (const n of [undefined, null, '', '   ', 7]) expect(nomeLimpo(n)).toBe('Um aluno')
  })
})

describe('nomeCoaches', () => {
  it('uma instância por projeto, que nunca colide com uid', () => {
    expect(nomeCoaches('forca--app')).toBe('__coaches:forca--app')
    expect(uidOk(nomeCoaches('forca--app'))).toBe(false)
  })
})

describe('inscrições por aparelho', () => {
  const f = (endpoint: string, em: number, d: Fixa['d'] = []): Fixa => ({ i: { endpoint, keys: { p256dh, auth } }, d, em })
  it('aparelho novo entra; o mesmo aparelho é atualizado, não duplicado', () => {
    const lista = comAparelho(comAparelho([], f('a', 1)), f('b', 2))
    expect(lista.map((x) => x.i.endpoint)).toEqual(['a', 'b'])
    const de_novo = comAparelho(lista, f('a', 3, ['lembrete']))
    expect(de_novo.map((x) => [x.i.endpoint, x.d])).toEqual([['b', []], ['a', ['lembrete']]])
  })
  it('no máximo 3 aparelhos: sai o mais antigo', () => {
    const lista = ['a', 'b', 'c', 'd'].reduce<Fixa[]>((l, e, k) => comAparelho(l, f(e, k)), [])
    expect(lista.map((x) => x.i.endpoint)).toEqual(['b', 'c', 'd'])
  })
  it('sair tira só o aparelho; sem endpoint (app antigo) tira todos', () => {
    const lista = [f('a', 1), f('b', 2)]
    expect(semAparelho(lista, 'a').map((x) => x.i.endpoint)).toEqual(['b'])
    expect(semAparelho(lista, 'x')).toHaveLength(2)
    expect(semAparelho(lista)).toEqual([])
  })
  it('cada aparelho desliga os próprios tipos', () => {
    const lista = [f('a', 1, ['lembrete']), f('b', 2)]
    expect(alvosDe(lista, 'lembrete').map((x) => x.i.endpoint)).toEqual(['b'])
    expect(alvosDe(lista, 'treino')).toHaveLength(2)
  })
  it('endpointOk', () => {
    expect(endpointOk('https://fcm.googleapis.com/x')).toBe(true)
    for (const e of ['', 'x'.repeat(1001), 1, null, undefined]) expect(endpointOk(e)).toBe(false)
  })
})

describe('validarEsquecer', () => {
  it('aceita projeto da lista e de 1 a 20 uids', () => {
    expect(validarEsquecer({ projeto: 'forca--app', uids: ['u1'] })).toEqual({ projeto: 'forca--app', uids: ['u1'], midias: [] })
    expect(validarEsquecer({ projeto: 'forca--app', uids: ['u1'], midias: ['AbCdEfGhIjKlMnOpQrSt'] })?.midias).toEqual(['AbCdEfGhIjKlMnOpQrSt'])
    expect(validarEsquecer({ projeto: 'forca--app', uids: ['u1'], midias: ['../x'] })).toBeNull()
    expect(validarEsquecer({ projeto: 'forca--app', uids: ['u1'], midias: Array(501).fill('AbCdEfGhIjKlMnOpQrSt') })).toBeNull()
    expect(validarEsquecer({ projeto: 'gislane-personal-trainer', uids: Array.from({ length: 20 }, (_, i) => `u${i}`) })).not.toBeNull()
  })
  it('recusa o resto', () => {
    for (const c of [null, {}, { projeto: 'outro', uids: ['u1'] }, { projeto: 'forca--app', uids: [] }, { projeto: 'forca--app', uids: ['__vapid'] }, { projeto: 'forca--app', uids: ['a:b'] }, { projeto: 'forca--app', uids: 'u1' }, { projeto: 'forca--app', uids: Array.from({ length: 21 }, (_, i) => `u${i}`) }])
      expect(validarEsquecer(c)).toBeNull()
  })
})

describe('limparDia e chavesDoDia', () => {
  const agora = Date.parse('2026-12-01T12:00:00Z')
  const c = (extra: object) => ({ projeto: 'forca--app', avisos: [], quando: agora + 3600_000, inicio: true, ...extra })
  it('aceita AAAA-MM-DD com quando; recusa formato ruim ou sem quando', () => {
    expect(validarAvisos(c({ limparDia: '2026-12-02' }), agora)?.limparDia).toBe('2026-12-02')
    for (const d of ['2026-12-2', '2026-13-45', 'x', 5, null]) expect(validarAvisos(c({ limparDia: d }), agora)).toBeNull()
    expect(validarAvisos({ projeto: 'forca--app', avisos: [], limparDia: '2026-12-02' })).toBeNull()
  })
  it('chavesDoDia pega só o dia de Brasília [00:00, 24:00)', () => {
    const k = (iso: string) => `${prefixoAgenda(Date.parse(iso))}x`
    const dentro = [k('2026-12-02T00:00:00-03:00'), k('2026-12-02T18:00:00-03:00'), k('2026-12-02T23:59:00-03:00')]
    const fora = [k('2026-12-01T23:59:00-03:00'), k('2026-12-03T00:00:00-03:00')]
    expect(chavesDoDia([...dentro, ...fora, 'ag:lixo:x'], '2026-12-02')).toEqual(dentro)
  })
})

describe('validarAvisos: atraso, valor e vencimento', () => {
  const mk = (a: object) => ({ projeto: 'forca--app', avisos: [{ uid: 'u1', tipo: 'atraso-3', ...a }] })
  it('aceita os tipos de atraso, com ou sem valor e vencimento (compatível com o robô antigo)', () => {
    for (const t of ['atraso-1', 'atraso-3', 'atraso-6']) expect(validarAvisos({ projeto: 'forca--app', avisos: [{ uid: 'u1', tipo: t }] })?.avisos).toEqual([{ uid: 'u1', tipo: t }])
    expect(validarAvisos(mk({ valor: 150.456, venc: '2026-10-10' }))?.avisos).toEqual([{ uid: 'u1', tipo: 'atraso-3', valor: 150.46, venc: '2026-10-10' }])
  })
  it('recusa valor e data fora do formato', () => {
    for (const a of [{ valor: 0 }, { valor: -1 }, { valor: 100_001 }, { valor: '150' }, { valor: NaN }, { venc: '10/10/2026' }, { venc: '2026-13-45' }, { venc: 20261010 }])
      expect(validarAvisos(mk(a))).toBeNull()
  })
  it('valor e vencimento só na mensalidade', () => {
    expect(validarAvisos({ projeto: 'forca--app', avisos: [{ uid: 'u1', tipo: 'treino-hoje', valor: 10 }] })).toBeNull()
    expect(validarAvisos({ projeto: 'forca--app', avisos: [{ uid: 'u1', tipo: 'antes-treino', venc: '2026-10-10' }] })).toBeNull()
  })
})

describe('validarDetalhe', () => {
  it('mesoId só entra se for um id válido', () => {
    expect(validarDetalhe({ treino: 1, semana: 2, mesoId: 'abc_1-x' })).toEqual({ treino: 1, semana: 2, mesoId: 'abc_1-x' })
    expect(validarDetalhe({ treino: 1, semana: 2, mesoId: '../x' })).toEqual({ treino: 1, semana: 2 })
    expect(validarDetalhe({ treino: 1, semana: 2, mesoId: 5 })).toEqual({ treino: 1, semana: 2 })
  })
  it('aceita treino e semana inteiros de 1 a 99', () => {
    expect(validarDetalhe({ tipo: 'concluiu', treino: 2, semana: 3 })).toEqual({ treino: 2, semana: 3 })
  })
  it('ignora ausente, texto, fora da faixa ou só um dos dois', () => {
    for (const c of [null, {}, { treino: 2 }, { treino: '2', semana: 3 }, { treino: 0, semana: 1 }, { treino: 1, semana: 100 }, { treino: 1.5, semana: 1 }]) expect(validarDetalhe(c)).toBeUndefined()
  })
})

describe('tarefas do aluno', () => {
  it('avisos de tarefa são aceitos, mas sem extras', () => {
    for (const tipo of ['anamnese', 'pesquisa', 'cardio-hoje']) {
      expect(validarAvisos({ projeto: 'forca--app', avisos: [{ uid: 'u1', tipo }] })?.avisos).toEqual([{ uid: 'u1', tipo }])
      expect(validarAvisos({ projeto: 'forca--app', avisos: [{ uid: 'u1', tipo, valor: 10 }] })).toBeNull()
      expect(validarAvisos({ projeto: 'forca--app', avisos: [{ uid: 'u1', tipo, venc: '2026-10-10' }] })).toBeNull()
    }
  })
  it('checkin não entra pela rota pública; tarefas é chave que o aluno desliga', () => {
    expect(validarAvisos({ projeto: 'forca--app', avisos: [{ uid: 'u1', tipo: 'checkin' }] })).toBeNull()
    expect(validarDesligados(['tarefas'])).toEqual(['tarefas'])
  })
  it('agenda do check-in tem nome próprio e não vira uid', () => {
    expect(nomeTarefas('forca--app')).toBe('__tarefas:forca--app')
    expect(nomeTarefas('forca--app')).not.toBe(nomeAgenda('forca--app'))
    expect(uidOk(nomeTarefas('forca--app'))).toBe(false)
  })
  it('pula tarefa já feita', () => {
    const agora = Date.parse('2026-12-05T15:00:00-03:00')
    const hoje = Date.parse('2026-12-05T09:00:00-03:00')
    expect(pularTarefa('cardio-hoje', { cardioEm: hoje }, agora)).toBe(true)
    expect(pularTarefa('cardio-hoje', { cardioEm: hoje - 86400_000 }, agora)).toBe(false)
    expect(pularTarefa('checkin', { checkinEm: agora - 3 * 3600_000 }, agora, agora)).toBe(true)
    expect(pularTarefa('checkin', { checkinEm: agora - 5 * 3600_000 }, agora, agora)).toBe(false)
    expect(pularTarefa('anamnese', { cardioEm: agora, checkinEm: agora }, agora)).toBe(false)
  })
})

describe('interruptor da campanha', () => {
  it('nasce desligada e falha fechada', () => {
    expect(campanhaLigada(null)).toBe(false)
    expect(campanhaLigada(undefined)).toBe(false)
    expect(campanhaLigada({ ativa: 'true' as unknown as boolean })).toBe(false)
    expect(campanhaLigada({ ativa: true })).toBe(true)
  })
  it('cada marca tem a sua instância', () => {
    expect(nomeCampanha('forca--app')).not.toBe(nomeCampanha('gislane-personal-trainer'))
    expect(uidOk(nomeCampanha('forca--app'))).toBe(false) // nunca colide com uid de aluno
  })
  it('desligada, o lote perde os itens de campanha e mantém os outros avisos', () => {
    const lote = [{ tipo: 'campanha-beta', uid: 'a' }, { tipo: 'pesquisa', uid: 'b' }, { tipo: 'vence-3d', uid: 'c' }]
    expect(filtrarCampanha(lote, false).map((x) => x.uid)).toEqual(['b', 'c'])
    expect(filtrarCampanha(lote, true)).toHaveLength(3)
    expect(ehCampanha('pesquisa')).toBe(false) // a pesquisa mensal de hoje não passa pelo interruptor
  })
  it('valida o corpo: vazio consulta, boolean muda, o resto é inválido', () => {
    expect(validarCampanha(null)).toEqual({})
    expect(validarCampanha({})).toEqual({})
    expect(validarCampanha({ ativa: false })).toEqual({ ativa: false })
    expect(validarCampanha({ ativa: 'sim' })).toBeNull()
    expect(validarCampanha({ ativa: true, projeto: 'gislane-personal-trainer' })).toBeNull()
    expect(validarCampanha([true])).toBeNull()
    expect(validarCampanha('x')).toBeNull()
  })
  it('histórico: registra mudança, ignora repetição e guarda só as últimas', () => {
    const a = mudarCampanha(null, true, 100)
    expect(a).toEqual({ ativa: true, em: 100, historico: [{ ativa: true, em: 100 }] })
    expect(mudarCampanha(a, true, 200)).toBe(a)
    const b = mudarCampanha(a, false, 300)
    expect(b.historico.map((h) => h.ativa)).toEqual([false, true])
    let e = b
    for (let i = 0; i < 40; i++) e = mudarCampanha(e, i % 2 === 0, 400 + i)
    expect(e.historico).toHaveLength(HISTORICO_CAMPANHA)
    expect(e.em).toBe(439)
  })
  it('público: piloto ou todos, lista de uids sem repetir, nunca junto com ligar', () => {
    const u = 'abcdefghij0123456789ABCDEFGH'
    expect(validarCampanha({ publico: 'todos' })).toEqual({ publico: 'todos' })
    expect(validarCampanha({ publico: 'piloto', piloto: [u, u] })).toEqual({ publico: 'piloto', piloto: [u] })
    expect(validarCampanha({ publico: 'alguns' })).toBeNull()
    expect(validarCampanha({ piloto: ['../x'] })).toBeNull()
    expect(validarCampanha({ piloto: Array.from({ length: 51 }, (_, i) => `aluno${i}`) })).toBeNull()
    expect(validarCampanha({ ativa: true, publico: 'todos' })).toBeNull()
  })
  it('com o estado, o lote só leva convite de quem está no público', () => {
    const lote = [{ tipo: 'campanha-feedback', uid: 'a' }, { tipo: 'campanha-feedback', uid: 'b' }, { tipo: 'pesquisa', uid: 'c' }]
    expect(filtrarCampanha(lote, true, { ativa: true, em: 1, historico: [], publico: 'piloto', piloto: ['a'] }).map((x) => x.uid)).toEqual(['a', 'c'])
    expect(filtrarCampanha(lote, true, { ativa: true, em: 1, historico: [] }).map((x) => x.uid)).toEqual(['c']) // piloto vazio
    expect(filtrarCampanha(lote, true, { ativa: true, em: 1, historico: [], publico: 'todos' })).toHaveLength(3)
  })
  it('mudar o público não liga nem mexe no histórico; a resposta nasce com piloto vazio', () => {
    expect(respostaCampanha(null)).toEqual({ ativa: false, em: null, historico: [], publico: 'piloto', piloto: [], contagem: {} })
    const a = mudarCampanha(null, true, 100)
    const b = mudarPublico(a, 'todos', undefined)
    expect(b).toMatchObject({ ativa: true, em: 100, publico: 'todos' })
    expect(b.historico).toEqual(a.historico)
    expect(mudarPublico(null, 'piloto', ['x']).ativa).toBe(false)
  })
})
