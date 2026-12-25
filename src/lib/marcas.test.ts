import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, test } from 'vitest'
import vfit from '../../marcas/vfit/marca.json'
import gislane from '../../marcas/gislane/marca.json'
import { camposDaMarca, criarExemplo, lerMarcas, marcaDoDev, validarMarcas, type Inventario } from '../../tools/marcas.mjs'

const temp = mkdtempSync(join(tmpdir(), 'marcas-'))
afterAll(() => rmSync(temp, { recursive: true, force: true }))

const pastas = (raiz: string) =>
  readdirSync(join(raiz, 'marcas'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()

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

  test('o leitor descobre todas as pastas de marcas/', () => {
    expect(atuais.marcas.map((m) => m.pasta)).toEqual(pastas('.'))
  })

  test('compatibilidade: vfit e gislane saem iguais aos arquivos usados pelo app', () => {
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

describe.each(['', '   ', null, 42])('projeto inválido no .firebaserc: %j', (valor) => {
  const erros = (...aliases: string[]) => {
    const inv = tres()
    for (const alias of aliases) inv.projetos[alias] = valor as never
    return validarMarcas(inv)
  }

  test('no alias da marca', () => expect(erros('gislane').join('\n')).toMatch(/gislane: projeto .* texto não vazio/))
  test('no default', () => expect(erros('default').join('\n')).toMatch(/default: projeto .* texto não vazio/))
  test('no default e na marca igual a ele', () => {
    expect(erros('default', 'vfit').join('\n')).toMatch(/default: projeto .* texto não vazio/)
  })
})

describe('terceira marca em disco', () => {
  // Cópia temporária das marcas do repositório + a fictícia, registrada só ali.
  const raiz = join(temp, 'tres')
  cpSync('marcas', join(raiz, 'marcas'), { recursive: true })
  cpSync(join(exemplo, 'marcas', 'exemplo'), join(raiz, 'marcas', 'exemplo'), { recursive: true })
  const projetos = { ...atuais.projetos, exemplo: ficticia.projetos.exemplo }
  writeFileSync(join(raiz, '.firebaserc'), JSON.stringify({ projects: projetos }))

  const arquivo = join(raiz, 'marcas', 'exemplo', 'marca.json')
  const original = JSON.parse(readFileSync(arquivo, 'utf8'))
  const lerCom = (mudancas: Record<string, unknown>) => {
    // JSON.stringify descarta chaves com undefined: é a omissão no arquivo.
    writeFileSync(arquivo, JSON.stringify({ ...original, ...mudancas }))
    const inv = lerMarcas(raiz)
    return { inv, erros: validarMarcas(inv), campos: camposDaMarca(marcaDe(inv, 'exemplo').config!) }
  }

  test.each<[string, Record<string, unknown>]>([
    ['avaliarGoogle omitido', { avaliarGoogle: undefined }],
    ['avaliarGoogle vazio', { avaliarGoogle: '' }],
    ['avaliarGoogle preenchido e com pix', { avaliarGoogle: 'https://exemplo.invalid/a', pix: { chave: 'x', nome: 'x', cidade: 'x' } }],
  ])('aceita %s', (_nome, mudancas) => {
    const { inv, erros, campos } = lerCom(mudancas)
    expect(inv.marcas.map((m) => m.pasta)).toEqual(pastas(raiz))
    expect(inv.marcas).toHaveLength(atuais.marcas.length + 1)
    expect(erros).toEqual([])
    expect(campos).toEqual(camposDaMarca(vfit))
  })

  test.each(['http://exemplo.invalid', ' ', 0, null])('recusa avaliarGoogle %j', (avaliarGoogle) => {
    expect(lerCom({ avaliarGoogle }).erros.join()).toMatch(/exemplo: "avaliarGoogle"/)
  })

  test('campo obrigatório omitido continua acusado, também na paridade', () => {
    const { erros, campos } = lerCom({ boasVindas: undefined })
    expect(erros.join()).toMatch(/exemplo: campo "boasVindas"/)
    expect(campos).not.toEqual(camposDaMarca(vfit))
  })
})

describe('marca do app em modo de teste (dev:emuladores)', () => {
  test.each<[string | undefined, string, string[]]>([
    [undefined, 'vfit', []],
    ['vfit', 'vfit', []],
    ['gislane', 'gislane', ['--mode', 'gislane']],
    ['exemplo', 'exemplo', ['--mode', 'exemplo']],
    ['inexistente', 'vfit', []],
  ])('pedido %s abre %s', (pedida, id, args) => {
    const marca = marcaDoDev(tres(), pedida)
    expect(marca).toEqual({ id, nome: marcaDe(tres(), id).config!.nome, args })
  })

  test('pasta sem marca.json não vale como marca', () => {
    const inv = tres()
    marcaDe(inv, 'exemplo').config = undefined
    expect(marcaDoDev(inv, 'exemplo').id).toBe('vfit')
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
    expect(() => criarExemplo('marcas/nao-criar')).toThrow(/temporário/)
    expect(() => criarExemplo(tmpdir())).toThrow(/temporário|já existe/)
  })

  test('não registra a marca no repositório nem copia dados das atuais', () => {
    expect(lerMarcas('.')).toEqual(atuais)
    const texto = JSON.stringify(ficticia)
    for (const real of [vfit, gislane])
      for (const v of [real.dominio, real.pix.chave, real.responsavel.nome, real.responsavel.cref]) expect(texto).not.toContain(v)
  })
})
