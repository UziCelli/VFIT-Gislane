import { describe, expect, it, vi } from 'vitest'
import { entradaPrescricaoSchema, prepararPrescricao, salvarPrescricao } from './prescricao'
import type { Doc, Firestore } from './firestore'
import { proximoMesoId } from '../../src/lib/proximoMesoId'
import { mesoPadrao } from '../../src/features/coach/meso/mesoPadrao'
import { docParaMeso, mesoParaDoc, type MesoDoc } from '../../src/lib/conversores'
import { maquinaUsada } from '../../src/lib/maquinas'
import { prescreverSessao } from '../../src/engine/sessao'

const agora = Date.parse('2026-11-15T15:00:00Z')
const documento = { id: 'ciclo', updateTime: '2026-11-15T00:00:00Z', dados: { alunoId: 'aluno', nome: 'Ciclo 1', ...mesoParaDoc({ ...mesoPadrao(), inicio: '2026-11-01' }) } }
const banco = () => ({ doc: vi.fn(async (p: string): Promise<Doc | null> => p === 'usuarios/aluno' ? { id: 'aluno', dados: { papel: 'aluno' } } : p === 'mesos/ciclo' ? documento : null), consulta: vi.fn(async () => [documento]), lote: vi.fn(async (caminhos: string[]): Promise<{ caminho: string; doc: Doc | null }[]> => caminhos.map((caminho) => ({ caminho, doc: null }))), gravarMeso: vi.fn(async (_id: string, _dados: Record<string, unknown>, _esperado: string | null, _origem?: { id: string; updateTime: string }) => {}) })

describe('prescrições do conector', () => {
  it('recusa antecipar o próximo ciclo por operação e aceita adiar sem sobreposição', async () => {
    const fs = banco()
    await expect(prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'proximo', alunoId: 'aluno', alteracoes: [{ tipo: 'configurar', inicio: '2026-11-15' }] }, agora)).rejects.toThrow('após o ciclo atual')
    const p = await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'proximo', alunoId: 'aluno', alteracoes: [{ tipo: 'configurar', inicio: '2026-12-01' }] }, agora)
    expect(p.dados.inicio).toBe('2026-12-01')
  })
  it('prepara próximo com data do app e grava no ID compartilhado com condição de versão', async () => {
    const fs = banco()
    const p = await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'proximo', alunoId: 'aluno' }, agora)
    expect(p.dados.inicio).toBe('2026-11-29')
    const id = await proximoMesoId('ciclo')
    expect(await salvarPrescricao(fs as unknown as Firestore, p, 'abc', agora)).toEqual({ mesoId: id })
    expect(fs.gravarMeso).toHaveBeenCalledWith(id, expect.objectContaining({ alunoId: 'aluno', mcpOperacao: 'abc' }), null, { id: 'ciclo', updateTime: documento.updateTime }, undefined)
  })
  it('edição protege divisão e não envia sessões ou alunoId', async () => {
    const fs = banco()
    const m = { ...mesoPadrao(), inicio: '2026-11-01', pausaS: 45 }
    const p = await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', meso: m }, agora)
    await salvarPrescricao(fs as unknown as Firestore, p, 'alteracao', agora)
    const dados = fs.gravarMeso.mock.calls[0][1] as Record<string, unknown>
    expect(dados).not.toHaveProperty('alunoId')
    expect(dados).not.toHaveProperty('sessoes')
    expect(fs.gravarMeso.mock.calls[0][2]).toBe(documento.updateTime)
    await expect(prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', meso: { ...m, inicio: '2026-11-02' } }, agora)).rejects.toThrow('offline')
  })
  it('meso com dica de carga do coach (#425) continua editável e a dica não vai na gravação (fica no documento)', async () => {
    const fs = banco()
    const comDica = { ...documento, dados: { ...documento.dados, dicasCarga: { '2-1': { x: { kg: [102.5], aceitou: true } } } } }
    fs.doc.mockImplementation(async (p: string) => p === 'usuarios/aluno' ? { id: 'aluno', dados: { papel: 'aluno' } } : p === 'mesos/ciclo' ? comDica : null)
    const m = { ...mesoPadrao(), inicio: '2026-11-01', pausaS: 45 }
    for (const entrada of [{ meso: m }, { alteracoes: [{ tipo: 'configurar' as const, pausaS: 50 }] }]) {
      fs.gravarMeso.mockClear()
      const p = await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', ...entrada }, agora)
      expect(p.dados).not.toHaveProperty('dicasCarga')
      await salvarPrescricao(fs as unknown as Firestore, p, 'dica', agora)
      expect(fs.gravarMeso.mock.calls[0][1]).not.toHaveProperty('dicasCarga')
    }
  })
  it('recusa dados inesperados e retorna resultado idempotente', async () => {
    expect(entradaPrescricaoSchema.safeParse({ acao: 'criar', alunoId: 'aluno', cargas: {} }).success).toBe(false)
    const fs = banco()
    const p = await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'criar', alunoId: 'aluno' }, agora)
    fs.doc.mockImplementation(async (path) => path === 'mesos/mcp_abc' ? { id: 'mcp_abc', dados: { mcpOperacao: 'abc' } } : null)
    expect(await salvarPrescricao(fs as unknown as Firestore, p, 'abc', agora)).toEqual({ mesoId: 'mcp_abc' })
    expect(fs.gravarMeso).not.toHaveBeenCalled()
  })
})

describe('contexto da proposta', () => {
  it('aceita propostas de conectores antigos sem inventar um objetivo', async () => {
    const fs = banco()
    const entrada = entradaPrescricaoSchema.parse({ acao: 'criar', alunoId: 'aluno' })
    const p = await prepararPrescricao(fs as unknown as Firestore, entrada, agora)
    expect(p.objetivo).toBe('Objetivo não informado. Confira a divisão antes de salvar.')
    expect(fs.gravarMeso).not.toHaveBeenCalled()
  })
  it('valida objetivo quando informado e limita textos', () => {
    expect(entradaPrescricaoSchema.safeParse({ objetivo: ' ', acao: 'criar', alunoId: 'aluno' }).success).toBe(false)
    expect(entradaPrescricaoSchema.safeParse({ objetivo: 'x'.repeat(301), acao: 'criar', alunoId: 'aluno' }).success).toBe(false)
    expect(entradaPrescricaoSchema.safeParse({ objetivo: 'ok', destaques: Array(6).fill('a'), acao: 'criar', alunoId: 'aluno' }).success).toBe(false)
    expect(entradaPrescricaoSchema.safeParse({ objetivo: 'ok', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', alteracoes: [{ tipo: 'remover', slotId: 'a', motivo: 'x'.repeat(201) }] }).success).toBe(false)
  })
  it('guarda objetivo, destaques e só as alterações com motivo; próximo guarda o meso de origem em antes', async () => {
    const fs = banco()
    const m = { ...mesoPadrao(), inicio: '2026-11-01', divisao: [[{ slotId: 'sup', nome: 'Supino Reto Barra' }, { slotId: 'rem', nome: 'Remada Curvada Barra' }], [], []] }
    documento.dados = { alunoId: 'aluno', nome: 'Ciclo 1', ...mesoParaDoc(m) }
    const p = await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Mais volume de peito', destaques: ['Mais séries'], acao: 'proximo', alunoId: 'aluno', alteracoes: [{ tipo: 'remover', slotId: 'sup', motivo: 'Dor no ombro' }, { tipo: 'configurar', pausaS: 90 }] }, agora)
    expect(p.objetivo).toBe('Mais volume de peito')
    expect(p.destaques).toEqual(['Mais séries'])
    expect(p.alteracoes).toEqual([{ tipo: 'remover', slotId: 'sup', nome: 'Supino Reto Barra', motivo: 'Dor no ombro' }])
    expect(p.antes).toMatchObject({ nome: 'Ciclo 1', inicio: '2026-11-01' })
  })
})

describe('identidade das cargas', () => {
  const base = { ...mesoPadrao(), divisao: [[{ slotId: 'sup', nome: 'Supino Reto Barra' }, { slotId: 'rem', nome: 'Remada Curvada Barra' }], [], []] }
  it('recusa IDs repetidos em troca ou adição e nomes diferentes para o mesmo ID', () => {
    const entrada = (meso: typeof base) => JSON.stringify(entradaPrescricaoSchema.safeParse({ objetivo: 'Teste', acao: 'criar', alunoId: 'aluno', meso }))
    expect(entrada({ ...base, trocas: { '1-1-2': { slotId: 'sup', nome: 'Supino Reto Barra' } } })).toContain('slotId')
    expect(entrada({ ...base, adicoes: { '1-1': [{ slotId: 'sup', nome: 'Supino Reto Barra' }] } })).toContain('slotId')
    expect(entrada({ ...base, trocas: { '1-1-1': { slotId: 'sup', nome: 'Remada Curvada Barra' } } })).toContain('slotId')
  })
  it('não permite reaproveitar a identidade de um exercício arquivado', async () => {
    const fs = banco()
    const antigo = { ...mesoPadrao(), divisao: [[{ slotId: 'arquivado', nome: 'Facepull' }], [], []] }
    const atual = { ...mesoPadrao(), inicio: '2026-11-01' }
    const d = { ...documento, dados: { ...documento.dados, ...mesoParaDoc(atual), prescricoesAnteriores: { '1-1': [{ versao: 1, sessao: prescreverSessao(antigo, 1, 1), metodos: [] }] } } }
    fs.doc.mockImplementation(async (p) => p === 'usuarios/aluno' ? { id: 'aluno', dados: { papel: 'aluno' } } : p === 'mesos/ciclo' ? d : null)
    await expect(prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', meso: { ...atual, divisao: [[{ slotId: 'arquivado', nome: 'Supino Reto Barra' }], [], []] } }, agora)).rejects.toThrow('identidade nova')
  })
  it('aceita agenda explícita equivalente aos dias livres para uma sessão registrada', async () => {
    const fs = banco()
    const m = { ...mesoPadrao(), inicio: '2026-11-01' }
    const d = { ...documento, dados: { ...documento.dados, ...mesoParaDoc(m) } }
    fs.doc.mockImplementation(async (p) => p === 'usuarios/aluno' ? { id: 'aluno', dados: { papel: 'aluno' } } : p === 'mesos/ciclo' ? d : null)
    fs.lote.mockImplementation(async (caminhos) => caminhos.map((caminho) => ({ caminho, doc: caminho === 'registros/ciclo_s01_t1' ? { id: 'ciclo_s01_t1', updateTime: documento.updateTime, dados: { alunoId: 'aluno', mesoId: 'ciclo', semana: 1, treino: 1 } } : null })))
    await expect(prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', alteracoes: [{ tipo: 'configurar', dias: [0, 2, 4] }] }, agora)).resolves.toBeDefined()
  })
})

describe('preparação de cópias', () => {
  it('aceita mesociclo vazio padrão e exercício legado não catalogado em cópia', async () => {
    const fs = banco()
    const novo = await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'criar', alunoId: 'aluno' }, agora)
    expect(novo.dados.divisao).toEqual({ t1: [], t2: [], t3: [] })
    const legado = { ...documento, dados: { ...documento.dados, ...mesoParaDoc({ ...mesoPadrao(), inicio: '2026-11-01', divisao: [[{ slotId: 'legado', nome: 'Exercício legado próprio' }], [], []] }) } }
    fs.consulta.mockResolvedValue([legado])
    const proximo = await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'proximo', alunoId: 'aluno' }, agora)
    expect(proximo.dados.divisao).toEqual({ t1: [{ slotId: 'legado', nome: 'Exercício legado próprio' }], t2: [], t3: [] })
  })
})

describe('métodos em exercícios adicionados', () => {
  const base = { ...mesoPadrao(), inicio: '2026-11-01', divisao: [[{ slotId: 'um', nome: 'Supino Reto Barra' }, { slotId: 'dois', nome: 'Remada Curvada Barra' }], [], []], adicoes: { '1-1': [{ slotId: 'tres', nome: 'Exercício legado próprio' }] }, metodos: [{ ativo: true, semana: 1, treino: 1, exercicio: 3, metodo: 'Dropset' as const, escopo: 'Todas as séries' as const }] }
  const valida = (meso: typeof base) => entradaPrescricaoSchema.safeParse({ objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', meso })
  it('aceita método em adição da sessão e recusa posição ou semana sem adição', () => {
    expect(valida(base).success).toBe(true)
    const grupo = [{ ...base.metodos[0], metodo: 'Biset' as const, grupo: 1 }, { ...base.metodos[0], metodo: 'Biset' as const, grupo: 1, exercicio: 2 }]
    expect(entradaPrescricaoSchema.safeParse({ objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', meso: { ...base, metodos: grupo } }).success).toBe(true)
    expect(valida({ ...base, metodos: [{ ...base.metodos[0], exercicio: 4 }] }).success).toBe(false)
    expect(valida({ ...base, metodos: [{ ...base.metodos[0], semana: 2 }] }).success).toBe(false)
    expect(valida({ ...base, adicoes: { '1-1': [{ slotId: 'um', nome: 'Supino Reto Barra' }] } }).success).toBe(false)
  })
  it('permite copiar ou renomear prescrição existente com método na adição', async () => {
    const fs = banco()
    const existente = { ...documento, dados: { ...documento.dados, ...mesoParaDoc(base) } }
    fs.consulta.mockResolvedValue([existente])
    fs.doc.mockImplementation(async (p) => p === 'usuarios/aluno' ? { id: 'aluno', dados: { papel: 'aluno' } } : p === 'mesos/ciclo' ? existente : null)
    expect((await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'proximo', alunoId: 'aluno' }, agora)).dados.metodos).toEqual(base.metodos)
    expect((await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', nome: 'Renomeado' }, agora)).nome).toBe('Renomeado')
  })
})

describe('remoção de exercícios por ID', () => {
  const exemplo = () => {
    const padrao = mesoPadrao()
    return { ...padrao, inicio: '2026-11-23', frequencia: 5, divisao: [
      [{ slotId: 'face1', nome: 'Facepull' }, { slotId: 'sup', nome: 'Supino Reto Barra' }, { slotId: 'rem', nome: 'Remada Curvada Barra' }], [], [], [],
      [{ slotId: 'face5', nome: 'Facepull' }, { slotId: 'perna', nome: 'Agachamento Livre' }],
    ], trocas: { '2-1-2': { slotId: 'troca', nome: 'Supino Inclinado Halteres' } }, metodos: [
      { ativo: true, semana: 2, treino: 1, exercicio: 1, metodo: 'Biset' as const, escopo: 'Todas as séries' as const, grupo: 1 },
      { ativo: true, semana: 2, treino: 1, exercicio: 2, metodo: 'Biset' as const, escopo: 'Todas as séries' as const, grupo: 1 },
      { ativo: true, semana: 2, treino: 1, exercicio: 3, metodo: 'Dropset' as const, escopo: 'Todas as séries' as const },
    ], sessoes: { '1-1': { semana: 1, treino: 1, exercicios: [{ slotId: 'face1', nome: 'Facepull', origemSlotId: 'face1' }], metodos: [] } } }
  }
  const montar = (extra: object = {}) => {
    const fs = banco()
    const meso = { ...exemplo(), ...extra }
    const d = { ...documento, dados: { ...documento.dados, ...mesoParaDoc(meso), sessoes: meso.sessoes } }
    fs.doc.mockImplementation(async (p) => p === 'usuarios/aluno' ? { id: 'aluno', dados: { papel: 'aluno', nome: 'Ana' } } : p === 'mesos/ciclo' ? d : null)
    return { fs, meso }
  }
  it('remove nos treinos certos, remapeia métodos e trocas e conserva a progressão de sessões presenciais', async () => {
    const { fs, meso } = montar()
    const p = await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', removerSlotIds: ['face1', 'face5'] }, agora)
    expect(p.remocoes).toEqual([{ slotId: 'face1', nome: 'Facepull', treino: 1, posicao: 1 }, { slotId: 'face5', nome: 'Facepull', treino: 5, posicao: 1 }])
    expect(p.resumo).toContain('− Facepull (treino 1); − Facepull (treino 5)')
    expect(p.diferencas).toEqual([{ tipo: 'retirado', nome: 'Facepull', treino: 1 }, { tipo: 'retirado', nome: 'Facepull', treino: 5 }])
    expect(p.avisos).toHaveLength(3)
    expect(p.dados.divisao).toMatchObject({ t1: [{ slotId: 'sup' }, { slotId: 'rem' }], t5: [{ slotId: 'perna' }] })
    expect(p.dados.metodos).toEqual([expect.objectContaining({ metodo: 'Dropset', exercicio: 2 })])
    expect(p.dados.trocas).toHaveProperty('2-1-1.slotId', 'troca')
    expect(p.dados.progressaoExercicio).toHaveProperty('face1.w1')
    expect(p.dados.progressaoExercicio).toHaveProperty('face5.w1')
    expect(p.antes?.sessoes).toEqual(meso.sessoes)
    expect(p.previaDados?.sessoes).toEqual(meso.sessoes)
    expect(p.dados).not.toHaveProperty('sessoes')
    expect(p.dados).not.toHaveProperty('alunoId')
    await salvarPrescricao(fs as unknown as Firestore, p, 'op-remover', agora)
    expect(fs.gravarMeso.mock.calls[0][2]).toBe(documento.updateTime)
  })
  // Limite da proteção, igual ao editor do app: numa semana passada o exercício voltaria como troca e noutra como adição,
  // o que o formato do meso não aceita (um slotId, um só lugar).
  it('ciclo iniciado: remover um exercício que vem antes de uma troca de semana encerrada é recusado', async () => {
    const { fs } = montar({ inicio: '2026-11-01', sessoes: {} }) // semanas 1 e 2 são passado; só a 2 tem a troca
    await expect(prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', removerSlotIds: ['face1'] }, agora)).rejects.toMatchObject({ codigo: 'HISTORICO', message: expect.stringContaining('próximo ciclo') })
  })
  it('recusa IDs repetidos, antigos ou combinados com outro mesociclo', async () => {
    const { fs, meso } = montar()
    const entrada = { objetivo: 'Teste', acao: 'editar' as const, alunoId: 'aluno', mesoId: 'ciclo' }
    expect(entradaPrescricaoSchema.safeParse({ ...entrada, removerSlotIds: ['face1', 'face1'] }).success).toBe(false)
    expect(entradaPrescricaoSchema.safeParse({ ...entrada, removerSlotIds: ['face1'], meso }).success).toBe(false)
    expect(entradaPrescricaoSchema.safeParse({ acao: 'criar', alunoId: 'aluno', removerSlotIds: ['face1'] }).success).toBe(false)
    await expect(prepararPrescricao(fs as unknown as Firestore, { ...entrada, removerSlotIds: ['antigo'] }, agora)).rejects.toThrow('não encontrado')
  })
})

describe('cópia da prescrição enviada pelo aluno', () => {
  it('cópia que contradiz o plano é ignorada e não trava a edição; o perfil do aluno só precisa existir (sem versão exata)', async () => {
    const fs = banco()
    const meso = { ...mesoPadrao(), inicio: '2026-11-01', divisao: [[{ slotId: 'sup', nome: 'Supino Reto Barra' }], [], []] }
    const d = { ...documento, dados: { ...documento.dados, ...mesoParaDoc(meso) } }
    fs.doc.mockImplementation(async (p) => p === 'usuarios/aluno' ? { id: 'aluno', updateTime: '2026-11-15T01:00:00Z', dados: { papel: 'aluno' } } : p === 'mesos/ciclo' ? d : null)
    const sessao = prescreverSessao(meso, 1, 1)!
    const slot = sessao.exercicios[0].slot
    const falsa = JSON.stringify({ versao: 1, metodos: [], sessao: { ...sessao, exercicios: sessao.exercicios.map((x, i) => i === 0 ? { ...x, slot: { ...slot, nome: 'Outro Exercício' } } : x) } })
    fs.lote.mockImplementation(async (caminhos: string[]) => caminhos.map((caminho) => ({ caminho, doc: caminho === 'registros/ciclo_s01_t1' ? { id: 'ciclo_s01_t1', updateTime: '2026-11-15T02:00:00Z', dados: { mesoId: 'ciclo', alunoId: 'aluno', semana: 1, treino: 1, prescricaoRegistrada: falsa } } : null })))
    const p = await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', nome: 'Renomeado' }, agora)
    expect(JSON.stringify(p.dados.prescricoesRegistradas)).not.toContain('Outro Exercício')
    expect(p.condicoes).toContainEqual({ caminho: 'usuarios/aluno', existe: true })
    expect(p.condicoes?.some((c) => c.caminho.startsWith('usuarios/') && c.updateTime)).toBe(false)
  })

  it('cópia sem nenhuma série (do aluno ou já salva no meso) não é protegida: o treino segue o plano', async () => {
    const fs = banco()
    const meso = { ...mesoPadrao(), inicio: '2026-11-01', divisao: [[{ slotId: 'sup', nome: 'Supino Reto Barra' }], [], []] }
    const sessao = prescreverSessao(meso, 1, 1)!
    const vazia = { versao: 1 as const, metodos: [], sessao: { ...sessao, series: 0, exercicios: sessao.exercicios.map((x) => ({ ...x, n: 0, reps: [], repsBase: [], cargaSugerida: [], drops: [] })) } }
    const d = { ...documento, dados: { ...documento.dados, ...mesoParaDoc(meso), prescricoesRegistradas: { '1-1': vazia } } }
    fs.doc.mockImplementation(async (p) => p === 'usuarios/aluno' ? { id: 'aluno', updateTime: '2026-11-15T01:00:00Z', dados: { papel: 'aluno' } } : p === 'mesos/ciclo' ? d : null)
    fs.lote.mockImplementation(async (caminhos: string[]) => caminhos.map((caminho) => ({ caminho, doc: caminho === 'registros/ciclo_s01_t1' ? { id: 'ciclo_s01_t1', updateTime: '2026-11-15T02:00:00Z', dados: { mesoId: 'ciclo', alunoId: 'aluno', semana: 1, treino: 1, prescricaoRegistrada: JSON.stringify(vazia) } } : null })))
    const p = await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', nome: 'Renomeado' }, agora)
    const copia = (p.dados.prescricoesRegistradas as Record<string, { sessao: { exercicios: { n: number }[] } }> | undefined)?.['1-1']
    expect(copia === undefined || copia.sessao.exercicios.some((e) => e.n > 0)).toBe(true)
  })
})

// #527/#533 A1. `agora` = semana 3 (início 01/11). Dados sintéticos.
describe('cópia deduzida na edição pelo conector', () => {
  const maquina = { ref: 'mq-eeeeeeeeeeeeeeeeeeee', nome: 'Extensora', tipo: 'maquina' as const, unidade: 'kg' as const, incremento: 5, porLado: false }
  const base = { ...mesoPadrao(), inicio: '2026-11-01', divisao: [[{ slotId: 'ext', nome: 'Cadeira Extensora Tradicional', maquina }, { slotId: 'sup', nome: 'Supino Reto Barra' }], [], []] }
  const montar = (registros: Record<string, Record<string, unknown>> = {}, extra: Record<string, unknown> = {}) => {
    const fs = banco()
    const d = { ...documento, dados: { alunoId: 'aluno', nome: 'Ciclo 1', ...mesoParaDoc(base), ...extra } }
    fs.doc.mockImplementation(async (p) => p === 'usuarios/aluno' ? { id: 'aluno', dados: { papel: 'aluno' } } : p === 'mesos/ciclo' ? d : null)
    fs.lote.mockImplementation(async (caminhos: string[]) => caminhos.map((caminho) => {
      const r = registros[caminho.slice('registros/'.length)]
      return { caminho, doc: r ? { id: caminho, updateTime: documento.updateTime, dados: { alunoId: 'aluno', mesoId: 'ciclo', ...r } } : null }
    }))
    return fs
  }
  const editar = (fs: ReturnType<typeof banco>, entrada: object) => prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', ...entrada }, agora)
  const vista = (p: { previaDados?: Record<string, unknown> }) => docParaMeso(p.previaDados as unknown as MesoDoc)
  const legado = { ciclo_s01_t1: { semana: 1, treino: 1, cargas: { ext: { s1: 20 } } } }

  it('registro antigo sem cópia ganha referência marcada: não herda a máquina atual e mostra a mesma prescrição', async () => {
    const depois = vista(await editar(montar(legado), { meso: { ...base, pausaS: 45 } }))
    expect(depois.prescricoesRegistradas?.['1-1']?.referenciaHistorica).toBe(true)
    expect(maquinaUsada(depois, 1, 1, 'ext')).toBe('legado')
    expect(prescreverSessao(depois, 1, 1)).toEqual(prescreverSessao(base, 1, 1))
  })

  it('ajuste presencial continua sendo fonte confiável', async () => {
    const sessoes = { '1-1': { semana: 1, treino: 1, exercicios: [{ slotId: 'ext', nome: 'Cadeira Extensora Tradicional', maquina }], metodos: [] } }
    // A pausa geral não serve aqui: o ajuste presencial não guarda pausa, e a proteção do passado a recusa (abaixo).
    const p = await editar(montar(legado, { sessoes, prescricoesRegistradas: { '1-1': null } }), { alteracoes: [{ tipo: 'substituir', slotId: 'sup', nome: 'Rosca Direta Barra' }] })
    expect(maquinaUsada(vista(p), 1, 1, 'ext')).toEqual({ maquina })
  })

  it.each([['só iniciado', { inicioEm: 'x' }], ['concluído sem carga', { realizado: true }]])('treino %s em semana passada mantém a prescrição na edição', async (_, estado) => {
    const depois = vista(await editar(montar({ ciclo_s01_t1: { semana: 1, treino: 1, ...estado } }), { meso: { ...base, pausaS: 45 } }))
    expect(prescreverSessao(depois, 1, 1)).toEqual(prescreverSessao(base, 1, 1))
  })

})

describe('A1: edição pelo conector protege o passado', () => {
  // agora = 15/11: semana 3 de um ciclo que começou em 01/11. Semanas 1 e 2 sem nenhum registro.
  const base = { ...mesoPadrao(), inicio: '2026-11-01', frequencia: 1, divisao: [[{ slotId: 'a', nome: 'Supino Reto Barra' }, { slotId: 'b', nome: 'Remada Curvada Barra' }]] }
  const montar = (m: typeof base = base, registros: Record<string, Record<string, unknown>> = {}, extra: Record<string, unknown> = {}) => {
    const fs = banco()
    const d = { ...documento, dados: { alunoId: 'aluno', nome: 'Ciclo 1', ...mesoParaDoc(m), ...extra } }
    fs.doc.mockImplementation(async (p) => p === 'usuarios/aluno' ? { id: 'aluno', dados: { papel: 'aluno' } } : p === 'mesos/ciclo' ? d : null)
    fs.lote.mockImplementation(async (caminhos: string[]) => caminhos.map((caminho) => {
      const r = registros[caminho.slice('registros/'.length)]
      return { caminho, doc: r ? { id: caminho, updateTime: documento.updateTime, dados: { alunoId: 'aluno', mesoId: 'ciclo', ...r } } : null }
    }))
    return fs
  }
  const editar = (fs: ReturnType<typeof banco>, entrada: object, quando = agora) => prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', ...entrada }, quando)
  const vista = (p: { previaDados?: Record<string, unknown> }) => docParaMeso(p.previaDados as unknown as MesoDoc)
  const dia = (m: Parameters<typeof prescreverSessao>[0], w: number) => prescreverSessao(m, w, 1)!.exercicios.map(({ slot, n, reps, pausaS }) => [slot.slotId, slot.nome, n, reps, pausaS])
  const passadoIgual = (m: Parameters<typeof prescreverSessao>[0], semanas = [1, 2]) => { for (const w of semanas) expect(dia(m, w)).toEqual(dia(base, w)) }
  const AVISO = 'Semanas encerradas e treinos iniciados ficaram como estavam'
  const avisou = (p: { avisos?: string[] }) => expect(p.avisos?.join(' ')).toContain(AVISO)

  it.each([['meso inteiro', { meso: { ...base, pausaS: 45 } }], ['alteração', { alteracoes: [{ tipo: 'configurar', pausaS: 45 }] }]])('pausa geral (%s) só muda da semana atual em diante', async (_, entrada) => {
    const p = await editar(montar(), entrada)
    const m = vista(p)
    passadoIgual(m)
    expect(prescreverSessao(m, 3, 1)!.exercicios.map((e) => e.pausaS)).toEqual([45, 45])
    expect(m.prescricoesRegistradas).toBeUndefined()
    avisou(p)
  })

  it('troca, remoção e exercício novo não mudam semana passada vazia e aparecem na prévia', async () => {
    const troca = await editar(montar(), { alteracoes: [{ tipo: 'substituir', slotId: 'a', nome: 'Rosca Martelo Halter', motivo: 'Variar' }] })
    passadoIgual(vista(troca))
    expect(dia(vista(troca), 3)[0][1]).toContain('Rosca Martelo')
    avisou(troca)

    const remocao = await editar(montar(), { removerSlotIds: ['a'] })
    passadoIgual(vista(remocao))
    expect(dia(vista(remocao), 3).map((x) => x[0])).toEqual(['b'])
    expect(remocao.diferencas).toEqual([{ tipo: 'retirado', nome: 'Supino Reto Barra', treino: 1 }])
    expect(remocao.avisos).toContain('As cargas registradas continuam guardadas.')
    avisou(remocao)

    const novo = await editar(montar(), { alteracoes: [{ tipo: 'adicionar', treino: 1, nome: 'Agachamento Livre Barra', motivo: 'Pernas' }] })
    passadoIgual(vista(novo))
    expect(dia(vista(novo), 3).map((x) => x[1])).toContain('Agachamento Livre Barra')
    expect(novo.diferencas).toEqual([{ tipo: 'incluido', nome: 'Agachamento Livre Barra', treino: 1 }])
    avisou(novo)
  })

  it('exercício que já estava no ciclo como adição ou troca não é anunciado como incluído', async () => {
    const m = { ...base, adicoes: { '1-1': [{ slotId: 'extra', nome: 'Agachamento Livre Barra' }], '4-1': [{ slotId: 'extra', nome: 'Agachamento Livre Barra' }] }, trocas: { '2-1-1': { slotId: 'troca', nome: 'Rosca Martelo Halter' } } }
    const pausa = await editar(montar(m), { meso: { ...m, pausaS: 45 } })
    avisou(pausa)
    expect(pausa.diferencas).toBeUndefined()
    expect(pausa.resumo).not.toContain('Retirar/incluir')
    const novo = await editar(montar(m), { alteracoes: [{ tipo: 'adicionar', treino: 1, nome: 'Cadeira Extensora Tradicional', motivo: 'Pernas' }] })
    expect(novo.diferencas?.map((d) => [d.tipo, d.nome])).toEqual([['incluido', 'Cadeira Extensora Tradicional']])
  })

  it('ciclo ainda não iniciado recebe o pedido como veio, sem aviso', async () => {
    const futuro = { ...base, inicio: '2026-12-01' }
    const p = await editar(montar(futuro), { meso: { ...futuro, pausaS: 45 } })
    expect(p.dados).toMatchObject(mesoParaDoc({ ...futuro, pausaS: 45 }))
    expect(vista(p).trocas).toEqual({})
    expect(p.avisos).toBeUndefined()
  })

  it('ciclo encerrado: recusa o que não teria efeito e aceita só renomear', async () => {
    const fim = { ...base, inicio: '2026-08-01' }
    await expect(editar(montar(fim), { meso: { ...fim, pausaS: 45 } })).rejects.toMatchObject({ codigo: 'HISTORICO', podeTentarNovamente: false, message: expect.stringContaining('próximo ciclo') })
    const p = await editar(montar(fim), { nome: 'Outro nome' })
    expect(p.nome).toBe('Outro nome')
    expect(p.avisos).toBeUndefined()
  })

  it.each([['iniciado', { inicioEm: 'x' }], ['concluído', { realizado: true }]])('treino %s hoje fica como estava; as semanas seguintes mudam', async (_, estado) => {
    const p = await editar(montar(base, { ciclo_s03_t1: { semana: 3, treino: 1, ...estado } }), { meso: { ...base, pausaS: 45 } })
    const m = vista(p)
    passadoIgual(m, [1, 2, 3])
    expect(prescreverSessao(m, 4, 1)!.exercicios[0].pausaS).toBe(45)
    avisou(p)
  })

  it('a cópia do aluno continua valendo, mesmo diferente do plano salvo', async () => {
    const feito = { ...base, pausaS: 111 }
    const copia = { versao: 1, sessao: prescreverSessao(feito, 1, 1), metodos: [] }
    const p = await editar(montar(base, { ciclo_s01_t1: { semana: 1, treino: 1, prescricaoRegistrada: JSON.stringify(copia) } }), { meso: { ...base, pausaS: 45 } })
    expect(vista(p).prescricoesRegistradas?.['1-1']).toEqual(JSON.parse(JSON.stringify(copia)))
  })

  it('presencial em semana passada: o ajuste fica; pausa geral é recusada porque o ajuste não guarda a pausa', async () => {
    const sessoes = { '1-1': { semana: 1, treino: 1, exercicios: [{ slotId: 'a', nome: 'Supino Reto Barra' }], metodos: [] } }
    const extra = { sessoes, prescricoesRegistradas: { '1-1': null } }
    const p = await editar(montar(base, {}, extra), { alteracoes: [{ tipo: 'substituir', slotId: 'a', nome: 'Rosca Martelo Halter' }] })
    expect(dia(vista(p), 1).map((x) => x[1])).toEqual(['Supino Reto Barra'])
    expect(vista(p).prescricoesRegistradas?.['1-1']).toBeNull()
    await expect(editar(montar(base, {}, extra), { meso: { ...base, pausaS: 45 } })).rejects.toMatchObject({ codigo: 'HISTORICO' })
  })

  it('reordenar a divisão num ciclo iniciado é recusado com orientação', async () => {
    await expect(editar(montar(), { alteracoes: [{ tipo: 'mover', slotId: 'b', antesDeSlotId: 'a' }] })).rejects.toMatchObject({ codigo: 'HISTORICO', message: expect.stringContaining('próximo ciclo') })
  })

  it('alteração só de semana encerrada não é anunciada; sozinha, é recusada', async () => {
    const passada = { tipo: 'prescricao', slotId: 'a', semanas: [1], reps: [5, 5, 5], motivo: 'S1' }
    await expect(editar(montar(), { alteracoes: [passada] })).rejects.toMatchObject({ codigo: 'HISTORICO' })
    const p = await editar(montar(), { alteracoes: [passada, { tipo: 'configurar', pausaS: 45, motivo: 'Pausa' }] })
    expect(p.alteracoes?.map((a) => a.motivo)).toEqual(['Pausa'])
  })

  it('virada de semana entre preparar e confirmar recusa antes do commit; na mesma semana grava', async () => {
    const sabado = agora - 864e5 // semana 2
    const fs = montar()
    const p = await editar(fs, { meso: { ...base, pausaS: 45 } }, sabado)
    const antesDoCommit = vi.fn(async () => {})
    await expect(salvarPrescricao(fs as unknown as Firestore, p, 'op', agora, undefined, antesDoCommit)).rejects.toMatchObject({ codigo: 'SEMANA_VIROU', message: expect.stringContaining('prepare de novo') })
    expect(antesDoCommit).not.toHaveBeenCalled()
    expect(fs.gravarMeso).not.toHaveBeenCalled()
    await salvarPrescricao(fs as unknown as Firestore, p, 'op', sabado)
    expect(fs.gravarMeso).toHaveBeenCalledTimes(1)
    // Operação já gravada continua devolvendo sucesso, mesmo depois da virada.
    fs.doc.mockImplementation(async () => ({ id: 'ciclo', dados: { mcpOperacao: 'op' } }))
    expect(await salvarPrescricao(fs as unknown as Firestore, p, 'op', agora)).toEqual({ mesoId: 'ciclo' })
  })

  it('proposta antiga sem data de preparo é recusada; início mudado não vale depois que o ciclo começou', async () => {
    const fs = montar()
    const p = await editar(fs, { nome: 'X' })
    await expect(salvarPrescricao(fs as unknown as Firestore, { ...p, criadaEm: undefined as unknown as number }, 'op', agora)).rejects.toMatchObject({ codigo: 'SEMANA_VIROU' })
    const futuro = { ...base, inicio: '2026-11-16' }
    const fs2 = montar(futuro)
    const adiado = await editar(fs2, { meso: { ...futuro, inicio: '2026-11-30' } })
    await expect(salvarPrescricao(fs2 as unknown as Firestore, adiado, 'op', agora + 864e5)).rejects.toMatchObject({ codigo: 'SEMANA_VIROU' })
    expect(fs2.gravarMeso).not.toHaveBeenCalled()
  })
})

describe('A1: a data do que já passou não muda', () => {
  // 01/11/2026 é domingo; agora = 15/11 (semana 3). Semanas 1 e 2 sem registro.
  const base = { ...mesoPadrao(), inicio: '2026-11-01', frequencia: 1, dias: [0], divisao: [[{ slotId: 'a', nome: 'Supino Reto Barra' }]] }
  const tres = { ...base, inicio: '2026-11-15', frequencia: 3, dias: [0, 2, 4], divisao: [base.divisao[0], [{ slotId: 'b', nome: 'Remada Curvada Barra' }], [{ slotId: 'c', nome: 'Agachamento Livre Barra' }]] }
  const montar = (m: Parameters<typeof mesoParaDoc>[0], registros: Record<string, Record<string, unknown>> = {}, extra: Record<string, unknown> = {}) => {
    const fs = banco()
    const d = { ...documento, dados: { alunoId: 'aluno', nome: 'Ciclo 1', ...mesoParaDoc(m), ...extra } }
    fs.doc.mockImplementation(async (p) => p === 'usuarios/aluno' ? { id: 'aluno', dados: { papel: 'aluno' } } : p === 'mesos/ciclo' ? d : null)
    fs.lote.mockImplementation(async (caminhos: string[]) => caminhos.map((caminho) => {
      const r = registros[caminho.slice('registros/'.length)]
      return { caminho, doc: r ? { id: caminho, updateTime: documento.updateTime, dados: { alunoId: 'aluno', mesoId: 'ciclo', ...r } } : null }
    }))
    return fs
  }
  const editar = (fs: ReturnType<typeof banco>, entrada: object, quando = agora) => prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao: 'editar', alunoId: 'aluno', mesoId: 'ciclo', ...entrada }, quando)
  const dias = (d: number[], extra: object = {}) => ({ alteracoes: [{ tipo: 'configurar', dias: d, motivo: 'Agenda', ...extra }] })
  const recusa = { codigo: 'HISTORICO', message: expect.stringContaining('próximo ciclo') }

  it.each([['alteração', dias([2])], ['meso inteiro', { meso: { ...base, dias: [2] } }], ['com mudança futura junto', dias([2], { pausaS: 45 })]])('mudar os dias com semana encerrada vazia (%s) é recusado sem gravar nada', async (_, entrada) => {
    const fs = montar(base)
    await expect(editar(fs, entrada)).rejects.toMatchObject(recusa)
    await expect(editar(fs, entrada)).rejects.toMatchObject(recusa)
    await expect(editar(fs, entrada)).rejects.toThrow('Use o próximo ciclo. Nada foi preparado') // o bloqueio de datas vem de protegerPassado
  })

  it('semana encerrada com registro também é recusada', async () => {
    await expect(editar(montar(base, { ciclo_s01_t1: { semana: 1, treino: 1, realizado: true } }), dias([2]))).rejects.toMatchObject({ codigo: 'HISTORICO' })
  })

  it('treino iniciado ou com ajuste presencial na semana atual não muda de data', async () => {
    await expect(editar(montar(tres, { ciclo_s01_t1: { semana: 1, treino: 1, inicioEm: 'x' } }), dias([1, 2, 4]))).rejects.toMatchObject({ codigo: 'HISTORICO' })
    const sessoes = { '1-1': { semana: 1, treino: 1, exercicios: [{ slotId: 'a', nome: 'Supino Reto Barra' }], metodos: [] } }
    await expect(editar(montar(tres, {}, { sessoes }), dias([1, 2, 4]))).rejects.toMatchObject(recusa)
  })

  it('compara as datas das sessões: mudar só o dia de um treino ainda não iniciado passa', async () => {
    const p = await editar(montar(tres, { ciclo_s01_t1: { semana: 1, treino: 1, inicioEm: 'x' } }), dias([0, 2, 5]))
    expect(p.dados.dias).toEqual([0, 2, 5])
  })

  it('os mesmos dias reenviados passam, inclusive gravando o calendário automático', async () => {
    for (const m of [base, { ...base, dias: undefined }]) {
      const p = await editar(montar(m), dias([0], { pausaS: 45 }))
      expect(p.dados.dias).toEqual([0])
      expect(prescreverSessao(docParaMeso(p.previaDados as unknown as MesoDoc), 3, 1)!.exercicios[0].pausaS).toBe(45)
    }
  })

  it('ciclo ainda não iniciado aceita mudar os dias; confirmar duas vezes grava uma só', async () => {
    const fs = montar({ ...base, inicio: '2026-12-06' })
    const p = await editar(fs, dias([2]))
    expect(p.dados.dias).toEqual([2])
    await salvarPrescricao(fs as unknown as Firestore, p, 'op', agora)
    fs.doc.mockImplementation(async () => ({ id: 'ciclo', dados: { mcpOperacao: 'op' } }))
    expect(await salvarPrescricao(fs as unknown as Firestore, p, 'op', agora)).toEqual({ mesoId: 'ciclo' })
    expect(fs.gravarMeso).toHaveBeenCalledTimes(1)
  })

  it('a virada da semana segue São Paulo: sábado 21h30 aceita, domingo 00h30 recusa', async () => {
    const m = { ...base, inicio: '2026-11-08' }
    expect((await editar(montar(m), dias([2]), Date.parse('2026-11-15T00:30:00Z'))).dados.dias).toEqual([2])
    await expect(editar(montar(m), dias([2]), Date.parse('2026-11-15T03:30:00Z'))).rejects.toMatchObject(recusa)
  })

  it('ciclo que começa entre preparar e confirmar recusa a mudança de dias antes do commit', async () => {
    const fs = montar({ ...base, inicio: '2026-11-15' })
    const p = await editar(fs, dias([2]), Date.parse('2026-11-15T00:30:00Z')) // sábado, 21h30 em SP
    const antesDoCommit = vi.fn(async () => {})
    await expect(salvarPrescricao(fs as unknown as Firestore, p, 'op', agora, undefined, antesDoCommit)).rejects.toMatchObject({ codigo: 'SEMANA_VIROU' })
    expect(antesDoCommit).not.toHaveBeenCalled()
    expect(fs.gravarMeso).not.toHaveBeenCalled()
  })
})

describe('A1: proposta do Worker antigo é reconferida na confirmação', () => {
  // agora = 15/11 (semana 3 de 01/11). O Worker antigo (release) gravava o mesmo formato, sem proteger o passado.
  const base = { ...mesoPadrao(), inicio: '2026-11-01', frequencia: 1, dias: [0], divisao: [[{ slotId: 'a', nome: 'Supino Reto Barra' }]] }
  type M = Parameters<typeof mesoParaDoc>[0]
  // O Worker antigo condiciona todo registro possível: existente pela versão, inexistente por não existir.
  const antiga = (antes: M, novo: M, registros: string[] = []): Parameters<typeof salvarPrescricao>[1] => ({
    acao: 'editar', alunoId: 'aluno', alunoNome: 'Ana', mesoId: 'ciclo', nome: 'Ciclo 1', resumo: 'Ciclo 1', criadaEm: agora, esperado: documento.updateTime,
    antes: { nome: 'Ciclo 1', ...mesoParaDoc(antes) }, previaDados: { nome: 'Ciclo 1', ...mesoParaDoc(novo) }, dados: { nome: 'Ciclo 1', ...mesoParaDoc(novo) },
    condicoes: [{ caminho: 'usuarios/aluno', existe: true }, ...Array.from({ length: antes.semanas }, (_, w) => Array.from({ length: antes.frequencia }, (_, t) => `ciclo_s${String(w + 1).padStart(2, '0')}_t${t + 1}`)).flat().map((id) => ({ caminho: `registros/${id}`, ...(registros.includes(id) && { updateTime: documento.updateTime }) }))],
  })
  const montar = (m: M, registros: Record<string, Record<string, unknown>> = {}, extra: Record<string, unknown> = {}) => {
    const fs = banco()
    const d = { ...documento, dados: { alunoId: 'aluno', nome: 'Ciclo 1', ...mesoParaDoc(m), ...extra } }
    fs.doc.mockImplementation(async (p) => p === 'mesos/ciclo' ? d : null)
    fs.lote.mockImplementation(async (caminhos: string[]) => caminhos.map((caminho) => {
      const r = registros[caminho.slice('registros/'.length)]
      return { caminho, doc: r ? { id: caminho, updateTime: documento.updateTime, dados: { alunoId: 'aluno', mesoId: 'ciclo', ...r } } : null }
    }))
    return fs
  }
  const confirmar = (fs: ReturnType<typeof banco>, p: Parameters<typeof salvarPrescricao>[1], antesDoCommit = vi.fn(async () => {})) => salvarPrescricao(fs as unknown as Firestore, p, 'op', agora, undefined, antesDoCommit)
  const recusa = async (fs: ReturnType<typeof banco>, p: Parameters<typeof salvarPrescricao>[1]) => {
    const antesDoCommit = vi.fn(async () => {})
    await expect(confirmar(fs, p, antesDoCommit)).rejects.toMatchObject({ codigo: 'HISTORICO', message: expect.stringContaining('Prepare de novo') })
    expect(antesDoCommit).not.toHaveBeenCalled()
    expect(fs.gravarMeso).not.toHaveBeenCalled()
  }

  it('dias que deslocam semana encerrada vazia', async () => {
    await recusa(montar(base), antiga(base, { ...base, dias: [2] }))
  })
  it('prescrição alterada em semana encerrada vazia', async () => {
    await recusa(montar(base), antiga(base, { ...base, pausaS: 45 }))
  })
  it('treino iniciado ou presencial na semana atual', async () => {
    const atual = { ...base, inicio: '2026-11-15' }
    const registros = { ciclo_s01_t1: { semana: 1, treino: 1, inicioEm: 'x' } }
    await recusa(montar(atual, registros), antiga(atual, { ...atual, pausaS: 45 }, ['ciclo_s01_t1']))
    const sessoes = { '1-1': { semana: 1, treino: 1, exercicios: [{ slotId: 'a', nome: 'Supino Reto Barra' }], metodos: [] } }
    await recusa(montar(atual, {}, { sessoes }), antiga(atual, { ...atual, dias: [2] }))
  })
  it('redução em ciclo já iniciado segue a política atual', async () => {
    const atual = { ...base, inicio: '2026-11-15' }
    await recusa(montar(atual), antiga(atual, { ...atual, semanas: atual.semanas - 1 }))
  })
  it.each([['sem versão', { esperado: undefined }], ['sem o antes', { antes: undefined }], ['sem a data de início', { dados: { nome: 'x' } }], ['sem as condições dos registros', { condicoes: [] }]])('faltou informação (%s): recusa sem gravar', async (_, falta) => {
    await recusa(montar(base), { ...antiga(base, base), ...falta })
  })
  // #585 P2: sem estes campos o calendário quebrava (TypeError) ou comparava datas sem sentido.
  const ruins: [string, Record<string, unknown>][] = [['vazio', {}], ['sem início', { inicio: undefined }], ['início não é texto', { inicio: 20261101 }], ['data impossível', { inicio: '2026-02-31' }], ['data ilegível', { inicio: 'abc' }], ['sem semanas', { semanas: undefined }], ['semanas quebradas', { semanas: 2.5 }], ['sem frequência', { frequencia: undefined }], ['frequência fora do limite', { frequencia: 9 }], ['dias não é lista', { dias: 'seg' }], ['dia inexistente', { dias: [9] }]]
  it.each(ruins.flatMap(([nome, campos]) => (['antes', 'dados'] as const).map((onde) => [onde, nome, campos] as const)))('%s %s: recusa definitiva sem gravar', async (onde, nome, campos) => {
    const p = antiga(base, base)
    await recusa(montar(base), { ...p, [onde]: nome === 'vazio' ? {} : { ...p[onde], ...campos } })
  })
  it('criadaEm fora do intervalo de datas e condições ilegíveis também são recusados', async () => {
    await recusa(montar(base), { ...antiga(base, base), criadaEm: 1e20 })
    await recusa(montar(base), { ...antiga(base, base), condicoes: {} as never })
    await recusa(montar(base), { ...antiga(base, base), condicoes: [null] as never })
  })
  // #585: o commit lê cada condição, a origem e a versão; uma entrada ruim junto da cobertura completa não pode chegar lá.
  const ok = 'registros/ciclo_s01_t1'
  const itens: [string, unknown][] = [['null', null], ['vazia', {}], ['não é objeto', 'x'], ['caminho vazio', { caminho: '' }], ['caminho não texto', { caminho: 7 }], ['caminho de coleção', { caminho: 'registros' }], ['caminho com barra no início', { caminho: '/usuarios/aluno' }], ['versão não texto', { caminho: ok, updateTime: 1 }], ['versão ilegível', { caminho: ok, updateTime: 'abc' }], ['existe não booleano', { caminho: ok, existe: 'sim' }], ['existe falso', { caminho: ok, existe: false }], ['campo desconhecido', { caminho: ok, updatetime: '2026-11-15T00:00:00Z' }]]
  it.each(itens)('condição %s junto da cobertura completa: recusa sem gravar', async (_, item) => {
    const p = antiga(base, base)
    await recusa(montar(base), { ...p, condicoes: [...p.condicoes!, item as never] })
  })
  it.each([['origem sem versão', { origem: { id: 'x' } }], ['origem sem id', { origem: { updateTime: documento.updateTime } }], ['origem nula', { origem: null }], ['versão esperada não texto', { esperado: 5 }]])('%s: recusa sem gravar', async (_, campos) => {
    const p = { ...antiga(base, base), ...campos } as never
    const fs = montar(base)
    await expect(confirmar(fs, p)).rejects.toMatchObject({ message: expect.stringContaining('Prepare de novo') })
    expect(fs.gravarMeso).not.toHaveBeenCalled()
  })
  it.each(['criar', 'proximo'] as const)('%s: proposta válida grava; com condição ruim é recusada sem gravar', async (acao) => {
    const fs = banco()
    const p = await prepararPrescricao(fs as unknown as Firestore, { objetivo: 'Teste', acao, alunoId: 'aluno' }, agora)
    const antesDoCommit = vi.fn(async () => {})
    await expect(salvarPrescricao(fs as unknown as Firestore, { ...p, condicoes: [...p.condicoes!, null as never] }, 'op', agora, 'coach', antesDoCommit)).rejects.toMatchObject({ codigo: 'VALIDACAO' })
    expect(antesDoCommit).not.toHaveBeenCalled()
    expect(fs.gravarMeso).not.toHaveBeenCalled()
    await salvarPrescricao(fs as unknown as Firestore, p, 'op', agora, 'coach', antesDoCommit)
    expect(fs.gravarMeso).toHaveBeenCalledTimes(1)
  })
  it('campo antigo fora do schema no antes não impede a edição válida', async () => {
    const fs = montar(base)
    const p = antiga(base, { ...base, trocas: { '4-1-1': { slotId: 'n', nome: 'Rosca Martelo Halter' } } })
    await confirmar(fs, { ...p, antes: { ...p.antes, pausaS: undefined, campoLegado: true } })
    expect(fs.gravarMeso).toHaveBeenCalledTimes(1)
  })
  it('ciclo alterado depois do preparo é recusado antes do commit', async () => {
    const fs = montar(base)
    await expect(confirmar(fs, { ...antiga(base, base), esperado: '2026-10-01T00:00:00Z' })).rejects.toMatchObject({ codigo: 'VERSAO', message: expect.stringContaining('mudou') })
    expect(fs.gravarMeso).not.toHaveBeenCalled()
  })
  it('só semanas futuras: grava uma vez, e confirmar de novo não repete', async () => {
    const fs = montar(base)
    const p = antiga(base, { ...base, trocas: { '4-1-1': { slotId: 'n', nome: 'Rosca Martelo Halter' } } })
    await confirmar(fs, p)
    expect(fs.gravarMeso).toHaveBeenCalledTimes(1)
    // Já gravada: sucesso, sem reconferir (mesmo que hoje fosse recusada).
    fs.doc.mockImplementation(async () => ({ id: 'ciclo', dados: { mcpOperacao: 'op' } }))
    expect(await confirmar(fs, { ...p, esperado: undefined })).toEqual({ mesoId: 'ciclo' })
    expect(fs.gravarMeso).toHaveBeenCalledTimes(1)
  })
  it('ciclo não iniciado mudando dias e ciclo sem dias marcados passam', async () => {
    for (const [antes, novo] of [[{ ...base, inicio: '2026-12-06' }, { ...base, inicio: '2026-12-06', dias: [2] }], [{ ...base, dias: undefined }, { ...base, trocas: { '4-1-1': { slotId: 'n', nome: 'Rosca Martelo Halter' } } }]]) {
      const fs = montar(antes)
      await confirmar(fs, antiga(antes, novo))
      expect(fs.gravarMeso).toHaveBeenCalledTimes(1)
    }
  })
})
