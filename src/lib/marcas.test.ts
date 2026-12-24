import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, test } from 'vitest'
import vfit from '../../marcas/vfit/marca.json'
import gislane from '../../marcas/gislane/marca.json'
import { criarExemplo, lerMarcas, validarMarcas, type Inventario } from '../../tools/marcas.mjs'

const temp = mkdtempSync(join(tmpdir(), 'marcas-'))
afterAll(() => rmSync(temp, { recursive: true, force: true }))

const atuais = lerMarcas('.')
const exemplo = join(temp, 'exemplo')
criarExemplo(exemplo)
const ficticia = lerMarcas(exemplo)

// As duas marcas atuais + a fictícia, só em memória.
const tres = (): Inventario => {
  const inv = structuredClone(atuais)
  inv.projetos.exemplo = ficticia.projetos.exemplo
  inv.marcas.push(structuredClone(ficticia.marcas[0]))
  return inv
}
const marcaDe = (inv: Inventario, pasta: string) => inv.marcas.find((m) => m.pasta === pasta)!

describe('marcas atuais', () => {
  test('passam na validação', () => expect(validarMarcas(atuais)).toEqual([]))

  test('o leitor devolve o mesmo que os arquivos usados pelo app', () => {
    expect(atuais.marcas.map((m) => m.pasta)).toEqual(['gislane', 'vfit'])
    expect(marcaDe(atuais, 'vfit').config).toEqual(vfit)
    expect(marcaDe(atuais, 'gislane').config).toEqual(gislane)
    expect(atuais.projetos).toEqual(JSON.parse(readFileSync('.firebaserc', 'utf8')).projects)
  })

  test('a validação não altera o inventário', () => {
    const inv = tres()
    validarMarcas(inv)
    expect(inv).toEqual(tres())
  })
})

describe('terceira marca fictícia', () => {
  test('é válida sozinha e junto das atuais', () => {
    expect(validarMarcas(ficticia)).toEqual([])
    expect(validarMarcas(tres())).toEqual([])
  })

  test('campos opcionais podem faltar; apk pode ser vazio', () => {
    const inv = tres()
    const c = marcaDe(inv, 'exemplo').config!
    delete c.pix
    delete c.avaliarGoogle
    c.apk = ''
    expect(validarMarcas(inv)).toEqual([])
  })

  test.each<[string, (i: Inventario) => void, RegExp]>([
    ['campo omitido', (i) => delete marcaDe(i, 'exemplo').config!.dominio, /exemplo: campo "dominio"/],
    ['campo aninhado vazio', (i) => (marcaDe(i, 'exemplo').config!.responsavel!.cref = ' '), /exemplo: campo "responsavel.cref"/],
    ['pix incompleto', (i) => (marcaDe(i, 'exemplo').config!.pix = { chave: 'x' }), /exemplo: campo "pix.nome"/],
    ['domínio com esquema', (i) => (marcaDe(i, 'exemplo').config!.dominio = 'https://a.example'), /exemplo: "dominio"/],
    ['id diferente da pasta', (i) => (marcaDe(i, 'exemplo').config!.id = 'outra'), /exemplo: "id"/],
    ['sem marca.json', (i) => (marcaDe(i, 'exemplo').config = undefined), /exemplo: falta marca.json/],
    ['sem alias', (i) => delete i.projetos.exemplo, /exemplo: sem alias/],
    ['alias sem pasta', (i) => (i.projetos.fantasma = 'p'), /fantasma: alias .* sem pasta/],
    ['sem default', (i) => delete i.projetos.default, /default/],
    ['default sem marca', (i) => (i.projetos.default = 'nenhum'), /default/],
    ['projeto repetido', (i) => (i.projetos.exemplo = i.projetos.gislane), /projeto .* repetido/],
    ['domínio repetido', (i) => (marcaDe(i, 'exemplo').config!.dominio = vfit.dominio.toUpperCase()), /domínio .* repetido/],
    ['artefato omitido', (i) => (marcaDe(i, 'exemplo').arquivos = marcaDe(i, 'exemplo').arquivos.filter((a) => a !== 'tema.css')), /exemplo: falta tema.css/],
    ['cor diferente do tema', (i) => (marcaDe(i, 'exemplo').config!.cores!.m500 = '#000001'), /exemplo: cor "m500"/],
    ['host do APK diferente', (i) => (marcaDe(i, 'gislane').twa = { host: 'outro.example' }), /gislane: twa-manifest.json/],
  ])('acusa %s', (_nome, estraga, erro) => {
    const inv = tres()
    estraga(inv)
    expect(validarMarcas(inv).join('\n')).toMatch(erro)
  })
})

describe('comando de exemplo', () => {
  test('recusa sobrescrever', () => {
    expect(() => criarExemplo(exemplo)).toThrow(/já existe/)
    const vazia = join(temp, 'vazia')
    mkdirSync(vazia)
    expect(() => criarExemplo(vazia)).toThrow(/já existe/)
    const arquivo = join(temp, 'arquivo')
    writeFileSync(arquivo, 'intacto')
    expect(() => criarExemplo(arquivo)).toThrow(/já existe/)
    expect(readFileSync(arquivo, 'utf8')).toBe('intacto')
  })

  test('recusa destino fora do diretório temporário', () => {
    expect(() => criarExemplo('marcas/exemplo')).toThrow(/temporário/)
    expect(() => criarExemplo(tmpdir())).toThrow(/temporário|já existe/)
  })

  test('não registra a marca no repositório nem copia dados das atuais', () => {
    expect(lerMarcas('.')).toEqual(atuais)
    const texto = JSON.stringify(ficticia)
    for (const real of [vfit, gislane])
      for (const v of [real.dominio, real.pix.chave, real.responsavel.nome, real.responsavel.cref]) expect(texto).not.toContain(v)
  })
})
