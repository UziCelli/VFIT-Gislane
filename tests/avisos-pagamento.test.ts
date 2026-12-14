// Testa tools/avisos-pagamento.mjs: regra de datas (fuso de Brasília) e o JWT. Roda com `npm test`.
import { generateKeyPairSync, verify } from 'node:crypto'
import { describe, expect, it } from 'vitest'
// O módulo é .mjs sem tipos (roda também no workflow, sem TypeScript).
// @ts-expect-error sem declaração de tipos
import { assinarJwt, horarioConvite, horariosTarefas, proximoLembrete, quaisAvisar, quaisConvidar, quaisLembrar, quaisTarefas, vezDoAluno } from '../tools/avisos-pagamento.mjs'

// Brasília = UTC-3 (sem horário de verão desde 2019).
const brasilia = (dia: string, hora = '12:00') => Date.parse(`${dia}T${hora}:00-03:00`)
const aluno = (uid: string, pagoAte: unknown, extra: Record<string, unknown> = {}) => ({
  uid,
  papel: 'aluno',
  status: 'ativo',
  pagoAte,
  ...extra,
})

describe('quaisAvisar', () => {
  const agora = brasilia('2026-10-13')

  it('avisa vence-3d quando o vencimento é daqui a 3 dias', () => {
    expect(quaisAvisar([aluno('a', brasilia('2026-10-16'))], agora)).toEqual([{ uid: 'a', tipo: 'vence-3d', venc: expect.any(String) }])
  })

  it('avisa vence-hoje quando vence hoje', () => {
    expect(quaisAvisar([aluno('a', brasilia('2026-10-13', '23:59'))], agora)).toEqual([{ uid: 'a', tipo: 'vence-hoje', venc: expect.any(String) }])
  })

  it('não avisa com 2 dias de folga nem com 4', () => {
    expect(quaisAvisar([aluno('a', brasilia('2026-10-15')), aluno('b', brasilia('2026-10-17'))], agora)).toEqual([])
  })

  it('avisa atraso 1, 3 e 6 dias depois do vencimento, com valor e data', () => {
    const lista = [
      aluno('a', brasilia('2026-10-12'), { mensalidade: 150 }),
      aluno('b', brasilia('2026-10-10')),
      aluno('c', brasilia('2026-10-07', '23:59'), { mensalidade: 99.9 }),
    ]
    expect(quaisAvisar(lista, agora)).toEqual([
      { uid: 'a', tipo: 'atraso-1', venc: '2026-10-12', valor: 150 },
      { uid: 'b', tipo: 'atraso-3', venc: '2026-10-10' },
      { uid: 'c', tipo: 'atraso-6', venc: '2026-10-07', valor: 99.9 },
    ])
  })

  it('não avisa atraso nos outros dias (2, 4, 5 e 7) nem aluno bloqueado', () => {
    const dias = ['2026-10-11', '2026-10-09', '2026-10-08', '2026-10-06']
    expect(quaisAvisar(dias.map((d, i) => aluno(`a${i}`, brasilia(d))), agora)).toEqual([])
    expect(quaisAvisar([aluno('x', brasilia('2026-10-12'), { status: 'bloqueado' })], agora)).toEqual([])
  })

  it('não cobra atraso de quem já tocou "Já paguei", mas avisa antes do vencimento', () => {
    const informou = { pagamentoInformadoEm: new Date('2026-10-12T15:00:00Z') }
    expect(quaisAvisar([aluno('a', brasilia('2026-10-12'), informou)], agora)).toEqual([])
    expect(quaisAvisar([aluno('b', brasilia('2026-10-13', '23:59'), informou)], agora)).toEqual([{ uid: 'b', tipo: 'vence-hoje', venc: expect.any(String) }])
  })

  it('ignora mensalidade inválida (texto, zero, negativa)', () => {
    const lista = [aluno('a', brasilia('2026-10-12'), { mensalidade: '150' }), aluno('b', brasilia('2026-10-12'), { mensalidade: 0 })]
    expect(quaisAvisar(lista, agora).every((x: { valor?: number }) => x.valor === undefined)).toBe(true)
  })

  it('ignora aluno inativo e coach, mesmo com vencimento na data', () => {
    const alunos = [
      aluno('inativo', brasilia('2026-10-16'), { status: 'bloqueado' }),
      aluno('coach', brasilia('2026-10-16'), { papel: 'coach' }),
    ]
    expect(quaisAvisar(alunos, agora)).toEqual([])
  })

  it('ignora aluno sem pagoAte', () => {
    expect(quaisAvisar([aluno('a', null)], agora)).toEqual([])
  })

  it('aceita pagoAte como Timestamp do Firestore', () => {
    const ts = { toMillis: () => brasilia('2026-10-13', '08:00') }
    expect(quaisAvisar([aluno('a', ts)], agora)).toEqual([{ uid: 'a', tipo: 'vence-hoje', venc: expect.any(String) }])
  })

  it('vira o dia no fuso de Brasília, não em UTC', () => {
    // 23:30 de 12/10 em Brasília = 02:30 de 13/10 em UTC. Com "hoje" = 13/10 em Brasília, o vencimento de 16/10 é vence-3d.
    const pertoDaMeia = brasilia('2026-10-13', '00:10')
    expect(quaisAvisar([aluno('a', brasilia('2026-10-16', '00:05'))], pertoDaMeia)).toEqual([{ uid: 'a', tipo: 'vence-3d', venc: expect.any(String) }])
    // 23:50 de 12/10 em Brasília ainda é 12/10: o vencimento de 15/10 é vence-3d; o de 16/10 não.
    const antes = brasilia('2026-10-12', '23:50')
    expect(quaisAvisar([aluno('a', brasilia('2026-10-15'))], antes)).toEqual([{ uid: 'a', tipo: 'vence-3d', venc: expect.any(String) }])
    expect(quaisAvisar([aluno('a', brasilia('2026-10-16'))], antes)).toEqual([])
  })
})

describe('assinarJwt', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  const sa = {
    private_key_id: 'kid-teste',
    private_key: privateKey,
    client_email: 'robo@forca--app.iam.gserviceaccount.com',
  }
  const agoraSeg = 1_800_000_000

  it('gera JWT RS256 com cabeçalho e campos certos', () => {
    const [h, p, s] = assinarJwt(sa, agoraSeg).split('.')
    expect(JSON.parse(Buffer.from(h, 'base64url').toString())).toEqual({ alg: 'RS256', typ: 'JWT', kid: 'kid-teste' })
    expect(JSON.parse(Buffer.from(p, 'base64url').toString())).toEqual({
      iss: 'robo@forca--app.iam.gserviceaccount.com',
      aud: 'vfit-push-avisos',
      iat: agoraSeg,
      exp: agoraSeg + 300,
    })
    expect(s.length).toBeGreaterThan(0)
  })

  it('assinatura confere com a chave pública e muda se o conteúdo mudar', () => {
    const token = assinarJwt(sa, agoraSeg)
    const [h, p, s] = token.split('.')
    const assinado = Buffer.from(`${h}.${p}`)
    expect(verify('RSA-SHA256', assinado, publicKey, Buffer.from(s, 'base64url'))).toBe(true)
    expect(verify('RSA-SHA256', Buffer.from(`${h}.${p}x`), publicKey, Buffer.from(s, 'base64url'))).toBe(false)
  })
})

describe('quaisLembrar (lembrete do treino do dia)', () => {
  // 13/10/2026 é uma terça-feira.
  const agora = brasilia('2026-10-13', '06:47')
  const emDia = brasilia('2026-10-30')
  const meso = (alunoId: string, inicio: string, semanas = 4) => ({ alunoId, inicio, semanas })
  it('lembra o aluno ativo, em dia, com meso em andamento e sem treino hoje', () => {
    expect(quaisLembrar([aluno('a', emDia)], [meso('a', '2026-10-05')], [], agora)).toEqual([{ uid: 'a', tipo: 'treino-hoje' }])
  })
  it('não lembra no domingo', () => {
    expect(quaisLembrar([aluno('a', emDia)], [meso('a', '2026-10-05')], [], brasilia('2026-10-18', '06:47'))).toEqual([])
  })
  it('lembra no sábado', () => {
    expect(quaisLembrar([aluno('a', emDia)], [meso('a', '2026-10-05')], [], brasilia('2026-10-17', '06:47'))).toHaveLength(1)
  })
  it('não lembra quem já treinou hoje', () => {
    const feitoHoje = { alunoId: 'a', mesoId: 'x', semana: 2, realizado: true, realizadoEm: { toMillis: () => brasilia('2026-10-13', '05:30') } }
    expect(quaisLembrar([aluno('a', emDia)], [meso('a', '2026-10-05')], [feitoHoje], agora)).toEqual([])
    // concluído ontem, desfeito ou sem hora: continua lembrando
    expect(quaisLembrar([aluno('a', emDia)], [meso('a', '2026-10-05')], [{ ...feitoHoje, realizadoEm: brasilia('2026-10-12', '20:00') }], agora)).toHaveLength(1)
    expect(quaisLembrar([aluno('a', emDia)], [meso('a', '2026-10-05')], [{ ...feitoHoje, realizado: false }], agora)).toHaveLength(1)
    expect(quaisLembrar([aluno('a', emDia)], [meso('a', '2026-10-05')], [{ ...feitoHoje, realizadoEm: null }], agora)).toHaveLength(1)
  })
  it('não lembra sem meso, com meso que ainda não começou ou que já acabou', () => {
    expect(quaisLembrar([aluno('a', emDia)], [], [], agora)).toEqual([])
    expect(quaisLembrar([aluno('a', emDia)], [meso('a', '2026-10-14')], [], agora)).toEqual([])
    expect(quaisLembrar([aluno('a', emDia)], [meso('a', '2026-09-15', 4)], [], agora)).toEqual([]) // acabou em 12/10
    expect(quaisLembrar([aluno('a', emDia)], [meso('a', '2026-09-16', 4)], [], agora)).toHaveLength(1) // último dia
    expect(quaisLembrar([aluno('a', emDia)], [meso('b', '2026-10-05')], [], agora)).toEqual([])
  })
  it('não lembra coach, bloqueado, presencial, vencido nem meso com dados estranhos', () => {
    const m = [meso('a', '2026-10-05')]
    expect(quaisLembrar([aluno('a', emDia, { papel: 'coach' })], m, [], agora)).toEqual([])
    expect(quaisLembrar([aluno('a', emDia, { status: 'bloqueado' })], m, [], agora)).toEqual([])
    expect(quaisLembrar([aluno('a', emDia, { presencial: true })], m, [], agora)).toEqual([])
    expect(quaisLembrar([aluno('a', brasilia('2026-10-12'))], m, [], agora)).toEqual([])
    expect(quaisLembrar([aluno('a', emDia)], [{ alunoId: 'a', inicio: 'x', semanas: 4 }, { alunoId: 'a', inicio: '2026-10-05' }], [], agora)).toEqual([])
  })

  // Meso que começou na segunda 05/10: 13/10 (terça) é o 2º dia do bloco da semana 2.
  const m = (extra: Record<string, unknown>) => [{ id: 'm1', alunoId: 'a', inicio: '2026-10-05', semanas: 4, ...extra }]
  const feito = (semana: number, n: number) => Array.from({ length: n }, (_, i) => ({ alunoId: 'a', mesoId: 'm1', semana, treino: i + 1, realizado: true, realizadoEm: brasilia('2026-10-12', '19:00') }))
  const lembra = (mesos: unknown[], registros: unknown[] = [], quando = agora) => quaisLembrar([aluno('a', emDia)], mesos, registros, quando).length === 1

  it('com Dias de treino: só lembra nos dias marcados', () => {
    const segQuaSex = m({ frequencia: 3, dias: [1, 3, 5] })
    expect(lembra(segQuaSex)).toBe(false) // terça
    expect(lembra(segQuaSex, [], brasilia('2026-10-14', '06:47'))).toBe(true) // quarta
    expect(lembra(m({ frequencia: 3, dias: [2, 4, 6] }))).toBe(true) // terça marcada
  })
  it('com Dias de treino: não lembra quem já fez todos os treinos da semana (só contam os da semana atual do meso)', () => {
    const terQui = m({ frequencia: 2, dias: [2, 4] })
    expect(lembra(terQui, feito(2, 2), brasilia('2026-10-15', '06:47'))).toBe(false)
    expect(lembra(terQui, feito(1, 2), brasilia('2026-10-15', '06:47'))).toBe(true)
    expect(lembra(terQui, [{ ...feito(2, 2)[0], mesoId: 'outro' }, feito(2, 1)[0]], brasilia('2026-10-15', '06:47'))).toBe(true)
  })
  it('sem Dias de treino: segue o calendário automático (3x = dias 0, 2 e 4 do bloco)', () => {
    const auto = m({ frequencia: 3, dias: [] })
    expect(lembra(auto, [], brasilia('2026-10-12', '06:47'))).toBe(true) // dia 0: treino 1
    expect(lembra(auto, feito(2, 1))).toBe(false) // dia 1, em dia: descanso
    expect(lembra(auto)).toBe(true) // dia 1, atrasado: ainda deve o treino 1
    expect(lembra(auto, feito(2, 1), brasilia('2026-10-14', '06:47'))).toBe(true) // dia 2: treino 2
    expect(lembra(auto, feito(2, 3), brasilia('2026-10-16', '06:47'))).toBe(false) // semana completa
  })
  it('um meso que pede treino basta, mesmo com outro em descanso', () => {
    const dois = [...m({ frequencia: 3, dias: [1, 3, 5] }), { id: 'm2', alunoId: 'a', inicio: '2026-10-12', semanas: 4, frequencia: 1, dias: [2] }]
    expect(lembra(dois)).toBe(true)
  })
})

describe('proximoLembrete', () => {
  it('antes das 6h37: hoje às 6h47; depois: amanhã', () => {
    expect(proximoLembrete(brasilia('2026-10-13', '06:36'))).toBe(brasilia('2026-10-13', '06:47'))
    expect(proximoLembrete(brasilia('2026-10-12', '18:37'))).toBe(brasilia('2026-10-13', '06:47'))
    expect(proximoLembrete(brasilia('2026-10-13', '06:40'))).toBe(brasilia('2026-10-14', '06:47'))
    expect(proximoLembrete(brasilia('2026-10-13', '23:59'))).toBe(brasilia('2026-10-14', '06:47'))
  })
  it('agendado na véspera, o domingo continua sem lembrete e o vencido até lá fica de fora', () => {
    const sabadoNoite = brasilia('2026-10-17', '21:00')
    const m = [{ id: 'm', alunoId: 'a', inicio: '2026-10-05', semanas: 4 }]
    expect(quaisLembrar([aluno('a', brasilia('2026-10-30'))], m, [], proximoLembrete(sabadoNoite))).toEqual([])
    const segNoite = brasilia('2026-10-12', '21:00')
    expect(quaisLembrar([aluno('a', brasilia('2026-10-12', '23:59'))], m, [], proximoLembrete(segNoite))).toEqual([])
    expect(quaisLembrar([aluno('a', brasilia('2026-10-13', '23:59'))], m, [], proximoLembrete(segNoite))).toHaveLength(1)
  })
})

describe('vezDoAluno', () => {
  it('em 30 dias seguidos cada aluno cai 1 vez no período 30 e 10 vezes no período 3', () => {
    for (const uid of ['a', 'bruna', 'uid-123', 'Zk9xQ2LmP0aB']) {
      const dias = Array.from({ length: 30 }, (_, i) => 20800 + i)
      expect(dias.filter((d) => vezDoAluno(uid, d, 30))).toHaveLength(1)
      expect(dias.filter((d) => vezDoAluno(uid, d, 3))).toHaveLength(10)
    }
  })
})

describe('horariosTarefas', () => {
  it('manhã 10h12 e noite 19h02 de Brasília do dia', () => {
    expect(horariosTarefas('2026-12-06')).toEqual({ manha: brasilia('2026-12-06', '10:12'), noite: brasilia('2026-12-06', '19:02') })
  })
  it('nunca cai numa faixa do antes-do-treino (minuto múltiplo de 5), que seria trocada pelo lote das tarefas', () => {
    for (const ms of Object.values(horariosTarefas('2026-12-06')) as number[]) expect((ms / 60_000) % 5).not.toBe(0)
  })
})

describe('quaisTarefas', () => {
  const quando = brasilia('2026-12-06', '06:47')
  const hoje = Date.UTC(2026, 11, 6) / 86400_000
  // Acha um uid cuja vez (período 3 e 30) cai hoje, ou não.
  const achar = (periodo: number, cai: boolean, outro?: number) => {
    for (let i = 0; i < 5000; i++) {
      const uid = `u${i}`
      if (vezDoAluno(uid, hoje, periodo) === cai && (outro == null || vezDoAluno(uid, hoje, outro) === false)) return uid
    }
    throw new Error('sem uid')
  }
  const vazio = { mesos: [], anamneses: [], feedbacks: [], cardios: [] }
  const ativo = (uid: string, extra: Record<string, unknown> = {}) => aluno(uid, brasilia('2026-12-30'), extra)
  const rodar = (alunos: unknown[], dados: Record<string, unknown> = {}) => quaisTarefas({ alunos, ...vazio, ...dados } as never, quando)

  it('anamnese: primeira, só no dia da vez do aluno', () => {
    const vez = achar(3, true, 30)
    const fora = achar(3, false)
    expect(rodar([ativo(vez)]).manha).toEqual([{ uid: vez, tipo: 'anamnese' }])
    expect(rodar([ativo(fora)]).manha).toEqual([])
  })

  it('anamnese: ciclo terminado há <= 30 dias com resposta antes de fim - 7', () => {
    const uid = achar(3, true, 30)
    // início 2026-10-26, 4 semanas: fim = 2026-11-22 (terminou há 14 dias)
    const meso = { alunoId: uid, inicio: '2026-10-26', semanas: 4 }
    const antiga = { alunoId: uid, em: new Date(brasilia('2026-11-10')) }
    const recente = { alunoId: uid, em: new Date(brasilia('2026-11-20')) }
    expect(rodar([ativo(uid)], { mesos: [meso], anamneses: [antiga] }).manha).toEqual([{ uid, tipo: 'anamnese' }])
    // em dia: respondeu nos 7 dias finais
    expect(rodar([ativo(uid)], { mesos: [meso], anamneses: [recente] }).manha).toEqual([])
    // sem ciclo terminado
    expect(rodar([ativo(uid)], { mesos: [{ ...meso, semanas: 12 }], anamneses: [antiga] }).manha).toEqual([])
    // ciclo terminado há mais de 30 dias (fim = 2026-11-05, hoje - fim = 31)
    expect(rodar([ativo(uid)], { mesos: [{ ...meso, inicio: '2026-10-09' }], anamneses: [{ alunoId: uid, em: new Date(brasilia('2026-09-01')) }] }).manha).toEqual([])
    // exatamente 30 dias (fim = 2026-11-06)
    expect(rodar([ativo(uid)], { mesos: [{ ...meso, inicio: '2026-10-10' }], anamneses: [{ alunoId: uid, em: new Date(brasilia('2026-09-01')) }] }).manha).toEqual([{ uid, tipo: 'anamnese' }])
  })

  it('pesquisa: no dia da vez; pula quem enviou há < 30 dias e quando a anamnese sai', () => {
    const uid = achar(30, true)
    const respondeu = { alunoId: uid, em: new Date(brasilia('2026-11-20')) }
    const velho = { alunoId: uid, em: new Date(brasilia('2026-10-20')) }
    const ana = { alunoId: uid, em: new Date(brasilia('2026-12-01')) }
    expect(rodar([ativo(uid)], { anamneses: [ana] }).manha).toEqual([{ uid, tipo: 'pesquisa' }])
    expect(rodar([ativo(uid)], { anamneses: [ana], feedbacks: [velho] }).manha).toEqual([{ uid, tipo: 'pesquisa' }])
    expect(rodar([ativo(uid)], { anamneses: [ana], feedbacks: [respondeu] }).manha).toEqual([])
    // sem anamnese (sai a primeira) e é a vez dos dois: só a anamnese
    for (let i = 0; i < 5000; i++) {
      const u = `x${i}`
      if (vezDoAluno(u, hoje, 30) && vezDoAluno(u, hoje, 3)) {
        expect(rodar([ativo(u)]).manha).toEqual([{ uid: u, tipo: 'anamnese' }])
        break
      }
    }
  })

  it('cardio: registro de 14 dias atrás sim, 15 não, hoje não', () => {
    const c = (dia: string) => [{ alunoId: 'c', dia }]
    expect(rodar([ativo('c')], { cardios: c('2026-11-22') }).noite).toEqual([{ uid: 'c', tipo: 'cardio-hoje' }])
    expect(rodar([ativo('c')], { cardios: c('2026-11-21') }).noite).toEqual([])
    expect(rodar([ativo('c')], { cardios: [...c('2026-12-05'), ...c('2026-12-06')] }).noite).toEqual([])
  })

  it('deixa de fora aluno inativo, presencial ou vencido', () => {
    const cardios = ['i', 'p', 'v'].map((alunoId) => ({ alunoId, dia: '2026-12-05' }))
    const lista = [ativo('i', { status: 'inativo' }), ativo('p', { presencial: true }), aluno('v', brasilia('2026-12-05'))]
    expect(rodar(lista, { cardios })).toEqual({ manha: [], noite: [] })
  })
})

describe('quaisConvidar (campanha de feedback)', () => {
  const quando = brasilia('2026-12-06', '06:47')
  const hoje = Date.UTC(2026, 11, 6) / 86400_000
  const achar = (cai: boolean) => {
    for (let i = 0; i < 5000; i++) if (vezDoAluno(`c${i}`, hoje + 3, 7) === cai) return `c${i}`
    throw new Error('sem uid')
  }
  const vez = achar(true)
  const ativo = (uid: string, extra: Record<string, unknown> = {}) => aluno(uid, brasilia('2026-12-30'), extra)
  const ligada = { ativa: true, publico: 'todos', piloto: [] }
  const rodar = (alunos: unknown[], extra: Record<string, unknown> = {}) => quaisConvidar({ alunos, feedbacks: [], campanha: ligada, outrosHoje: new Set(), ...extra } as never, quando)

  it('desligada ou sem resposta do Worker: ninguém', () => {
    expect(rodar([ativo(vez)], { campanha: { ...ligada, ativa: false } })).toEqual([])
    expect(rodar([ativo(vez)], { campanha: null })).toEqual([])
  })

  it('1 dia por semana para cada aluno do público', () => {
    expect(rodar([ativo(vez)])).toEqual([{ uid: vez, tipo: 'campanha-feedback' }])
    expect(rodar([ativo(achar(false))])).toEqual([])
    expect(rodar([ativo(vez)], { campanha: { ativa: true, publico: 'piloto', piloto: [] } })).toEqual([])
    expect(rodar([ativo(vez)], { campanha: { ativa: true, publico: 'piloto', piloto: [vez] } })).toHaveLength(1)
  })

  it('pula inativo, presencial, vencido, outra tarefa no dia, aviso de mensalidade e quem respondeu com nome em 60 dias', () => {
    expect(rodar([ativo(vez, { status: 'inativo' })])).toEqual([])
    expect(rodar([ativo(vez, { presencial: true })])).toEqual([])
    expect(rodar([aluno(vez, brasilia('2026-12-05'))])).toEqual([])
    expect(rodar([ativo(vez)], { outrosHoje: new Set([vez]) })).toEqual([])
    expect(rodar([aluno(vez, brasilia('2026-12-09'))])).toEqual([]) // vence em 3 dias: tem aviso de mensalidade hoje
    expect(rodar([ativo(vez)], { feedbacks: [{ alunoId: vez, em: new Date(brasilia('2026-11-01')) }] })).toEqual([])
    expect(rodar([ativo(vez)], { feedbacks: [{ alunoId: vez, em: new Date(brasilia('2026-09-01')) }] })).toHaveLength(1)
    expect(rodar([ativo(vez)], { feedbacks: [{ em: new Date(brasilia('2026-11-01')) }] })).toHaveLength(1) // anônimo não conta
  })

  it('às 18h13 de Brasília, fora dos minutos do antes-do-treino', () => {
    expect(horarioConvite('2026-12-06')).toBe(brasilia('2026-12-06', '18:13'))
    expect((horarioConvite('2026-12-06') / 60_000) % 5).not.toBe(0)
  })
})
