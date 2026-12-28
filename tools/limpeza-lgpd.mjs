// Limpeza LGPD: para cada pedido em `exclusoes/{uid}` apaga o que o app não alcança
// (registros, relatórios, mesos, cardios, vídeos, feedbacks com nome, reports do beta, avaliações físicas, notas, foto, perfil, logs e o login do Auth). Roda no workflow "Limpeza LGPD".
// O resumo só tem contagens: nunca nome, e-mail ou uid (o log do Actions não guarda dado pessoal).
// Uso local: PROJETO=forca--app (ou gislane-personal-trainer) GOOGLE_APPLICATION_CREDENTIALS=sa.json node limpeza-lgpd.mjs
import { appendFileSync, readFileSync } from 'node:fs'
import { applicationDefault, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { assinarJwt } from './avisos-pagamento.mjs'

// Projeto SEMPRE explícito (env PROJETO): nunca vem do JSON da credencial nem de padrão. Sem ele, sai.
const PROJETOS = { 'forca--app': 'vfit', 'gislane-personal-trainer': 'gislane' }
const emulador = !!process.env.FIRESTORE_EMULATOR_HOST
const projeto = process.env.PROJETO?.trim()
if (!projeto || !(projeto in PROJETOS || (emulador && projeto.startsWith('demo-')))) {
  console.error(`Informe PROJETO: ${Object.keys(PROJETOS).join(' ou ')} (recebido: ${projeto || 'nada'}).`)
  process.exit(1)
}
const marca = PROJETOS[projeto] ?? projeto
initializeApp({ ...(emulador ? {} : { credential: applicationDefault() }), projectId: projeto })
const db = getFirestore()
const auth = getAuth()

// O Worker de notificações (push/) guarda o endereço de push de cada aparelho da pessoa: também precisa esquecer.
// No emulador (testes) não há Worker. Se o Worker falhar, o pedido fica e a limpeza tenta de novo amanhã.
const PUSH_URL = process.env.PUSH_URL || 'https://vfit-descanso.vfitcoach-site.workers.dev'
// `midias`: ids dos vídeos privados da pessoa (lidos aqui, no Firestore), para o Worker apagar os arquivos mesmo
// quando foram registrados sob outro id (aluno presencial que ganhou acesso ao app). Até 500 por chamada.
async function esquecerNoWorker(uid, midias) {
  if (emulador) return
  const sa = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'))
  for (let i = 0; i === 0 || i < midias.length; i += 500) {
    const res = await fetch(`${PUSH_URL}/esquecer`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${assinarJwt(sa, Math.floor(Date.now() / 1000))}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ projeto, uids: [uid], midias: midias.slice(i, i + 500) }),
    })
    if (!res.ok) throw new Error(`Worker de notificações respondeu HTTP ${res.status} ao esquecer um aluno.`)
  }
}

const apagarLotes = async (refs) => {
  for (let i = 0; i < refs.length; i += 400) {
    const lote = db.batch()
    refs.slice(i, i + 400).forEach((r) => lote.delete(r))
    await lote.commit()
  }
}
const refsDe = async (col, campo, uid) => (await db.collection(col).where(campo, '==', uid).get()).docs.map((d) => d.ref)

let apagados = 0
let mantidos = 0
let docs = 0
let logins = 0
for (const pedido of (await db.collection('exclusoes').get()).docs) {
  const uid = pedido.id
  const perfil = await db.doc(`usuarios/${uid}`).get()
  if (perfil.exists && perfil.data().papel === 'coach') {
    mantidos++
    continue
  }
  // Arquivos dos vídeos primeiro (no Worker), enquanto os documentos ainda existem para dar os ids; repetir é seguro.
  const midias = await refsDe('midias', 'alunoId', uid)
  await esquecerNoWorker(uid, midias.map((r) => r.id))
  const refs = [
    ...(await refsDe('registros', 'alunoId', uid)),
    ...(await refsDe('relatorios', 'alunoId', uid)),
    ...(await refsDe('mesos', 'alunoId', uid)),
    ...(await refsDe('notasVolume', 'alunoId', uid)),
    ...(await refsDe('cardios', 'alunoId', uid)),
    ...(await refsDe('feedbacks', 'alunoId', uid)),
    ...(await refsDe('reports', 'autorId', uid)), // reports do beta (prints da tela do aluno)
    ...(await refsDe('avaliacoes', 'alunoId', uid)),
    ...(await refsDe('anamneses', 'alunoId', uid)),
    ...(await refsDe('fisioOrientacoes', 'alunoId', uid)),
    ...(await refsDe('fisioDores', 'alunoId', uid)),
    ...(await refsDe('fisioCheckins', 'alunoId', uid)),
    ...(await refsDe('remarcacoes', 'alunoId', uid)), // agenda das aulas (fase 3)
    ...(await refsDe('agendamentosAvaliacao', 'alunoId', uid)), // avaliações agendadas (fase 5b)
    ...(await refsDe('reposicoes', 'alunoId', uid)), // reposições antes dos créditos (fase 6)
    ...(await refsDe('cancelamentosReposicao', 'alunoId', uid)), // prova de cancelamento (#498)
    ...(await refsDe('desmarcacoes', 'alunoId', uid)),
    ...(await refsDe('origensReposicao', 'alunoId', uid)), // trava por aula de origem (#498)
    ...midias, // vídeos privados (#253); os arquivos já saíram no /esquecer do Worker
    ...(await refsDe('usuarios', 'migradoPara', uid)),
    ...(await refsDe('logs', 'uid', uid)),
    db.doc(`notas/${uid}`),
    db.doc(`fotos/${uid}`),
    db.doc(`ranking/${uid}`),
    db.doc(`agenda/${uid}`),
    db.doc(`pausasParq/${uid}`), // pausa por saúde (PAR-Q)
    db.doc(`usuarios/${uid}`),
  ]
  await apagarLotes(refs)
  docs += refs.length
  try {
    await auth.deleteUser(uid)
    logins++
  } catch (e) {
    if (e?.code !== 'auth/user-not-found') throw e
  }
  await pedido.ref.delete() // por último: se cair antes, roda de novo amanhã
  apagados++
}

const corte = Timestamp.fromMillis(Date.now() - 30 * 86400_000)
let logsVelhos = 0
for (;;) {
  const velhos = await db.collection('logs').where('em', '<', corte).limit(400).get()
  if (velhos.empty) break
  await apagarLotes(velhos.docs.map((d) => d.ref))
  logsVelhos += velhos.size
}

// Os comprovantes não guardam dados de saúde; retenção limitada para reconciliação.
for (;;) {
  const antigos = await db.collection('mcpOperacoes').where('em', '<', corte).limit(400).get()
  if (antigos.empty) break
  await apagarLotes(antigos.docs.map((d) => d.ref))
}

const saida = `## Limpeza LGPD (${marca})\n\n- Pedidos atendidos: ${apagados}\n- Pedidos mantidos (coach): ${mantidos}\n- Documentos apagados: ${docs}\n- Logins apagados: ${logins}\n- Logs com mais de 30 dias apagados: ${logsVelhos}\n`
console.log(saida)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, saida)
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `apagados=${apagados}\n`)
