// Testa tools/limpeza-lgpd.mjs contra os emuladores de Firestore e Auth: `npm run test:rules`.
import { execFileSync } from 'node:child_process'
import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, Timestamp } from 'firebase-admin/firestore'
import { beforeEach, describe, expect, it } from 'vitest'

const HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'
process.env.FIRESTORE_EMULATOR_HOST = HOST
process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH
process.env.GCLOUD_PROJECT = 'demo-forca'
const app = initializeApp({ projectId: 'demo-forca' }, 'limpeza-lgpd-teste')
const db = getFirestore(app)
const auth = getAuth(app)

const rodar = () =>
  execFileSync('node', ['tools/limpeza-lgpd.mjs'], {
    env: { ...process.env, PROJETO: 'demo-forca', FIRESTORE_EMULATOR_HOST: HOST, FIREBASE_AUTH_EMULATOR_HOST: AUTH, GITHUB_STEP_SUMMARY: '', GITHUB_OUTPUT: '' },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

const COLECOES = ['usuarios', 'mesos', 'registros', 'relatorios', 'notas', 'notasVolume', 'fotos', 'ranking', 'cardios', 'feedbacks', 'reports', 'avaliacoes', 'anamneses', 'fisioOrientacoes', 'fisioDores', 'fisioCheckins', 'midias', 'logs', 'exclusoes', 'mcpOperacoes', 'agenda', 'remarcacoes', 'pausasParq', 'cancelamentosReposicao']
const existe = async (p: string) => (await db.doc(p).get()).exists
const login = async (uid: string) => {
  try { await auth.getUser(uid); return true } catch { return false }
}

async function semear(uid: string, papel: string, pedido: boolean) {
  await auth.createUser({ uid, email: `${uid}@x.com` })
  await db.doc(`usuarios/${uid}`).set({ papel, nome: uid, email: `${uid}@x.com`, status: 'ativo' })
  await db.doc(`mesos/m-${uid}`).set({ alunoId: uid, nome: 'Meso' })
  await db.doc(`registros/r-${uid}`).set({ alunoId: uid, cargas: { x: { s1: 10 } } })
  await db.doc(`relatorios/m-${uid}`).set({ alunoId: uid, mesoId: `m-${uid}`, comentario: 'c', liberado: true })
  await db.doc(`notasVolume/nv-${uid}`).set({ alunoId: uid })
  await db.doc(`notas/${uid}`).set({ texto: 'n' })
  await db.doc(`fotos/${uid}`).set({ img: 'data:image/jpeg;base64,AAAA', atualizadoEm: Timestamp.now() })
  await db.doc(`ranking/${uid}`).set({ nome: uid, xp4: 10 })
  await db.doc(`logs/l-${uid}`).set({ uid, em: Timestamp.now() })
  await db.doc(`cardios/${uid}_2026-10-01`).set({ alunoId: uid, dia: '2026-10-01', em: Timestamp.now() })
  await db.doc(`cardios/${uid}_2026-10-02`).set({ alunoId: uid, dia: '2026-10-02', em: Timestamp.now(), min: 30 })
  await db.doc(`feedbacks/f-${uid}`).set({ nota: 5, assunto: 'app', alunoId: uid, em: Timestamp.now() })
  await db.doc(`reports/rp-${uid}`).set({ tipo: 'bug', tela: '#/', versao: 'v', aparelho: 'a', prints: ['data:image/jpeg;base64,AAAA'], autorId: uid, papel: 'aluno', em: Timestamp.now() })
  await db.doc(`avaliacoes/av-${uid}`).set({ alunoId: uid, data: '2026-11-09', pesoKg: 70, dobras: { triceps: 12 }, liberado: true })
  await db.doc(`avaliacoes/av2-${uid}`).set({ alunoId: uid, data: '2026-08-10', pesoKg: 72, liberado: false })
  await db.doc(`anamneses/an-${uid}`).set({ alunoId: uid, respostas: { lesoes: 'segredo' }, versao: 1 })
  await db.doc(`fisioOrientacoes/fi-${uid}`).set({ alunoId: uid, metodoId: 'M04', condicao: 'dado de saúde', sinalRelatado: true })
  await db.doc(`fisioDores/fd-${uid}`).set({ alunoId: uid, exercicio: 'Agachamento', articulacao: 'joelho', tipo: 'dor', intensidade: 7, momento: 'durante', texto: 'dado de saúde' })
  await db.doc(`fisioCheckins/fc-${uid}`).set({ alunoId: uid, sono: 2, estresse: 2, cansaco: 2, alimentacao: 3 })
  await db.doc(`midias/md-${uid}`).set({ alunoId: uid, autor: uid, tipo: 'execucao', status: 'pronto' })
  await db.doc(`agenda/${uid}`).set({ fixos: [{ dia: 2, hora: '18:00' }], atualizadoEm: Timestamp.now() })
  await db.doc(`pausasParq/${uid}`).set({ alunoId: uid })
  await db.doc(`remarcacoes/${uid}_2026-12-07_1`).set({ alunoId: uid, deEm: Timestamp.now(), paraEm: Timestamp.now(), semana: '2026-12-07', criadaEm: Timestamp.now() })
  await db.doc(`cancelamentosReposicao/${uid}_2026-12_1`).set({ alunoId: uid, em: Timestamp.now(), quando: Timestamp.now() })
  await db.doc(`feedbacks/anon-${uid}`).set({ nota: 4, assunto: 'app', em: Timestamp.now() }) // anônimo: fica
  if (pedido) await db.doc(`exclusoes/${uid}`).set({ em: Timestamp.now() })
}
const tudoDe = async (uid: string) =>
  [`usuarios/${uid}`, `mesos/m-${uid}`, `registros/r-${uid}`, `relatorios/m-${uid}`, `notas/${uid}`, `notasVolume/nv-${uid}`, `fotos/${uid}`, `ranking/${uid}`, `logs/l-${uid}`,
   `cardios/${uid}_2026-10-01`, `cardios/${uid}_2026-10-02`, `feedbacks/f-${uid}`, `reports/rp-${uid}`, `avaliacoes/av-${uid}`, `avaliacoes/av2-${uid}`, `anamneses/an-${uid}`, `fisioOrientacoes/fi-${uid}`, `fisioDores/fd-${uid}`, `fisioCheckins/fc-${uid}`, `midias/md-${uid}`, `agenda/${uid}`, `remarcacoes/${uid}_2026-12-07_1`, `pausasParq/${uid}`, `cancelamentosReposicao/${uid}_2026-12_1`]

beforeEach(async () => {
  for (const c of COLECOES) for (const d of (await db.collection(c).get()).docs) await d.ref.delete()
  for (const u of (await auth.listUsers()).users) await auth.deleteUser(u.uid)
  await semear('alunoA', 'aluno', true)
  await semear('alunoB', 'aluno', false)
  await semear('coachC', 'coach', true)
  await db.doc('usuarios/migrado').set({ papel: 'aluno', migradoPara: 'alunoA' })
  await db.doc('logs/velho').set({ uid: 'alunoB', em: Timestamp.fromMillis(Date.now() - 40 * 86400_000) })
  await db.doc('mcpOperacoes/velha').set({ uid: 'coachC', mesoId: 'm-alunoB', em: Timestamp.fromMillis(Date.now() - 40 * 86400_000) })
  await db.doc('mcpOperacoes/recente').set({ uid: 'coachC', mesoId: 'm-alunoB', em: Timestamp.now() })
})

describe('limpeza LGPD', () => {
  it('apaga tudo do aluno com pedido, inclusive o login; não toca em B nem no coach; apaga log antigo', async () => {
    const out = rodar()
    for (const p of await tudoDe('alunoA')) expect(await existe(p), p).toBe(false)
    expect(await existe('usuarios/migrado')).toBe(false)
    expect(await existe('exclusoes/alunoA')).toBe(false)
    expect(await login('alunoA')).toBe(false)

    for (const u of ['alunoB', 'coachC']) {
      for (const p of await tudoDe(u)) expect(await existe(p), p).toBe(true)
      expect(await login(u)).toBe(true)
    }
    expect(await existe('exclusoes/coachC')).toBe(true)
    expect(await existe('logs/velho')).toBe(false)
    expect(await existe('mcpOperacoes/velha')).toBe(false)
    expect(await existe('mcpOperacoes/recente')).toBe(true)
    expect(out).not.toMatch(/alunoA|alunoB|coachC|@x\.com/)
  })

  it('rodar duas vezes não quebra', async () => {
    rodar()
    expect(() => rodar()).not.toThrow()
    expect(await existe('usuarios/alunoB')).toBe(true)
  })

  it('termina o que faltou quando o login já não existe', async () => {
    await auth.deleteUser('alunoA')
    rodar()
    expect(await existe('usuarios/alunoA')).toBe(false)
    expect(await existe('exclusoes/alunoA')).toBe(false)
  })
})
