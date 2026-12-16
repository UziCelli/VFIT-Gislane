// Ambiente de demonstração nos emuladores (npm run dev:emuladores): só dados de mentira.
// Não é teste: o Playwright só serve para rodar o TypeScript com os ajudantes de ../seed.
// Nunca roda contra produção: os ajudantes falam só com 127.0.0.1 (emuladores, projeto demo-forca).
import { test } from '@playwright/test'
import {
  criarAluno,
  criarAlunoAguardando,
  criarAlunoArquivado,
  criarCoach,
  criarMeso,
  criarRegistro,
  gravarDoc,
  hojeSaoPaulo,
  limparEmuladores,
} from '../seed'
import { DEMO } from './contas'

const DIA = 86_400_000
const isoMais = (iso: string, dias: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + dias * DIA).toISOString().slice(0, 10)
// Segunda-feira de N semanas atrás (calendário de São Paulo).
function segundaHa(semanas: number) {
  const hoje = hojeSaoPaulo()
  const dow = new Date(`${hoje}T12:00:00Z`).getUTCDay() // 0 = domingo
  return isoMais(hoje, -((dow + 6) % 7) - 7 * semanas)
}
const em = (iso: string, hora = '18:30') => new Date(`${iso}T${hora}:00-03:00`)

const serie = (reps: number) => [reps, reps, reps, null, null, null]
const semanas = (n: number, reps: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`w${i + 1}`, serie(reps)]))

const DIVISAO = {
  t1: [{ slotId: 'a', nome: 'Agachamento Livre Halter' }, { slotId: 'b', nome: 'Supino Reto Barra' }],
  t2: [{ slotId: 'a', nome: 'Levantamento Terra Barra' }, { slotId: 'b', nome: 'Rosca Direta Barra' }],
  t3: [{ slotId: 'a', nome: 'Agachamento Frontal Halter' }, { slotId: 'b', nome: 'Supino Reto Barra' }],
}

// Registro de uma sessão já feita (3 séries por exercício).
async function sessao(mesoId: string, alunoId: string, semana: number, treino: number, dia: string, kg: [number, number], reps: [number, number]) {
  const s = (v: number) => ({ s1: v, s2: v, s3: v })
  await criarRegistro(mesoId, alunoId, semana, treino, {
    cargas: { a: s(kg[0]), b: s(kg[1]) },
    reps: { a: s(reps[0]), b: s(reps[1]) },
    realizado: true,
    inicioEm: em(dia, '17:40'),
    realizadoEm: em(dia),
  })
}

// Check-in de fim de treino (1 = ruim, 5 = ótimo). Mesmo id do registro.
const checkin = (mesoId: string, alunoId: string, semana: number, treino: number, dia: string, n: [number, number, number, number]) =>
  gravarDoc(`fisioCheckins/${mesoId}_s${String(semana).padStart(2, '0')}_t${treino}`, {
    alunoId, mesoId, semana, treino, sono: n[0], estresse: n[1], cansaco: n[2], alimentacao: n[3], em: em(dia, '18:35'), atualizadoEm: em(dia, '18:35'),
  })

test('popular emuladores com dados de demonstração', async () => {
  test.setTimeout(120_000)
  await limparEmuladores()
  await criarCoach(DEMO.coach.nome, DEMO.coach.email, DEMO.senha)

  // Ana: meso de 6 semanas na 3ª semana, tudo em dia e check-ins bons.
  const ana = await criarAluno('Ana Demo', 'ana.demo@teste.com', DEMO.senha, 62)
  const inicioAna = segundaHa(2)
  const mesoAna = await criarMeso({ alunoId: ana, nome: 'Meso 1 · Base', frequencia: 3, semanas: 6, inicio: inicioAna, pausaS: 90, divisao: DIVISAO, progressao: { principais: semanas(6, 10), auxiliares: semanas(6, 12) } })
  for (const sem of [1, 2]) for (const t of [1, 2, 3]) {
    const dia = isoMais(inicioAna, (sem - 1) * 7 + (t - 1) * 2)
    await sessao(mesoAna, ana, sem, t, dia, [20 + sem * 2, 30 + sem * 2], [10, 12])
    await checkin(mesoAna, ana, sem, t, dia, [4, 4, 4, 5])
  }

  // Bruno: abaixo da meta na última sessão (vira alerta) e check-ins ruins.
  const bruno = await criarAluno('Bruno Demo', 'bruno.demo@teste.com', DEMO.senha, 84)
  const inicioBruno = segundaHa(1)
  const mesoBruno = await criarMeso({ alunoId: bruno, nome: 'Meso 2 · Força', frequencia: 3, semanas: 4, inicio: inicioBruno, pausaS: 120, divisao: DIVISAO, progressao: { principais: semanas(4, 8), auxiliares: semanas(4, 10) } })
  for (const t of [1, 2, 3]) {
    const dia = isoMais(inicioBruno, (t - 1) * 2)
    await sessao(mesoBruno, bruno, 1, t, dia, [60, 50], t === 3 ? [5, 6] : [8, 10])
    await checkin(mesoBruno, bruno, 1, t, dia, [2, 2, 2, 3])
  }

  // Carla: meso termina em menos de 14 dias e ainda não tem o próximo.
  const carla = await criarAluno('Carla Demo', 'carla.demo@teste.com', DEMO.senha, 58)
  const inicioCarla = segundaHa(2)
  const mesoCarla = await criarMeso({ alunoId: carla, nome: 'Meso 3 · Pico', frequencia: 2, semanas: 4, inicio: inicioCarla, pausaS: 90, divisao: { t1: DIVISAO.t1, t2: DIVISAO.t2 }, progressao: { principais: semanas(4, 8), auxiliares: semanas(4, 10) } })
  for (const sem of [1, 2]) for (const t of [1, 2]) await sessao(mesoCarla, carla, sem, t, isoMais(inicioCarla, (sem - 1) * 7 + (t - 1) * 3), [18, 25], [8, 10])

  // Cadastros nas outras listas.
  await criarAlunoAguardando('Diego Demo', 'diego.demo@teste.com', DEMO.senha)
  await criarAlunoArquivado('Eva Demo', 'eva.demo@teste.com', DEMO.senha)

  // Opiniões: uma com nome (depoimento) e uma anônima.
  await gravarDoc('feedbacks/demo-ana', { nota: 5, assunto: 'treinos', tipo: 'elogio', texto: 'Texto de exemplo: treinos bem explicados e fáceis de seguir.', alunoId: ana, depoimento: true, em: new Date(Date.now() - DIA) })
  await gravarDoc('feedbacks/demo-anonimo', { nota: 3, assunto: 'app', tipo: 'sugestao', texto: 'Texto de exemplo: queria ver o gráfico de evolução maior.', em: new Date(Date.now() - 2 * DIA) })
})
