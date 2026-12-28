// Prova de conceito da presença por ocorrência (#546). Projeto de emulador próprio: não troca as regras dos outros testes.
// Regras, uids e datas fictícios. Roda com `npm run test:rules`.
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { collection, deleteDoc, disableNetwork, doc, enableNetwork, getDoc, getDocs, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch, type Firestore } from 'firebase/firestore'
import { aulasDoPacote, situacaoPacote } from '../../src/lib/aulas'
import { idDesmarcacao, nDoCoach, type Desmarcacao } from '../../src/lib/reposicoes'
import { confirmarPresenca, corrigirPresenca, idPresenca, novaPresenca, type FatosDaAula } from './presenca'

let env: RulesTestEnvironment
const H = 3600_000
const DIA = 24 * H
const agora = Math.floor(Date.now() / 60_000) * 60_000
const ontem = agora - DIA

const aula = (mudar: Partial<FatosDaAula> = {}): FatosDaAula => ({ alunoId: 'ana', especie: 'fixa', origemEm: ontem, inicioEm: ontem, duracaoMin: 60, reposicaoId: null, ...mudar })
const reposicao = (mudar: Partial<FatosDaAula> = {}) => aula({ especie: 'reposicao', inicioEm: ontem + 2 * H, reposicaoId: 'ana_2026-12_1', ...mudar })

const COM_FATOR = { firebase: { sign_in_provider: 'password', sign_in_second_factor: 'totp' } }
const SEM_FATOR = { firebase: { sign_in_provider: 'password' } }
// Cada chamada é um "aparelho" novo (cache próprio).
const como = (uid: string, token: object) => env.authenticatedContext(uid, token as never).firestore() as unknown as Firestore
const coach = () => como('coach', COM_FATOR)
const ref = (db: Firestore, o: FatosDaAula) => doc(db, 'presencas', idPresenca(o))
const gravar = (db: Firestore, o: FatosDaAula, extra: object = {}, uid = 'coach') => setDoc(ref(db, o), { ...novaPresenca(o, uid), ...extra })
const ler = async (o: FatosDaAula) => (await getDoc(ref(coach(), o))).data()!
const semRegras = (fn: (db: Firestore) => Promise<unknown>) => env.withSecurityRulesDisabled(async (c) => void (await fn(c.firestore() as unknown as Firestore)))
const total = async () => (await getDocs(collection(coach(), 'presencas'))).size

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-poc-presenca', firestore: { rules: readFileSync('tests/poc-presenca/presenca.rules', 'utf8'), host: '127.0.0.1', port: 8080 } })
})
afterAll(() => env.cleanup())
beforeEach(async () => {
  await env.clearFirestore()
  await semRegras(async (db) => {
    await setDoc(doc(db, 'usuarios', 'coach'), { papel: 'coach' })
    await setDoc(doc(db, 'usuarios', 'ana'), { papel: 'aluno', status: 'ativo', pacoteFeitas: 0 })
    await setDoc(doc(db, 'usuarios', 'bia'), { papel: 'aluno', status: 'ativo' })
  })
})

describe('quem pode', () => {
  it('coach com 2º fator confirma e lê', async () => {
    await assertSucceeds(gravar(coach(), aula()))
    await assertSucceeds(getDocs(query(collection(coach(), 'presencas'), where('inicioEm', '>=', Timestamp.fromMillis(ontem - DIA)))))
  })

  it('coach sem 2º fator, o próprio aluno, outro aluno, anônimo e sem login não gravam nem leem', async () => {
    await gravar(coach(), aula({ origemEm: ontem - DIA }))
    const quem: [string, Firestore][] = [
      ['coach', como('coach', SEM_FATOR)],
      ['ana', como('ana', SEM_FATOR)],
      ['bia', como('bia', COM_FATOR)],
      ['coach', como('coach', { firebase: { sign_in_provider: 'anonymous' } })],
      ['x', env.unauthenticatedContext().firestore() as unknown as Firestore],
    ]
    for (const [uid, db] of quem) {
      await assertFails(gravar(db, aula(), {}, uid))
      await assertFails(getDoc(ref(db, aula({ origemEm: ontem - DIA }))))
    }
  })
})

describe('formato e identidade', () => {
  it('pós-aula: recusa durante a aula e aceita depois que ela termina', async () => {
    const db = coach()
    const emAndamento = agora - H / 2
    await assertFails(gravar(db, aula({ origemEm: emAndamento, inicioEm: emAndamento })))
    // Encurtar a duração para passar também não vale: mínimo de 30 min e máximo de 180.
    await assertFails(gravar(db, aula({ origemEm: agora - H / 6, inicioEm: agora - H / 6, duracaoMin: 5 })))
    await assertFails(gravar(db, aula({ duracaoMin: 181 })))
    const terminou = agora - H
    await assertSucceeds(gravar(db, aula({ origemEm: terminou, inicioEm: terminou })))
  })

  it('recusa aula que ainda não começou, campo extra e id que não bate com aluno, origem ou espécie', async () => {
    const db = coach()
    await assertFails(gravar(db, aula({ origemEm: agora + DIA, inicioEm: agora + DIA })))
    await assertFails(gravar(db, aula(), { pacoteFeitas: 1 }))
    await assertFails(gravar(db, aula(), { criadaPor: 'outro' }))
    await assertFails(gravar(db, aula(), { criadaEm: Timestamp.fromMillis(ontem) }))
    for (const id of [idPresenca(aula({ alunoId: 'bia' })), idPresenca(aula({ origemEm: ontem - DIA })), idPresenca(reposicao())]) {
      await assertFails(setDoc(doc(db, 'presencas', id), novaPresenca(aula(), 'coach')))
    }
    await assertFails(gravar(db, aula({ reposicaoId: 'ana_2026-12_1' })))
    await assertFails(gravar(db, reposicao({ reposicaoId: null })))
    await assertFails(gravar(db, reposicao({ reposicaoId: 'bia_2026-12_1' })))
    expect(await total()).toBe(0)
  })

  it('remarcada usa a origem: remarcar de novo ou voltar ao horário original não cria outra presença', async () => {
    const db = coach()
    expect(await confirmarPresenca(db, 'coach', aula({ inicioEm: ontem + H }))).toBe('confirmada')
    // A agenda mudou depois (segunda remarcação, ou volta ao original): mesma chave, o fato gravado fica e o coach é avisado.
    expect(await confirmarPresenca(db, 'coach', aula({ inicioEm: ontem + 2 * H }))).toBe('conflito')
    expect(await confirmarPresenca(db, 'coach', aula())).toBe('conflito')
    expect((await ler(aula())).inicioEm.toMillis()).toBe(ontem + H)
    expect(await total()).toBe(1)
  })

  it('fixa e reposição da mesma origem, duas aulas no dia e dupla são documentos separados', async () => {
    const db = coach()
    const casos = [aula(), reposicao(), aula({ origemEm: ontem + 3 * H, inicioEm: ontem + 3 * H }), aula({ alunoId: 'bia' })]
    for (const o of casos) expect(await confirmarPresenca(db, 'coach', o)).toBe('confirmada')
    expect(await total()).toBe(4)
  })

  it('o `n` de desmarcacoes/reposicoes é reaproveitado: como chave, ligaria a presença a outra aula', async () => {
    const segunda = Date.parse('2026-12-07T18:00:00-03:00')
    const quarta = segunda + 2 * DIA
    const primeira: Desmarcacao = { id: idDesmarcacao('ana', '2026-12', nDoCoach([], 'ana', '2026-12', 'repoe')!), alunoId: 'ana', em: segunda, tipo: 'repoe' }
    // O coach apaga a desmarcação de segunda e depois marca a de quarta: o id volta a ser o mesmo.
    const segundaMarca = idDesmarcacao('ana', '2026-12', nDoCoach([], 'ana', '2026-12', 'repoe')!)
    expect(segundaMarca).toBe(primeira.id)
    expect(idPresenca(reposicao({ origemEm: quarta, reposicaoId: segundaMarca }))).not.toBe(idPresenca(reposicao({ origemEm: segunda, reposicaoId: primeira.id })))
  })
})

describe('idempotência e offline', () => {
  it('duplo toque e repetição depois da resposta perdida: uma presença, a primeira preservada', async () => {
    const db = coach()
    const juntos = await Promise.all([confirmarPresenca(db, 'coach', aula()), confirmarPresenca(db, 'coach', aula())])
    expect(juntos.sort()).toEqual(['confirmada', 'ja-confirmada'])
    const primeira = (await ler(aula())).criadaEm
    expect(await confirmarPresenca(coach(), 'coach', aula())).toBe('ja-confirmada')
    await assertFails(gravar(coach(), aula()))
    expect((await ler(aula())).criadaEm).toEqual(primeira)
    expect(await total()).toBe(1)
  })

  it('aparelho offline reconecta depois do outro: não sobrescreve a primeira', async () => {
    const offline = coach()
    await disableNetwork(offline)
    const pendente = confirmarPresenca(offline, 'coach', aula())
    expect(await confirmarPresenca(coach(), 'coach', aula())).toBe('confirmada')
    const primeira = (await ler(aula())).criadaEm
    await enableNetwork(offline)
    expect(await pendente).toBe('ja-confirmada')
    expect((await ler(aula())).criadaEm).toEqual(primeira)
  })

  it('confirmação offline sincronizada durante ou depois da exclusão do aluno é recusada e não recria dados', async () => {
    const durante = coach()
    const depois = coach()
    await disableNetwork(durante)
    await disableNetwork(depois)
    const recusas = [assertFails(gravar(durante, aula())), assertFails(gravar(depois, aula()))]
    await semRegras((d) => setDoc(doc(d, 'exclusoes', 'ana'), { em: Timestamp.now() })) // pedido aberto, perfil ainda existe
    await enableNetwork(durante)
    await recusas[0]
    await semRegras(async (d) => { // limpeza terminou: apaga o perfil e também o pedido
      await deleteDoc(doc(d, 'usuarios', 'ana'))
      await deleteDoc(doc(d, 'exclusoes', 'ana'))
    })
    await enableNetwork(depois)
    await recusas[1]
    expect(await total()).toBe(0)
  })

  it('confirmação offline sincronizada no meio da migração não cria presença no perfil antigo', async () => {
    const atrasado = coach()
    await disableNetwork(atrasado)
    const recusa = assertFails(gravar(atrasado, aula({ origemEm: ontem - DIA, inicioEm: ontem - DIA })))
    const db = coach()
    await confirmarPresenca(db, 'coach', aula())
    await semRegras(async (d) => { // passos 1 e 2 de darAcessoAoApp: perfil novo criado e o antigo ainda existe
      await setDoc(doc(d, 'usuarios', 'ana-app'), { papel: 'aluno', status: 'ativo' })
      await updateDoc(doc(d, 'usuarios', 'ana'), { migradoPara: 'ana-app' })
    })
    const antiga = await ler(aula())
    const lote = writeBatch(db)
    lote.set(ref(db, aula({ alunoId: 'ana-app' })), { ...antiga, alunoId: 'ana-app', migradaDe: idPresenca(aula()) })
    lote.delete(ref(db, aula()))
    await assertSucceeds(lote.commit()) // a cópia da migração continua passando
    await enableNetwork(atrasado) // o lote já leu a lista: o que chegar agora ficaria de fora
    await recusa
    await assertFails(gravar(db, aula())) // nem a mesma aula volta no id antigo
    expect(await total()).toBe(1)
  })

  it('mesmo início com outra duração é conflito, não "já confirmada"', async () => {
    const db = coach()
    await confirmarPresenca(db, 'coach', aula())
    expect(await confirmarPresenca(coach(), 'coach', aula({ duracaoMin: 90 }))).toBe('conflito')
    expect((await ler(aula())).fimEm.toMillis()).toBe(ontem + H)
  })

  it('reenvio antigo não desfaz uma anulação', async () => {
    const db = coach()
    await confirmarPresenca(db, 'coach', aula())
    await corrigirPresenca(db, 'coach', idPresenca(aula()), 'anulada')
    expect(await confirmarPresenca(coach(), 'coach', aula())).toBe('anulada')
    expect((await ler(aula())).estado).toBe('anulada')
  })
})

describe('correção com histórico', () => {
  const id = idPresenca(aula())

  it('anular e voltar acrescenta ao histórico, sem reescrever o passado', async () => {
    const db = coach()
    await confirmarPresenca(db, 'coach', aula())
    const criada = await ler(aula())
    expect(await corrigirPresenca(db, 'coach', id, 'anulada')).toBe(true)
    expect(await corrigirPresenca(db, 'coach', id, 'anulada')).toBe(false) // duplo toque
    expect(await corrigirPresenca(db, 'coach', id, 'presente')).toBe(true)
    const d = await ler(aula())
    expect(d.historico.map((x: { estado: string }) => x.estado)).toEqual(['presente', 'anulada'])
    expect(d.historico[0].em).toEqual(criada.atualizadaEm)
    expect(d.criadaEm).toEqual(criada.criadaEm)
  })

  it('recusa apagar o histórico, reescrevê-lo, mudar os fatos ou gravar a partir de uma versão velha', async () => {
    const db = coach()
    await confirmarPresenca(db, 'coach', aula())
    const velha = await ler(aula())
    await corrigirPresenca(db, 'coach', id, 'anulada')
    const atual = await ler(aula())
    const base = { estado: 'presente', atualizadaEm: serverTimestamp(), atualizadaPor: 'coach' }
    const anterior = { estado: atual.estado, em: atual.atualizadaEm, por: atual.atualizadaPor }
    await assertFails(updateDoc(ref(db, aula()), { ...base, historico: [anterior] }))
    await assertFails(updateDoc(ref(db, aula()), { ...base, historico: [{ ...atual.historico[0], estado: 'anulada' }, anterior] }))
    await assertFails(updateDoc(ref(db, aula()), { ...base, historico: [...atual.historico, anterior], inicioEm: Timestamp.fromMillis(ontem + H) }))
    // Outro aparelho que ainda via "presente" tenta anular: a lista dele não tem o evento do primeiro.
    await assertFails(updateDoc(ref(db, aula()), { ...base, estado: 'anulada', historico: [{ estado: velha.estado, em: velha.atualizadaEm, por: velha.atualizadaPor }] }))
    await assertSucceeds(updateDoc(ref(db, aula()), { ...base, historico: [...atual.historico, anterior] }))
  })

  it('apagar é recusado; só o pedido de exclusão do aluno (LGPD) libera', async () => {
    const db = coach()
    await gravar(db, aula())
    await assertFails(deleteDoc(ref(db, aula())))
    await assertFails(deleteDoc(ref(como('ana', SEM_FATOR), aula())))
    await semRegras((d) => setDoc(doc(d, 'exclusoes', 'ana'), { em: Timestamp.now() }))
    await assertSucceeds(deleteDoc(ref(db, aula())))
  })

  it('presencial que ganhou o app: a presença muda de id com o histórico inteiro', async () => {
    const db = coach()
    await confirmarPresenca(db, 'coach', aula())
    await corrigirPresenca(db, 'coach', id, 'anulada')
    const antiga = await ler(aula())
    const nova = aula({ alunoId: 'ana-app' })
    const copia = { ...antiga, alunoId: 'ana-app', migradaDe: id }
    await assertFails(setDoc(ref(db, nova), copia)) // ainda sem migradoPara
    await semRegras(async (d) => {
      await setDoc(doc(d, 'usuarios', 'ana-app'), { papel: 'aluno', status: 'ativo' }) // o app cria o perfil novo antes de levar os dados
      await updateDoc(doc(d, 'usuarios', 'ana'), { migradoPara: 'ana-app' })
    })
    await assertFails(setDoc(ref(db, nova), { ...copia, estado: 'presente' }))
    await assertFails(deleteDoc(ref(db, aula()))) // sem a cópia junto
    const lote = writeBatch(db)
    lote.set(ref(db, nova), copia)
    lote.delete(ref(db, aula()))
    await assertSucceeds(lote.commit())
    expect((await ler(nova)).historico).toEqual(antiga.historico)
    expect(await total()).toBe(1)
  })
})

describe('sem efeito em pacote', () => {
  it('pacote de 8 continua 8 e o perfil não muda ao confirmar ou anular', async () => {
    const desde = Date.parse('2026-12-01T00:00:00-03:00')
    const contar = () => situacaoPacote(aulasDoPacote([{ dia: 1, hora: '18:00' }, { dia: 3, hora: '18:00' }], [], desde, 8), 8, desde + 10 * DIA)
    const perfil = async () => {
      let p: unknown
      await semRegras(async (d) => { p = (await getDoc(doc(d, 'usuarios', 'ana'))).data() })
      return p
    }
    const [antes, p] = [contar(), await perfil()]
    await confirmarPresenca(coach(), 'coach', aula())
    await corrigirPresenca(coach(), 'coach', idPresenca(aula()), 'anulada')
    expect(contar()).toEqual(antes)
    expect(antes.feitas + antes.restantes).toBe(8)
    expect(await perfil()).toEqual(p)
  })
})
