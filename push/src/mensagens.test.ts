import { describe, expect, it } from 'vitest'
import { checkinPendente, DO_ALUNO, mensagemRobo, pagamentoConfirmado, TREINO } from './mensagens'
import { TIPOS_COACH, type Aviso } from './validar'

describe('mensagemRobo', () => {
  const a = (tipo: Aviso['tipo'], extra: Partial<Aviso> = {}): Aviso => ({ uid: 'u1', tipo, ...extra })
  it('mensalidade abre o Pix e leva valor e data', () => {
    const [m, tipo] = mensagemRobo(a('vence-3d', { valor: 150, venc: '2026-10-16' }))
    expect(m).toEqual({ title: 'Mensalidade vence em 3 dias', body: 'R$ 150,00 · vence 16/10. Toque para pagar.', tag: 'mensalidade', url: '/#/?pagar=1' })
    expect(tipo).toBe('mensalidade')
  })
  it('atraso: venceu, e o de 6 dias avisa da pausa', () => {
    expect(mensagemRobo(a('atraso-1', { valor: 99.9, venc: '2026-10-12' }))[0].body).toBe('R$ 99,90 · venceu 12/10. Toque para pagar.')
    expect(mensagemRobo(a('atraso-6', { venc: '2026-10-07' }))[0].body).toBe('venceu 07/10. Pague para não pausar seu acesso.')
  })
  it('sem valor nem data (robô antigo): texto simples', () => {
    expect(mensagemRobo(a('vence-hoje'))[0].body).toBe('Toque para pagar.')
  })
  it('treino pronto e lembretes abrem o treino; todo toque leva hash', () => {
    for (const t of ['vence-3d', 'vence-hoje', 'atraso-1', 'atraso-3', 'atraso-6', 'treino-hoje', 'antes-treino'] as const) expect(mensagemRobo(a(t))[0].url).toContain('#')
    expect(TREINO.url).toBe('/#/treino')
    expect(mensagemRobo(a('treino-hoje'))[0].url).toBe('/#/treino')
    expect(mensagemRobo(a('antes-treino'))[0].url).toBe('/#/treino')
  })
})

describe('tarefas do aluno', () => {
  const a = (tipo: Aviso['tipo']): Aviso => ({ uid: 'u1', tipo })
  it('anamnese, pesquisa e cardio: tipo tarefas, tag tarefa e destino certo', () => {
    expect(mensagemRobo(a('anamnese'))).toEqual([{ title: 'Sua anamnese está pendente', body: 'Leva 3 minutos e ajuda seu coach a cuidar de você.', tag: 'tarefa', url: '/#/anamnese' }, 'tarefas'])
    expect(mensagemRobo(a('pesquisa'))[0]).toMatchObject({ title: 'Sua opinião ajuda o app', url: '/#/feedback', tag: 'tarefa' })
    expect(mensagemRobo(a('cardio-hoje'))[0]).toMatchObject({ title: 'Fez cardio hoje?', url: '/#/', tag: 'tarefa' })
    expect(mensagemRobo(a('cardio-hoje'))[1]).toBe('tarefas')
  })
  it('check-in pendente abre o treino com ?checkin=1 (meso codificado); sem dado, o treino', () => {
    expect(checkinPendente({ mesoId: 'm 1', semana: 2, treino: 3 })).toEqual({ title: 'Falta o check-in do treino', body: 'Leva 1 minuto e ajuda seu coach a ajustar seu treino.', tag: 'tarefa', url: '/#/treino/m%201/2/3?checkin=1' })
    expect(checkinPendente().url).toBe('/#/treino')
  })
})

describe('pagamentoConfirmado', () => {
  it('cita o novo vencimento quando existe', () => {
    expect(pagamentoConfirmado('2026-11-04').body).toBe('Obrigado! Seu acesso vai até 04/11.')
    expect(pagamentoConfirmado().body).toBe('Obrigado! Seu acesso está em dia.')
    expect(pagamentoConfirmado().url).toBe('/#/')
  })
})

describe('DO_ALUNO (avisos ao coach)', () => {
  const d = { treino: 2, semana: 3 }
  it('diz o aluno, a ação e o treino, e abre a semana do meso (ou o aluno, sem meso)', () => {
    expect(DO_ALUNO.concluiu('Ana', 'u1', { ...d, mesoId: 'm1' })).toMatchObject({ body: 'Ana concluiu o Treino 2 · S3.', url: '/#/meso/m1/semana/3' })
    expect(DO_ALUNO.comentou('Ana', 'u1', { ...d, mesoId: 'm1' }).url).toBe('/#/meso/m1/semana/3')
    expect(DO_ALUNO.iniciou('Ana', 'u1', d).url).toBe('/#/aluno/u1')
    expect(DO_ALUNO.iniciou('Ana', 'u1', d).body).toBe('Ana começou o Treino 2 · S3.')
    expect(DO_ALUNO.comentou('Ana', 'u1', d).body).toBe('Ana escreveu uma anotação no Treino 2 · S3.')
    expect(DO_ALUNO.concluiu('Ana', 'u1').body).toBe('Ana concluiu o treino.')
  })
  it('cardio e check-in abrem os registros; "pagou" abre o aluno na lista', () => {
    expect(DO_ALUNO.cardio('Ana', 'u1').url).toBe('/#/aluno/u1/registros')
    expect(DO_ALUNO.checkin('Ana', 'u1').url).toBe('/#/aluno/u1/registros')
    expect(DO_ALUNO.pagou('Ana', 'u1').url).toBe('/#/alunos?aluno=u1')
  })
  it('uid vai codificado na URL e toda URL tem hash', () => {
    expect(DO_ALUNO.pagou('Ana', 'a&b=1').url).toBe('/#/alunos?aluno=a%26b%3D1')
    for (const t of TIPOS_COACH) expect(DO_ALUNO[t]('Ana', 'u1', d).url).toContain('#')
  })
  it('eventos da agenda abrem a agenda', () => {
    for (const t of ['avaliacao', 'desmarcou', 'reposicao', 'remarcou'] as const) expect(DO_ALUNO[t]('Ana', 'u1').url).toBe('/#/agenda')
  })
})
