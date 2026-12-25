// Integridade da publicação/limpeza (#555): commit em voo, resposta perdida, leitura incerta, repetição, alarme,
// cota e isolamento. Workerd real; identidade técnica FICTÍCIA; relógio dado por `vencer(agora)`.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Miniflare, type MiniflareOptions } from 'miniflare'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DIA_MS, fimCiclo, RESPOSTA_MS } from '../../push/src/prazos'
import { DONO, empacotarWorker, firestoreFalso, inscricaoFicticia, MARCAS, s, token, VIDEO, type Falha, type Marca } from './apoio'

const fs = firestoreFalso()
const FALHAS: Falha[] = ['401', '403', '404', '500', 'json', 'campos', 'nome', 'rede']
const MIN = 60_000
let pasta = ''
let script = ''
let mf: Miniflare
let legado: Miniflare // sem TECNICO_EMULADOR

const opcoes = (extra: Record<string, string>, sub: string): MiniflareOptions => ({
  name: 'vfit-descanso', modules: true, script, compatibilityDate: '2026-06-01', bindings: { VIDEOS: '1', ...extra },
  durableObjects: { DESCANSO: { className: 'Descanso', useSQLite: true }, MIDIA: { className: 'Midia', useSQLite: true } },
  durableObjectsPersist: join(pasta, sub), outboundService: fs.atender,
})

beforeAll(async () => {
  // Só no teste: derruba a gravação de `meta` no meio de um "iniciar" (queda entre reservar a cota e gravar).
  script = `${await empacotarWorker()}
Midia.prototype.interromper = async function (m) {
  const put = this.ctx.storage.put
  this.ctx.storage.put = function (k, ...v) { if (k === 'meta') throw new Error('queda'); return put.call(this, k, ...v) }
  try { await this.iniciar(m) } catch {} finally { this.ctx.storage.put = put }
}`
  pasta = mkdtempSync(join(tmpdir(), 'midia-integridade-'))
  mf = new Miniflare(opcoes({ TECNICO_EMULADOR: '1' }, 'tecnico'))
  legado = new Miniflare(opcoes({}, 'legado'))
}, 60_000)

beforeEach(() => fs.limpar())

afterAll(async () => {
  await mf?.dispose()
  await legado?.dispose()
  if (pasta) rmSync(pasta, { recursive: true, force: true })
})

async function objeto(nome: string, em = mf, ligacao = 'MIDIA'): Promise<any> {
  const ns = (await em.getDurableObjectNamespace(ligacao)) as any
  return ns.get(ns.idFromName(nome))
}
const video = (m: Marca, id: string, em = mf) => objeto(`midia:${m.projeto}:${id}`, em)
const saldo = async (): Promise<number> => (await objeto('__cota')).saldo()
const meta = async (m: Marca, id: string) => (await video(m, id)).meta()

const chamar = (m: Marca, uid: string, caminho: string, method: string, body?: string | Uint8Array, em = mf) =>
  em.dispatchFetch(`https://w.test${caminho}`, { method, body, headers: { Authorization: `Bearer ${token(m.projeto, uid)}`, Origin: m.origem } })
const rota = (rotaDe: string) => (m: Marca, uid: string, id: string, em = mf) => chamar(m, uid, `/midia/${rotaDe}`, 'POST', JSON.stringify({ id }), em)
const concluir = rota('concluir')
const pedirLink = rota('link')
const apagar = rota('apagar')
const iniciar = (m: Marca, uid: string, id: string, em = mf) => chamar(m, uid, '/midia/iniciar', 'POST', JSON.stringify({ id, bytes: VIDEO.length, mime: 'video/mp4' }), em)
const corpo = async (r: Awaited<ReturnType<typeof concluir>>) => ({ status: r.status, ...((await r.json()) as Record<string, unknown>) })

let n = 0
let aluno: string = DONO
const novoId = (m: Marca) => `${m.m}${String(++n).padStart(19, '0')}`
const hojeSP = (dias = 0) => new Date(Date.now() - 3 * 3600_000 + dias * DIA_MS).toISOString().slice(0, 10)
const chaveDoc = (m: Marca, id: string) => `${m.projeto}/midias/${id}`
const chaveMeso = (m: Marca, id: string) => `${m.projeto}/mesos/${id}`
function meso(m: Marca) {
  const id = `meso${m.m}${++n}`
  fs.gravar(chaveMeso(m, id), { alunoId: s(aluno), inicio: s(hojeSP(-7)), semanas: { integerValue: '3' } })
  return id
}
const campos = (m: Marca, id: string) => fs.docs.get(chaveDoc(m, id))!.fields
function registro(m: Marca, id: string, uid: string, tipo: 'execucao' | 'orientacao', mesoId: string, respondeA?: string) {
  fs.gravar(chaveDoc(m, id), {
    tipo: s(tipo), alunoId: s(aluno), autor: s(uid), status: s('enviando'), bytes: { integerValue: String(VIDEO.length) },
    exercicioId: s('supino'), sessao: { mapValue: { fields: { mesoId: s(mesoId) } } }, ...(respondeA ? { respondeA: s(respondeA) } : {}),
  })
}
async function subir(m: Marca, uid: string, tipo: 'execucao' | 'orientacao', mesoId: string, respondeA?: string, em = mf, id = novoId(m)) {
  registro(m, id, uid, tipo, mesoId, respondeA)
  expect((await iniciar(m, uid, id, em)).status).toBe(200)
  expect((await chamar(m, uid, `/midia/parte?id=${id}&n=0`, 'PUT', VIDEO, em)).status).toBe(200)
  return id
}
async function publicado(m: Marca, uid: string, tipo: 'execucao' | 'orientacao', mesoId = meso(m)) {
  const id = await subir(m, uid, tipo, mesoId)
  expect((await concluir(m, uid, id)).status).toBe(200)
  return id
}
const toca = async (m: Marca, id: string, agora = Date.now()) => (await (await video(m, id)).ler(0, 1, agora)) !== null

describe.each(MARCAS)('integridade: $projeto', (m) => {
  // Gente nova a cada teste: o limite de envios é por conta.
  let coach = ''
  let outroCoach = ''
  beforeEach(() => {
    coach = `coach${m.m}${++n}`
    outroCoach = `coach2${m.m}${n}`
    aluno = `aluno${m.m}${n}`
  })
  const contaDoAluno = () => objeto(m.projeto === 'forca--app' ? aluno : `${m.projeto}:${aluno}`, mf, 'DESCANSO')

  it('F1: cancelar ou apagar com o commit em voo não remove nada; a publicação termina', async () => {
    const ori = await subir(m, coach, 'orientacao', meso(m))
    const b = fs.segurar('commit')
    const c = concluir(m, coach, ori)
    await b.chegou
    expect((await apagar(m, coach, ori)).status).toBe(409)
    expect((await apagar(m, outroCoach, ori)).status).toBe(409)
    b.soltar()
    expect((await c).status).toBe(200)
    expect(await toca(m, ori)).toBe(true)
    expect((await apagar(m, outroCoach, ori)).status, 'publicação resolvida: coach apaga').toBe(200)
  })

  it('F1: resposta perdida ou commit que falhou deixam a publicação pendente: nada é apagado', async () => {
    const perdida = await subir(m, coach, 'orientacao', meso(m))
    fs.modos.push('perde')
    fs.depoisDoCommit(() => fs.falhas.set(chaveDoc(m, perdida), '500'))
    expect((await concluir(m, coach, perdida)).status).toBe(503)
    fs.falhas.clear()
    expect((await apagar(m, outroCoach, perdida)).status).toBe(409)
    // A reconciliação adota o que o Firestore confirma, sem novo commit.
    const antes = fs.commits.length
    await (await video(m, perdida)).vencer(Date.now() + 6 * MIN)
    expect(await meta(m, perdida)).toMatchObject({ completo: true })
    expect(fs.commits.length).toBe(antes)

    const falhou = await subir(m, coach, 'orientacao', meso(m))
    fs.modos.push('falha')
    expect((await concluir(m, coach, falhou)).status).toBe(503)
    expect((await apagar(m, coach, falhou)).status).toBe(409)
    await (await video(m, falhou)).vencer(Date.now() + MIN)
    expect((await apagar(m, coach, falhou)).status, 'ainda pode chegar').toBe(409)
    await (await video(m, falhou)).vencer(Date.now() + 6 * MIN)
    expect((await apagar(m, coach, falhou)).status, 'passada a janela, ainda enviando').toBe(200)
  })

  it('F1: recusa definitiva seguida de leitura "enviando" libera o cancelamento', async () => {
    const ori = await subir(m, coach, 'orientacao', meso(m))
    fs.modos.push('recusa')
    expect((await concluir(m, coach, ori)).status).toBe(503)
    expect((await apagar(m, coach, ori)).status).toBe(200)
    expect(await meta(m, ori)).toBeUndefined()
  })

  it('F1: vídeo do aluno com a 1ª resposta em voo não é apagado pelo coach nem pelo alarme, e não toca depois do prazo', async () => {
    const mesoId = meso(m)
    // Publicado há quase 60 dias: o corte cai com a resposta ainda em voo.
    fs.horaDoCommit(Date.now() - 60 * DIA_MS + MIN)
    const ex = await publicado(m, aluno, 'execucao', mesoId)
    const ori = await subir(m, coach, 'orientacao', mesoId, ex)
    const corte = (await meta(m, ex)).prontoEm + 60 * DIA_MS
    const b = fs.segurar('commit')
    const c = concluir(m, coach, ori)
    await b.chegou
    expect((await apagar(m, coach, ex)).status).toBe(409)
    await (await video(m, ex)).vencer(corte)
    expect(await meta(m, ex)).toBeDefined()
    expect(await toca(m, ex, corte)).toBe(false)
    b.soltar()
    expect(await corpo(await c)).toMatchObject({ status: 200, vinculada: true })
    expect((await apagar(m, coach, ex)).status).toBe(200)
  })

  it('F2/F4: selado com leitura incerta não é apagado às 24 h nem depois; adota quando a leitura volta', async () => {
    for (const falha of FALHAS) {
      const ori = await subir(m, coach, 'orientacao', meso(m))
      fs.modos.push('perde')
      fs.depoisDoCommit(() => fs.falhas.set(chaveDoc(m, ori), falha))
      expect((await concluir(m, coach, ori)).status, falha).toBe(503)
      const inst = await video(m, ori)
      for (const dias of [1, 1, 30]) await inst.vencer(Date.now() + dias * DIA_MS + MIN)
      expect(await inst.meta(), falha).toMatchObject({ completo: false })
      expect(await toca(m, ori), falha).toBe(false)
      fs.falhas.clear()
      await inst.vencer(Date.now() + 2 * DIA_MS)
      expect(await inst.meta(), falha).toMatchObject({ completo: true })
    }
  })

  it('F3/F4/F5: no fim do prazo, leitura incerta guarda o arquivo (sem tocar) por quanto tempo for; volta, vence', async () => {
    for (const falha of FALHAS) {
      const ex = await publicado(m, aluno, 'execucao')
      const mesoId = meso(m)
      const ori = await publicado(m, coach, 'orientacao', mesoId)
      fs.falhas.set(chaveDoc(m, ex), falha)
      fs.falhas.set(chaveMeso(m, mesoId), falha)
      for (const id of [ex, ori]) {
        const inst = await video(m, id)
        const prazo = id === ex ? (await inst.meta()).prontoEm + 60 * DIA_MS : (await inst.meta()).fimCiclo
        for (const depois of [0, 0, 8 * DIA_MS, 90 * DIA_MS]) await inst.vencer(prazo + depois)
        expect(await inst.meta(), `${falha} ${id === ex ? 'execução' : 'orientação'}`).toBeDefined()
        expect(await toca(m, id, prazo), falha).toBe(false)
      }
      fs.falhas.clear()
      for (const id of [ex, ori]) {
        const inst = await video(m, id)
        await inst.vencer((await inst.meta()).prontoEm + 200 * DIA_MS)
        expect(await inst.meta(), falha).toBeUndefined()
      }
    }
  }, 30_000)

  it('F5/F8: ciclo incerto não serve link nem corta; só o confirmado como inexistente vence antes da hora', async () => {
    const mesoId = meso(m)
    const ori = await publicado(m, coach, 'orientacao', mesoId)
    for (const falha of FALHAS) {
      fs.falhas.set(chaveMeso(m, mesoId), falha)
      expect((await pedirLink(m, aluno, ori)).status, falha).toBe(503)
    }
    fs.falhas.clear()
    expect((await pedirLink(m, aluno, ori)).status, 'nada foi cortado').toBe(200)
    fs.docs.delete(chaveMeso(m, mesoId))
    expect((await pedirLink(m, aluno, ori)).status).toBe(404)
  })

  it('F6: o que acontece durante uma leitura não é desfeito pelo retrato antigo', async () => {
    // Reconciliação x confirmação.
    const mesoId = meso(m)
    const ori = await subir(m, coach, 'orientacao', mesoId)
    const inst = await video(m, ori)
    const agora = Date.now()
    expect(await inst.selar(coach, agora)).toBe('ok')
    fs.falhas.set(chaveDoc(m, ori), '500')
    let b = fs.segurar(chaveDoc(m, ori))
    let v = inst.vencer(agora + 6 * MIN)
    await b.chegou
    await inst.confirmar(agora, fimCiclo(hojeSP(-7), 3), mesoId)
    b.soltar()
    await v
    expect(await inst.meta()).toMatchObject({ completo: true, prontoEm: agora })
    // Vencimento x primeira resposta.
    fs.falhas.clear()
    const ex = await publicado(m, aluno, 'execucao')
    const exec = await video(m, ex)
    const pronto = (await exec.meta()).prontoEm
    fs.falhas.set(chaveDoc(m, ex), '500')
    b = fs.segurar(chaveDoc(m, ex))
    v = exec.vencer(pronto + 60 * DIA_MS)
    await b.chegou
    await exec.responder(pronto + DIA_MS)
    b.soltar()
    await v
    expect((await exec.meta()).primeiraRespostaEm).toBe(pronto + DIA_MS)
  })

  it('F7: apagado pela limpeza LGPD durante a publicação: sem ok e sem aviso', async () => {
    await (await contaDoAluno()).inscrever(inscricaoFicticia(`aluno${m.m}`))
    const ori = await subir(m, coach, 'orientacao', meso(m))
    const antes = fs.avisos.length
    const b = fs.segurar('commit')
    const c = concluir(m, coach, ori)
    await b.chegou
    await (await video(m, ori)).apagar()
    b.soltar()
    expect((await c).status).toBe(503)
    expect(await meta(m, ori)).toBeUndefined()
    expect(fs.avisos.length).toBe(antes)
  })

  it('repetir concluir (em fila e ao mesmo tempo): um commit efetivo e um aviso', async () => {
    await (await contaDoAluno()).inscrever(inscricaoFicticia(`aluno${m.m}`))
    const ori = await subir(m, coach, 'orientacao', meso(m))
    const antes = [fs.commits.length, fs.avisos.length]
    expect((await Promise.all([1, 2, 3].map(() => concluir(m, coach, ori)))).map((r) => r.status)).toEqual([200, 200, 200])
    expect((await concluir(m, coach, ori)).status).toBe(200)
    expect([fs.commits.length, fs.avisos.length]).toEqual([antes[0] + 1, antes[1] + 1])
  })

  it('F9: contenção (409) no commit com vínculo não publica sem vínculo', async () => {
    const mesoId = meso(m)
    const ex = await publicado(m, aluno, 'execucao', mesoId)
    const ori = await subir(m, coach, 'orientacao', mesoId, ex)
    fs.modos.push('recusa')
    expect((await concluir(m, coach, ori)).status).toBe(503)
    expect(campos(m, ori).status.stringValue).toBe('enviando')
    expect(await corpo(await concluir(m, coach, ori))).toMatchObject({ status: 200, vinculada: true })
  })

  it('F10: vídeo respondido ilegível não vira publicação sem vínculo', async () => {
    const mesoId = meso(m)
    const ex = await publicado(m, aluno, 'execucao', mesoId)
    const ori = await subir(m, coach, 'orientacao', mesoId, ex)
    for (const falha of FALHAS) {
      fs.falhas.set(chaveDoc(m, ex), falha)
      expect((await concluir(m, coach, ori)).status, falha).toBe(503)
      expect(campos(m, ori).status.stringValue, falha).toBe('enviando')
    }
    fs.falhas.clear()
    fs.docs.delete(chaveDoc(m, ex))
    expect(await corpo(await concluir(m, coach, ori))).toMatchObject({ status: 200, vinculada: false })
  })

  it('F11: sem conseguir reler a execução depois do commit, responde 503 e repetir confirma o vínculo', async () => {
    const mesoId = meso(m)
    const ex = await publicado(m, aluno, 'execucao', mesoId)
    const ori = await subir(m, coach, 'orientacao', mesoId, ex)
    fs.depoisDoCommit(() => fs.falhas.set(chaveDoc(m, ex), '500'))
    expect((await concluir(m, coach, ori)).status).toBe(503)
    fs.falhas.clear()
    expect(await corpo(await concluir(m, coach, ori))).toMatchObject({ status: 200, vinculada: true })
    const em = Date.parse(campos(m, ex).primeiraRespostaEm.timestampValue)
    expect((await meta(m, ex)).primeiraRespostaEm).toBe(em)
    expect(await toca(m, ex, em + RESPOSTA_MS)).toBe(false)
    // Original já removido: o histórico vale e a resposta continua vinculada.
    await (await video(m, ex)).apagar()
    expect(await corpo(await concluir(m, coach, ori))).toMatchObject({ status: 200, vinculada: true })
  })

  it('F12: "iniciar" ao mesmo tempo reserva uma vez; queda no meio não vaza cota', async () => {
    const base = (id: string) => ({ projeto: m.projeto, id, autor: aluno, alunoId: aluno, tipo: 'execucao', bytes: VIDEO.length, mime: 'video/mp4' })
    const antes = await saldo()
    const id = novoId(m)
    const inst = await video(m, id)
    await Promise.all([1, 2, 3].map(() => inst.iniciar(base(id))))
    expect(await saldo()).toBe(antes + VIDEO.length)
    await inst.apagar()
    await inst.apagar()
    expect(await saldo()).toBe(antes)

    const caiu = novoId(m)
    const meio = await video(m, caiu)
    await meio.interromper(base(caiu))
    await meio.vencer(Date.now() + DIA_MS)
    expect(await saldo()).toBe(antes)
    // Queda e nova tentativa: continua uma reserva só.
    await meio.interromper(base(caiu))
    await meio.iniciar(base(caiu))
    expect(await saldo()).toBe(antes + VIDEO.length)
    await meio.apagar()
    expect(await saldo()).toBe(antes)
  })

  it('F13: repetir "iniciar" de um vídeo publicado e já removido não o recria', async () => {
    const ori = await publicado(m, coach, 'orientacao')
    expect((await iniciar(m, coach, ori)).status, 'arquivo ainda lá: retoma').toBe(200)
    expect((await apagar(m, outroCoach, ori)).status).toBe(200)
    const antes = await saldo()
    expect((await iniciar(m, coach, ori)).status).toBe(409)
    expect(await meta(m, ori)).toBeUndefined()
    expect(await saldo()).toBe(antes)
  })

  it('F14: leitura antiga do ciclo, chegando depois, não sobrescreve a nova', async () => {
    const ori = await publicado(m, coach, 'orientacao')
    const inst = await video(m, ori)
    const { fimCiclo: fim } = await inst.meta()
    const agora = Date.now()
    await inst.ajustarCiclo(fim + 7 * DIA_MS, agora + 2000, agora)
    await inst.ajustarCiclo(fim - 7 * DIA_MS, agora + 1000, agora)
    expect((await inst.meta()).fimCiclo).toBe(fim + 7 * DIA_MS)
  })

  it('F15: "pronto" sem a hora do servidor é dado malformado: 503', async () => {
    const ori = await subir(m, coach, 'orientacao', meso(m))
    fs.gravar(chaveDoc(m, ori), { status: s('pronto') })
    expect((await concluir(m, coach, ori)).status).toBe(503)
    expect((await meta(m, ori)).completo).toBe(false)
  })
})

it('mesmo id nas duas marcas: publicar, apagar e vencer em uma não toca arquivo, cota nem documento da outra', async () => {
  const [v, g] = MARCAS
  const id = 'MesmoIdNasDuasMarcas'
  const antes = await saldo()
  await subir(v, DONO, 'execucao', meso(v), undefined, mf, id)
  await subir(g, DONO, 'execucao', meso(g), undefined, mf, id)
  expect((await concluir(v, DONO, id)).status).toBe(200)
  expect(campos(g, id).status.stringValue).toBe('enviando')
  expect((await meta(g, id)).completo).toBe(false)
  const link = await pedirLink(v, DONO, id)
  const url = new URL(((await link.json()) as { url: string }).url)
  url.searchParams.set('p', g.projeto)
  expect((await mf.dispatchFetch(url.toString())).status).toBe(403)
  expect((await pedirLink(g, DONO, id)).status).toBe(404)
  await (await video(v, id)).vencer((await meta(v, id)).prontoEm + 61 * DIA_MS)
  expect(await meta(v, id)).toBeUndefined()
  expect(await meta(g, id)).toBeDefined()
  expect(await saldo()).toBe(antes + VIDEO.length)
  expect((await apagar(g, DONO, id)).status).toBe(200)
  expect(await saldo()).toBe(antes)
  expect(fs.docs.has(chaveDoc(v, id)) && fs.docs.has(chaveDoc(g, id))).toBe(true)
})

it('sem TECNICO_EMULADOR, tudo como antes (inclusive sem leitura em lote)', async () => {
  const [m] = MARCAS
  const ex = await subir(m, DONO, 'execucao', 'mesoqualquer', undefined, legado)
  fs.modos.push('falha')
  expect((await concluir(m, DONO, ex, legado)).status).toBe(503)
  expect((await apagar(m, DONO, ex, legado)).status).toBe(409)
  expect((await concluir(m, DONO, ex, legado)).status).toBe(200)
  expect((await pedirLink(m, DONO, ex, legado)).status).toBe(200)
  const inst = await video(m, ex, legado)
  expect(Object.entries(await inst.meta()).filter(([, v]) => v !== undefined).map(([k]) => k).sort()).toEqual(['alunoId', 'autor', 'avisado', 'bytes', 'completo', 'criadoEm', 'id', 'mime', 'partes', 'projeto', 'prontoEm', 'recebidas', 'tipo'])
  expect((await apagar(m, 'coachV', ex, legado)).status).toBe(200)
  expect((await iniciar(m, DONO, ex, legado)).status, 'recria como hoje').toBe(200)
})
