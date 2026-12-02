import { afterEach, describe, expect, it, vi } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import { CARENCIA_DIAS, coroaAtiva, demoVencida, diasDeDemo, diasParaVencer, emAtraso, faltaSegundoFator, fimDoDiaSaoPaulo, hojeMaisDias, liberado, proximoVencimento, vencePerto, type Usuario } from './acesso'

const sp = (iso: string) => new Date(`${iso}-03:00`)
const ts = (d: Date) => Timestamp.fromDate(d)

describe('fimDoDiaSaoPaulo', () => {
  it('23:59:59.999 em São Paulo (UTC−3)', () => {
    expect(fimDoDiaSaoPaulo('2026-10-10').toISOString()).toBe('2026-10-11T02:59:59.999Z')
  })
})

describe('liberado', () => {
  const aluno: Usuario = { papel: 'aluno', nome: 'Ana', email: 'a@x.com', status: 'ativo', pagoAte: ts(fimDoDiaSaoPaulo('2026-10-10')) }
  const agora = sp('2026-10-10T12:00')

  it('aluno ativo com pagamento em dia', () => expect(liberado(aluno, agora)).toBe(true))
  it('vencido: ainda liberado até 7 dias depois do pagoAte (igual à regra)', () => {
    expect(liberado(aluno, sp('2026-10-11T00:00'))).toBe(true)
    expect(liberado(aluno, new Date(aluno.pagoAte!.toMillis() + CARENCIA_DIAS * 86400_000 - 1))).toBe(true)
    expect(liberado(aluno, new Date(aluno.pagoAte!.toMillis() + CARENCIA_DIAS * 86400_000))).toBe(false)
  })
  it('sem pagoAte, bloqueado ou aguardando', () => {
    expect(liberado({ ...aluno, pagoAte: undefined }, agora)).toBe(false)
    expect(liberado({ ...aluno, status: 'bloqueado' }, agora)).toBe(false)
    expect(liberado({ ...aluno, status: 'aguardando' }, agora)).toBe(false)
  })
  it('coach sempre', () => expect(liberado({ ...aluno, papel: 'coach', pagoAte: undefined }, agora)).toBe(true))
  it('sem perfil', () => expect(liberado(null, agora)).toBe(false))
})

describe('liberado: demo grátis', () => {
  const fim = sp('2026-12-31T12:00')
  const lead: Usuario = { papel: 'aluno', nome: 'Léo', email: 'l@x.com', status: 'demo', demoAte: ts(fim) }
  const ms = fim.getTime()

  it('no prazo: liberado', () => expect(liberado(lead, sp('2026-12-20T12:00'))).toBe(true))
  it('sem carência: no instante do demoAte já pausa (o ativo tem 7 dias)', () => {
    expect(liberado(lead, new Date(ms - 1))).toBe(true)
    expect(liberado(lead, new Date(ms))).toBe(false)
    expect(liberado(lead, new Date(ms + 86400_000))).toBe(false)
  })
  it('sem demoAte não libera; pagoAte não vale para a demo', () => {
    expect(liberado({ ...lead, demoAte: undefined }, sp('2026-12-20T12:00'))).toBe(false)
    expect(liberado({ ...lead, demoAte: undefined, pagoAte: ts(fim) }, sp('2026-12-20T12:00'))).toBe(false)
  })
  it('demoAte sozinho não libera outro status', () => {
    for (const status of ['aguardando', 'bloqueado', 'arquivado'] as const) expect(liberado({ ...lead, status }, sp('2026-12-20T12:00'))).toBe(false)
  })
  it('virou aluno (ativo): vale o pagoAte, não o demoAte', () => {
    const virou: Usuario = { ...lead, status: 'ativo', pagoAte: ts(sp('2027-01-31T12:00')) }
    expect(liberado(virou, sp('2027-01-10T12:00'))).toBe(true)
  })

  it('diasDeDemo: arredonda para cima, null depois do fim ou fora da demo', () => {
    expect(diasDeDemo(lead, new Date(ms - 86400_000 * 29.5))).toBe(30)
    expect(diasDeDemo(lead, new Date(ms - 3600_000))).toBe(1)
    expect(diasDeDemo(lead, new Date(ms))).toBeNull()
    expect(diasDeDemo({ ...lead, status: 'ativo' }, new Date(ms - 3600_000))).toBeNull()
    expect(diasDeDemo(null, new Date(ms - 3600_000))).toBeNull()
  })
  it('demoVencida: só lead que passou do prazo', () => {
    expect(demoVencida(lead, new Date(ms + 1))).toBe(true)
    expect(demoVencida(lead, new Date(ms - 1))).toBe(false)
    expect(demoVencida({ ...lead, status: 'bloqueado' }, new Date(ms + 1))).toBe(false)
    expect(demoVencida({ ...lead, papel: 'coach' }, new Date(ms + 1))).toBe(false)
  })
})

describe('emAtraso', () => {
  const aluno: Usuario = { papel: 'aluno', nome: 'Ana', email: 'a@x.com', status: 'ativo', pagoAte: ts(fimDoDiaSaoPaulo('2026-10-10')) }
  it('null em dia', () => expect(emAtraso(aluno, sp('2026-10-10T12:00'))).toBeNull())
  it('dias de atraso no calendário de SP, dentro da tolerância', () => {
    expect(emAtraso(aluno, sp('2026-10-11T00:10'))).toBe(1)
    expect(emAtraso(aluno, sp('2026-10-13T12:00'))).toBe(3)
  })
  it('null depois da tolerância, presencial, bloqueado ou coach', () => {
    expect(emAtraso(aluno, sp('2026-10-18T12:00'))).toBeNull()
    expect(emAtraso({ ...aluno, presencial: true }, sp('2026-10-12T12:00'))).toBeNull()
    expect(emAtraso({ ...aluno, status: 'bloqueado' }, sp('2026-10-12T12:00'))).toBeNull()
    expect(emAtraso({ ...aluno, papel: 'coach' }, sp('2026-10-12T12:00'))).toBeNull()
    expect(emAtraso(null, sp('2026-10-12T12:00'))).toBeNull()
  })
})

describe('diasParaVencer (dias de calendário em São Paulo)', () => {
  const pagoAte = ts(fimDoDiaSaoPaulo('2026-10-10'))
  it('0 no dia do vencimento', () => {
    expect(diasParaVencer(pagoAte, sp('2026-10-10T00:00'))).toBe(0)
    expect(diasParaVencer(pagoAte, sp('2026-10-10T23:59'))).toBe(0)
  })
  it('conta pelo dia de São Paulo, não UTC', () => {
    expect(diasParaVencer(pagoAte, sp('2026-10-09T23:30'))).toBe(1) // já é dia 10 em UTC
  })
  it('positivo antes, negativo depois', () => {
    expect(diasParaVencer(pagoAte, sp('2026-09-28T10:00'))).toBe(12)
    expect(diasParaVencer(pagoAte, sp('2026-10-11T00:10'))).toBe(-1)
  })
})

describe('vencePerto (Pix aparece 5 dias antes)', () => {
  const aluno: Usuario = { papel: 'aluno', nome: 'Ana', email: 'a@x.com', status: 'ativo', pagoAte: ts(fimDoDiaSaoPaulo('2026-10-10')) }
  it('de 5 dias até o dia', () => {
    expect(vencePerto(aluno, sp('2026-10-04T12:00'))).toBeNull() // 6 dias
    expect(vencePerto(aluno, sp('2026-10-05T00:00'))).toBe(5)
    expect(vencePerto(aluno, sp('2026-10-09T23:30'))).toBe(1) // já é dia 10 em UTC
    expect(vencePerto(aluno, sp('2026-10-10T23:59'))).toBe(0)
  })
  it('vencido não conta (a tela de bloqueio mostra o Pix)', () => {
    expect(vencePerto(aluno, sp('2026-10-11T00:00'))).toBeNull()
  })
  it('presencial, bloqueado, coach, sem pagoAte ou sem perfil: nada', () => {
    const agora = sp('2026-10-08T12:00')
    expect(vencePerto({ ...aluno, presencial: true }, agora)).toBeNull()
    expect(vencePerto({ ...aluno, status: 'bloqueado' }, agora)).toBeNull()
    expect(vencePerto({ ...aluno, papel: 'coach' }, agora)).toBeNull()
    expect(vencePerto({ ...aluno, pagoAte: undefined }, agora)).toBeNull()
    expect(vencePerto(null, agora)).toBeNull()
  })
})

describe('hojeMaisDias', () => {
  afterEach(() => vi.useRealTimers())
  it('23h em São Paulo ainda é o mesmo dia (UTC já é o dia seguinte)', () => {
    vi.useFakeTimers()
    vi.setSystemTime(sp('2026-10-10T23:00'))
    expect(hojeMaisDias(0)).toBe('2026-10-10')
    expect(hojeMaisDias(30)).toBe('2026-11-09')
  })
})

describe('faltaSegundoFator (espelha segundoFator() de firestore.rules)', () => {
  it('login com TOTP: não falta', () => expect(faltaSegundoFator({ firebase: { sign_in_second_factor: 'totp' } })).toBe(false))
  it('só e-mail e senha: falta', () => expect(faltaSegundoFator({ firebase: { sign_in_provider: 'password' } })).toBe(true))
  it('sem claims: falta', () => expect(faltaSegundoFator({})).toBe(true))
  it('mfaDispensado true (só emulador): não falta', () => expect(faltaSegundoFator({ mfaDispensado: true })).toBe(false))
  it('mfaDispensado que não é true: falta', () => expect(faltaSegundoFator({ mfaDispensado: 'true' })).toBe(true))
})

describe('proximoVencimento (+1 mês, calendário de São Paulo)', () => {
  const pago = (data: string) => ts(fimDoDiaSaoPaulo(data))
  it('ainda em dia: soma 1 mês ao dia do pagoAte', () => {
    expect(proximoVencimento(pago('2026-10-20'), sp('2026-10-09T12:00'))).toBe('2026-11-20')
  })
  it('vence hoje ainda conta como em dia', () => {
    expect(proximoVencimento(pago('2026-10-10'), sp('2026-10-10T23:00'))).toBe('2026-11-10')
  })
  it('atrasado 8 dias: mantém o dia do vencimento (+1 mês)', () => {
    expect(proximoVencimento(pago('2026-10-01'), sp('2026-10-09T12:00'))).toBe('2026-11-01')
  })
  it('+1 mês cairia em hoje ou antes: conta de hoje', () => {
    expect(proximoVencimento(pago('2026-09-09'), sp('2026-10-09T12:00'))).toBe('2026-11-09')
    expect(proximoVencimento(pago('2026-09-01'), sp('2026-10-09T12:00'))).toBe('2026-11-09')
  })
  it('sem pagoAte: soma 1 mês a hoje', () => {
    expect(proximoVencimento(undefined, sp('2026-10-09T12:00'))).toBe('2026-11-09')
  })
  it('hoje é o dia de São Paulo, não o de UTC (23h = já é o dia seguinte em UTC)', () => {
    expect(proximoVencimento(undefined, sp('2026-10-09T23:30'))).toBe('2026-11-09')
  })
  it('prende ao último dia do mês', () => {
    expect(proximoVencimento(pago('2026-01-31'), sp('2026-01-10T12:00'))).toBe('2026-02-28')
    expect(proximoVencimento(pago('2028-01-31'), sp('2028-01-10T12:00'))).toBe('2028-02-29')
    expect(proximoVencimento(pago('2026-03-31'), sp('2026-03-10T12:00'))).toBe('2026-04-30')
  })
  it('vira o ano', () => {
    expect(proximoVencimento(pago('2026-12-15'), sp('2026-12-01T12:00'))).toBe('2027-01-15')
  })
})

describe('coroaAtiva', () => {
  const agora = sp('2026-11-17T12:00').getTime()
  it('sem data ou sem perfil: sem coroa', () => {
    expect(coroaAtiva(undefined, agora)).toBe(false)
    expect(coroaAtiva({}, agora)).toBe(false)
  })
  it('vale até a data e some sozinha depois', () => {
    const ate = ts(sp('2026-12-17T12:00'))
    expect(coroaAtiva({ vozDoAppAte: ate }, agora)).toBe(true)
    expect(coroaAtiva({ vozDoAppAte: ate }, ate.toMillis())).toBe(false)
    expect(coroaAtiva({ vozDoAppAte: ate }, ate.toMillis() + 1)).toBe(false)
  })
})
