// Avisos do robô diário, mandados ao Worker (push/). Roda no workflow "Avisos de mensalidade".
// MODO=mensalidade (padrão): quem vence em 3 dias ou hoje. MODO=lembrete: lembrete do treino do dia (seg a sáb);
// com AGENDAR=1 o lembrete é entregue ao Worker para disparar nas próximas 6h47 (sem isso, sai na hora).
// Nessa mesma rodada agendada saem também as tarefas do aluno (anamnese e pesquisa às 10h12, cardio às 19h02 do dia do lembrete)
// e, com a campanha de feedback ligada, o convite às 18h13.
// MODO=tarefas (manual): calcula as tarefas de hoje e manda na hora, manhã e noite juntas.
// Só contagens no log: nunca nome, e-mail ou uid. Sem dependência nova: o JWT é assinado com node:crypto.
// Uso local: PROJETO=forca--app GOOGLE_APPLICATION_CREDENTIALS=sa.json node avisos-pagamento.mjs
import { appendFileSync, readFileSync } from 'node:fs'
import { createSign } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { applicationDefault, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'

const FUSO = 'America/Sao_Paulo'
const LOTE = 20 // plano grátis da Cloudflare: até 50 subpedidos por chamada ao Worker
const PUSH_URL = process.env.PUSH_URL || 'https://vfit-descanso.vfitcoach-site.workers.dev'
const PROJETOS = { 'forca--app': 'vfit', 'gislane-personal-trainer': 'gislane' }

// Data do calendário de Brasília (AAAA-MM-DD). Compara dias, não horas: a virada é à meia-noite de Brasília.
const diaBrasilia = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms)
const numeroDoDia = (chave) => {
  const [a, m, d] = chave.split('-').map(Number)
  return Date.UTC(a, m - 1, d) / 86400_000
}
// pagoAte pode vir como Timestamp do Firestore (toMillis), Date, número (ms) ou texto de data.
const emMillis = (v) => (typeof v?.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : typeof v === 'string' ? Date.parse(v) : v)

// Avisos de mensalidade (só aluno ativo): 3 dias antes, no dia, e depois do vencimento 1, 3 e 6 dias (o acesso pausa no 7º: CARENCIA_DIAS).
// Leva `valor` (mensalidade, R$) e `venc` (dia do vencimento, AAAA-MM-DD, Brasília) quando existem: entram no texto do aviso.
const TIPO_POR_DIAS = { 3: 'vence-3d', 0: 'vence-hoje', [-1]: 'atraso-1', [-3]: 'atraso-3', [-6]: 'atraso-6' }
export function quaisAvisar(alunos, agora) {
  const hoje = numeroDoDia(diaBrasilia(agora))
  const avisos = []
  for (const a of alunos) {
    if (a.papel !== 'aluno' || a.status !== 'ativo' || a.pagoAte == null) continue
    const ms = emMillis(a.pagoAte)
    if (!Number.isFinite(ms)) continue
    const tipo = TIPO_POR_DIAS[numeroDoDia(diaBrasilia(ms)) - hoje]
    // Quem já tocou "Já paguei" não recebe cobrança de atraso enquanto o coach não confere.
    if (!tipo || (tipo.startsWith('atraso') && a.pagamentoInformadoEm != null)) continue
    const aviso = { uid: a.uid, tipo, venc: diaBrasilia(ms) }
    if (typeof a.mensalidade === 'number' && Number.isFinite(a.mensalidade) && a.mensalidade > 0 && a.mensalidade <= 100_000) aviso.valor = a.mensalidade
    avisos.push(aviso)
  }
  return avisos
}

// Sem "Dias de treino" no meso: dias do bloco em que cada treino cai, por frequência (igual a DIAS_AUTO em src/lib/agenda.ts).
const DIAS_AUTO = [[0], [0, 3], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6]]
const diaDaSemana = (n) => (((n + 4) % 7) + 7) % 7 // nº do dia (desde 1970, uma quinta) → 0 = domingo

// O meso pede treino no dia `hoje` (nº do dia)? `feitos` = treinos concluídos na semana atual do meso.
// Com "Dias de treino": só nos dias marcados (o k-ésimo dia marcado do bloco é o Treino k) e enquanto faltar treino na semana.
// Sem eles: calendário automático; lembra no dia planejado e enquanto o aluno estiver atrasado na semana.
// Meso antigo sem frequência válida: lembra (como antes).
function pedeTreino(m, hoje, feitos) {
  const inicio = numeroDoDia(m.inicio)
  const diaBloco = (hoje - inicio) % 7
  const freq = Number.isInteger(m.frequencia) && m.frequencia >= 1 ? Math.min(m.frequencia, 7) : null
  const dias = Array.isArray(m.dias) ? m.dias.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : []
  if (dias.length) {
    if (!dias.includes(diaDaSemana(hoje))) return false
    const k = Array.from({ length: diaBloco + 1 }, (_, i) => diaDaSemana(hoje - diaBloco + i)).filter((d) => dias.includes(d)).length
    return freq == null || (k <= freq && feitos < freq)
  }
  return freq == null || feitos < DIAS_AUTO[freq - 1].filter((d) => d <= diaBloco).length
}

// Lembrete do treino do dia: de segunda a sábado (Brasília), para o aluno do app ativo e em dia, com meso em
// andamento (início <= hoje < início + semanas*7) que pede treino hoje (pedeTreino) e que ainda não concluiu treino hoje.
// mesos: [{ id, alunoId, inicio: 'AAAA-MM-DD', semanas, frequencia?, dias? }];
// registros (dos últimos dias): [{ alunoId, mesoId, semana, realizado, realizadoEm }].
// `agora` = hora em que o aviso chega (no agendado, as 6h47 do dia do lembrete).
export function quaisLembrar(alunos, mesos, registros, agora) {
  const chave = diaBrasilia(agora)
  const hoje = numeroDoDia(chave)
  if (diaDaSemana(hoje) === 0) return []
  const feitos = registros.filter((r) => r.realizado === true)
  const treinaramHoje = new Set(feitos.filter((r) => Number.isFinite(emMillis(r.realizadoEm)) && diaBrasilia(emMillis(r.realizadoEm)) === chave).map((r) => r.alunoId))
  const comTreino = new Set()
  for (const m of mesos) {
    if (typeof m.inicio !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(m.inicio) || !(m.semanas > 0)) continue
    const inicio = numeroDoDia(m.inicio)
    if (inicio > hoje || hoje >= inicio + m.semanas * 7) continue
    const semana = Math.floor((hoje - inicio) / 7) + 1
    if (pedeTreino(m, hoje, feitos.filter((r) => r.mesoId === m.id && r.semana === semana).length)) comTreino.add(m.alunoId)
  }
  const avisos = []
  for (const a of alunos) {
    if (a.papel !== 'aluno' || a.status !== 'ativo' || a.presencial || !comTreino.has(a.uid) || treinaramHoje.has(a.uid)) continue
    const ms = emMillis(a.pagoAte)
    if (!Number.isFinite(ms) || ms <= agora) continue
    avisos.push({ uid: a.uid, tipo: 'treino-hoje' })
  }
  return avisos
}

// Próximas 6h47 de Brasília com pelo menos 10 min de folga: é para quando o robô agendado entrega o lembrete
// ao Worker (o agendador do GitHub atrasa horas; o Worker dispara na hora certa).
export function proximoLembrete(agora) {
  const hoje = Date.parse(`${diaBrasilia(agora)}T06:47:00-03:00`)
  return hoje - agora >= 10 * 60_000 ? hoje : hoje + 86400_000
}

// Horário habitual de início do treino, para avisar ~10 min antes ("antes-treino").
// `inicios`: inicioEm (ms) dos registros dos últimos 28 dias; `diaSemana`: 0 = domingo, do dia do aviso (Brasília).
// Mediana dos inícios no mesmo dia da semana (>= 2 amostras); senão a mediana geral (>= 3); senão null.
// Devolve o minuto do dia (Brasília) em que o aviso sai: mediana - 10 min, arredondado para baixo em faixas de 5 min
// (alunos de horário parecido caem no mesmo lote). Fora de 05:00 a 21:59 devolve null (vale o lembrete normal das 6h47).
const MIN_ANTECEDENCIA = 10
const mediana = (v) => {
  const o = [...v].sort((a, b) => a - b)
  const m = o.length >> 1
  return o.length % 2 ? o[m] : Math.floor((o[m - 1] + o[m]) / 2)
}
export function horarioHabitual(inicios, diaSemana) {
  const amostras = inicios.filter(Number.isFinite).map((ms) => {
    const local = ms - 3 * 3600_000 // Brasília = UTC-3, sem horário de verão
    return { dia: new Date(local).getUTCDay(), min: Math.floor((((local % 86400_000) + 86400_000) % 86400_000) / 60_000) }
  })
  const doDia = amostras.filter((a) => a.dia === diaSemana)
  const base = doDia.length >= 2 ? doDia : amostras.length >= 3 ? amostras : null
  if (!base) return null
  const aviso = Math.floor((mediana(base.map((a) => a.min)) - MIN_ANTECEDENCIA) / 5) * 5
  return aviso < 5 * 60 || aviso >= 22 * 60 ? null : aviso
}

// Separa quem recebe o aviso na faixa do horário habitual de quem fica no lembrete das 6h47.
// `avisos`: saída de quaisLembrar; `iniciosPorAluno`: Map uid -> [inicioEm ms]; `diaChave`: AAAA-MM-DD do aviso.
// Devolve { padrao: avisos 'treino-hoje', faixas: Map<quando (ms), avisos 'antes-treino'> }.
// Cada aluno aparece em um só lugar (no máximo 1 aviso por dia).
export function agruparPorHorario(avisos, iniciosPorAluno, diaChave) {
  const diaSemana = diaDaSemana(numeroDoDia(diaChave))
  const padrao = []
  const faixas = new Map()
  for (const a of avisos) {
    const min = horarioHabitual(iniciosPorAluno.get(a.uid) ?? [], diaSemana)
    if (min == null) {
      padrao.push(a)
      continue
    }
    const quando = Date.parse(`${diaChave}T00:00:00-03:00`) + min * 60_000
    faixas.set(quando, [...(faixas.get(quando) ?? []), { uid: a.uid, tipo: 'antes-treino' }])
  }
  return { padrao, faixas }
}

// Tarefas do aluno (push): anamnese, pesquisa e cardio. Mesmo público do lembrete: aluno ativo, em dia e do app.
// Hash estável do uid espalha os alunos pelos dias sem guardar nada: a cada `periodo` dias, cada aluno cai 1 vez.
const hashUid = (uid) => [...String(uid)].reduce((s, c, i) => (s + c.charCodeAt(0) * (i + 1)) % 1_000_003, 0)
export const vezDoAluno = (uid, dia, periodo) => (dia + hashUid(uid)) % periodo === 0

// Horários fixos das tarefas no dia `diaChave` (AAAA-MM-DD, Brasília).
// Nunca em minuto múltiplo de 5: as faixas do "antes do treino" (agruparPorHorario) usam esses minutos, e o 1º lote
// de um horário (inicio: true) troca TUDO o que estava guardado para ele (apagaria o lembrete do treino).
export const horariosTarefas = (diaChave) => ({ manha: Date.parse(`${diaChave}T10:12:00-03:00`), noite: Date.parse(`${diaChave}T19:02:00-03:00`) })

const DIA_ISO = /^\d{4}-\d{2}-\d{2}$/
// Espelha precisaAtualizar (src/lib/anamnese.ts) e fimISO/RELATORIO_DIAS (src/lib/relatorio.ts): fim = início + 7*semanas - 1.
// mesos: [{ alunoId, inicio, semanas }]; anamneses: [{ alunoId, em }]; feedbacks: [{ alunoId, em }]; cardios: [{ alunoId, dia }].
// `quando` = ms de referência do dia (Brasília). Devolve { manha, noite } com avisos { uid, tipo }.
export function quaisTarefas({ alunos, mesos, anamneses, feedbacks, cardios }, quando) {
  const chave = diaBrasilia(quando)
  const hoje = numeroDoDia(chave)
  const porAluno = (lista) => {
    const m = new Map()
    for (const x of lista) m.set(x.alunoId, [...(m.get(x.alunoId) ?? []), x])
    return m
  }
  const anamPor = porAluno(anamneses)
  const mesosPor = porAluno(mesos)
  const feedPor = porAluno(feedbacks)
  const cardioPor = porAluno(cardios)
  const manha = []
  const noite = []
  for (const a of alunos) {
    if (a.papel !== 'aluno' || a.status !== 'ativo' || a.presencial) continue
    const pago = emMillis(a.pagoAte)
    if (!Number.isFinite(pago) || pago <= quando) continue
    // Anamnese: primeira, ou ciclo terminado há até 30 dias com a última resposta antes dos 7 dias finais. A cada 3 dias.
    const docs = anamPor.get(a.uid) ?? []
    let anamnese = false
    if (vezDoAluno(a.uid, hoje, 3)) {
      if (!docs.length) anamnese = true
      else {
        const ultima = Math.max(...docs.map((d) => numeroDoDia(diaBrasilia(emMillis(d.em) ?? quando))))
        anamnese = (mesosPor.get(a.uid) ?? []).some((m) => {
          if (typeof m.inicio !== 'string' || !DIA_ISO.test(m.inicio) || !(m.semanas > 0)) return false
          const fim = numeroDoDia(m.inicio) + 7 * m.semanas - 1
          return hoje > fim && hoje - fim <= 30 && ultima < fim - 7
        })
      }
    }
    if (anamnese) manha.push({ uid: a.uid, tipo: 'anamnese' })
    // Pesquisa: 1 vez a cada 30 dias, pula quem enviou com nome nos últimos 30 dias e quem já recebe a anamnese hoje.
    else if (vezDoAluno(a.uid, hoje, 30) && !(feedPor.get(a.uid) ?? []).some((f) => (emMillis(f.em) ?? 0) >= quando - 30 * 86400_000)) manha.push({ uid: a.uid, tipo: 'pesquisa' })
    // Cardio: registrou nos 14 dias anteriores e ainda não hoje.
    const dias = (cardioPor.get(a.uid) ?? []).filter((c) => typeof c.dia === 'string' && DIA_ISO.test(c.dia)).map((c) => numeroDoDia(c.dia))
    if (dias.some((d) => d >= hoje - 14 && d <= hoje - 1) && !dias.includes(hoje)) noite.push({ uid: a.uid, tipo: 'cardio-hoje' })
  }
  return { manha, noite }
}

// Campanha de feedback (#352): convite por notificação às 18h13 do dia do lembrete, só com a campanha ligada.
// Mesmo público das tarefas (ativo, em dia, do app) e dentro do público da campanha (piloto ou todos). Cada aluno entra
// no máximo 1 dia por semana (vezDoAluno); o Worker decide o resto: 2 convites a cada 60 dias com 7 de intervalo,
// pausa de 60 dias depois de responder, "Agora não", "Não me convide", nunca no dia de aviso de mensalidade.
// Pula quem já recebe outra tarefa no dia, quem tem aviso de mensalidade no dia e quem enviou opinião com nome nos
// últimos 60 dias. campanha: { ativa, publico: 'piloto' | 'todos', piloto: [uid] }; outrosHoje: Set de uids com outro aviso.
export const horarioConvite = (diaChave) => Date.parse(`${diaChave}T18:13:00-03:00`)
export function quaisConvidar({ alunos, feedbacks, campanha, outrosHoje }, quando) {
  if (campanha?.ativa !== true) return []
  const hoje = numeroDoDia(diaBrasilia(quando))
  const piloto = new Set(Array.isArray(campanha.piloto) ? campanha.piloto : [])
  const todos = campanha.publico === 'todos'
  const mensalidade = new Set(quaisAvisar(alunos, quando).map((a) => a.uid))
  const responderam = new Set(feedbacks.filter((f) => f.alunoId && (emMillis(f.em) ?? 0) >= quando - 60 * 86400_000).map((f) => f.alunoId))
  const convites = []
  for (const a of alunos) {
    if (a.papel !== 'aluno' || a.status !== 'ativo' || a.presencial) continue
    const pago = emMillis(a.pagoAte)
    if (!Number.isFinite(pago) || pago <= quando) continue
    if (!todos && !piloto.has(a.uid)) continue
    if (!vezDoAluno(a.uid, hoje + 3, 7) || outrosHoje?.has(a.uid) || mensalidade.has(a.uid) || responderam.has(a.uid)) continue
    convites.push({ uid: a.uid, tipo: 'campanha-feedback' })
  }
  return convites
}

const base64url = (buf) => Buffer.from(buf).toString('base64url')

export function assinarJwt(sa, agoraSeg) {
  const header = { alg: 'RS256', typ: 'JWT', kid: sa.private_key_id }
  const payload = { iss: sa.client_email, aud: 'vfit-push-avisos', iat: agoraSeg, exp: agoraSeg + 300 }
  const entrada = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`
  const assinatura = createSign('RSA-SHA256').update(entrada).sign(sa.private_key)
  return `${entrada}.${base64url(assinatura)}`
}

async function executar() {
  const projeto = process.env.PROJETO?.trim()
  if (!projeto || !(projeto in PROJETOS)) {
    console.error(`Informe PROJETO: ${Object.keys(PROJETOS).join(' ou ')} (recebido: ${projeto || 'nada'}).`)
    process.exit(1)
  }
  const marca = PROJETOS[projeto]
  const credencial = process.env.GOOGLE_APPLICATION_CREDENTIALS
  if (!credencial) throw new Error('GOOGLE_APPLICATION_CREDENTIALS não definido.')
  const sa = JSON.parse(readFileSync(credencial, 'utf8'))

  initializeApp({ credential: applicationDefault(), projectId: projeto })
  const db = getFirestore()
  const agora = Date.now()
  const lembrete = process.env.MODO === 'lembrete'
  const tarefas = process.env.MODO === 'tarefas'
  const snap = await db.collection('usuarios').select('papel', 'status', 'pagoAte', 'presencial', 'mensalidade', 'pagamentoInformadoEm').get()
  const alunos = snap.docs.map((d) => ({ uid: d.id, papel: d.get('papel'), status: d.get('status'), pagoAte: d.get('pagoAte'), presencial: d.get('presencial'), mensalidade: d.get('mensalidade'), pagamentoInformadoEm: d.get('pagamentoInformadoEm') }))
  // Lembrete agendado (AGENDAR=1): calcula para as próximas 6h47 e o Worker guarda até lá.
  const quando = lembrete && process.env.AGENDAR === '1' ? proximoLembrete(agora) : undefined
  let avisos = []
  const iniciosPorAluno = new Map()
  let faixas = new Map()
  const mesos = lembrete || tarefas ? (await db.collection('mesos').select('alunoId', 'inicio', 'semanas', 'frequencia', 'dias').get()).docs.map((d) => ({ id: d.id, ...d.data() })) : []
  if (lembrete) {
    // Mexidos nos últimos 28 dias (filtro de um campo só, sem índice composto): os 8 últimos dias contam os treinos da
    // semana do meso; os 28 dão o horário habitual (inicioEm) do aviso "antes do treino".
    const recentes = (await db.collection('registros').where('atualizadoEm', '>=', new Date(agora - 28 * 86400_000)).select('alunoId', 'mesoId', 'semana', 'realizado', 'realizadoEm', 'inicioEm', 'atualizadoEm').get()).docs.map((d) => d.data())
    const corte8 = agora - 8 * 86400_000
    avisos = quaisLembrar(alunos, mesos, recentes.filter((r) => (emMillis(r.atualizadoEm) ?? 0) >= corte8), quando ?? agora)
    if (quando) {
      for (const r of recentes) {
        const ms = emMillis(r.inicioEm)
        // Editar treino antigo muda atualizadoEm mas não inicioEm: só vale início dos últimos 28 dias.
        if (!r.alunoId || !Number.isFinite(ms) || ms < agora - 28 * 86400_000 || ms > agora) continue
        iniciosPorAluno.set(r.alunoId, [...(iniciosPorAluno.get(r.alunoId) ?? []), ms])
      }
      ;({ padrao: avisos, faixas } = agruparPorHorario(avisos, iniciosPorAluno, diaBrasilia(quando)))
      // Faixa fora da janela do Worker (de 2 min a 35 h à frente): o aluno volta para o lembrete das 6h47.
      for (const [hora, lista] of [...faixas]) {
        if (hora >= agora + 2 * 60_000 && hora <= agora + 35 * 3600_000) continue
        faixas.delete(hora)
        avisos.push(...lista.map((a) => ({ uid: a.uid, tipo: 'treino-hoje' })))
      }
    }
  } else if (!tarefas) avisos = quaisAvisar(alunos, agora)
  const conta = (t) => avisos.filter((a) => a.tipo === t).length
  const [tres, atrasados] = [conta('vence-3d'), avisos.filter((a) => a.tipo.startsWith('atraso')).length]

  // Manda os avisos em lotes. Agendado: pelo menos um lote (mesmo vazio), para trocar a lista guardada de uma rodada anterior.
  const mandar = async (lista, hora, limparDia) => {
    let n = 0
    for (let i = 0; i < Math.max(lista.length, hora ? 1 : 0); i += LOTE) {
      const lote = lista.slice(i, i + LOTE)
      const jwt = assinarJwt(sa, Math.floor(Date.now() / 1000))
      const res = await fetch(`${PUSH_URL}/aviso-pagamento`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${jwt}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ projeto, avisos: lote, ...(hora ? { quando: hora, inicio: i === 0, ...(limparDia && i === 0 ? { limparDia } : {}) } : {}) }),
      })
      if (!res.ok) throw new Error(`Worker respondeu HTTP ${res.status} (${marca}).`)
      const r = await res.json()
      n += r.enviados ?? r.agendados ?? 0
    }
    return n
  }
  let enviados = await mandar(avisos, quando, quando ? diaBrasilia(quando) : undefined)
  // Faixas do horário habitual: um envio por faixa (cada `quando` troca só o que já estava guardado para ele).
  let naFaixa = 0
  for (const [hora, lista] of [...faixas].sort((a, b) => a[0] - b[0])) {
    enviados += await mandar(lista, hora)
    naFaixa += lista.length
  }
  // Tarefas do aluno (só campos sem saúde). Agendado: depois do lembrete, nos horários fixos do dia do lembrete; manual: na hora.
  let resumoTarefas = ''
  if (tarefas || quando) {
    const ref = quando ?? agora
    const dia = diaBrasilia(ref)
    const dados = {
      alunos,
      mesos,
      anamneses: (await db.collection('anamneses').select('alunoId', 'em').get()).docs.map((d) => d.data()),
      // 61 dias: a pesquisa olha 30, o convite da campanha olha 60.
      feedbacks: (await db.collection('feedbacks').where('em', '>=', new Date(agora - 61 * 86400_000)).select('alunoId', 'em').get()).docs.map((d) => d.data()),
      cardios: (await db.collection('cardios').where('dia', '>=', diaBrasilia(ref - 15 * 86400_000)).select('alunoId', 'dia').get()).docs.map((d) => d.data()),
    }
    const { manha, noite } = quaisTarefas(dados, ref)
    const h = horariosTarefas(dia)
    let pulados = 0
    let enviadosTarefas = 0
    for (const [lista, hora] of [[manha, h.manha], [noite, h.noite]]) {
      if (quando && (hora < agora + 2 * 60_000 || hora > agora + 35 * 3600_000)) {
        pulados++
        continue
      }
      enviadosTarefas += await mandar(lista, quando ? hora : undefined)
    }
    const conta2 = (t) => manha.concat(noite).filter((a) => a.tipo === t).length
    // Convite da campanha: lê o interruptor no Worker; sem resposta, não convida ninguém (e não derruba o resto).
    let convites = []
    let campanhaTexto = 'desligada'
    try {
      const res = await fetch(`${PUSH_URL}/campanha-robo`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${assinarJwt(sa, Math.floor(Date.now() / 1000))}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ projeto }),
      })
      const campanha = res.ok ? await res.json() : null
      if (!campanha) campanhaTexto = `sem resposta (HTTP ${res.status})`
      else if (campanha.ativa) {
        campanhaTexto = campanha.publico === 'todos' ? 'ligada, todos' : `ligada, piloto de ${campanha.piloto?.length ?? 0}`
        const outrosHoje = new Set(manha.concat(noite).map((a) => a.uid))
        convites = quaisConvidar({ alunos, feedbacks: dados.feedbacks, campanha, outrosHoje }, ref)
      }
    } catch {
      campanhaTexto = 'sem resposta'
    }
    // Só na rodada agendada (o manual não manda convite fora de hora). Sempre um lote, mesmo vazio, para trocar a lista
    // guardada de outra rodada (campanha pausada = lista vazia); fora da janela do Worker, pula.
    const horaConvite = horarioConvite(dia)
    if (!quando) convites = []
    else if (horaConvite < agora + 2 * 60_000 || horaConvite > agora + 35 * 3600_000) pulados++
    else enviadosTarefas += await mandar(convites, horaConvite)
    resumoTarefas = `\n## Tarefas do aluno (${marca})\n\n- Anamnese: ${conta2('anamnese')}\n- Pesquisa: ${conta2('pesquisa')}\n- Cardio: ${conta2('cardio-hoje')}\n- Campanha de feedback: ${campanhaTexto}${convites.length ? ` (${convites.length} a convidar)` : ''}\n- ${quando ? 'Agendados' : 'Enviados'}: ${enviadosTarefas}${pulados ? ` (${pulados} fora da janela, pulados)` : ''}\n`
  }

  const saida = tarefas ? resumoTarefas : (lembrete
    ? `## Lembrete do treino do dia (${marca})\n\n- Alunos a lembrar: ${avisos.length + naFaixa} (${naFaixa} no horário habitual, ${faixas.size} faixas)\n- ${quando ? `Agendados para ${new Date(quando).toLocaleString('pt-BR', { timeZone: FUSO })}` : 'Enviados'}: ${enviados}\n`
    : `## Avisos de mensalidade (${marca})\n\n- Vencem em 3 dias: ${tres}\n- Vencem hoje: ${conta('vence-hoje')}\n- Em atraso (1, 3 ou 6 dias): ${atrasados}\n- Enviados: ${enviados}\n`) + resumoTarefas
  console.log(saida)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, saida)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  executar().catch((e) => {
    console.error(`Falha nos avisos: ${e?.message ?? 'erro desconhecido'}`)
    process.exit(1)
  })
}
