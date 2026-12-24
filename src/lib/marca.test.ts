import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import vfit from '../../marcas/vfit/marca.json'
import { lerMarcas } from '../../tools/marcas.mjs'

// O tsc só confere @marca contra a vfit: todo campo lido de marca.json precisa existir em todas as marcas.
const chaves = (o: object): string[] =>
  Object.entries(o)
    .flatMap(([k, v]) => (v && typeof v === 'object' ? chaves(v).map((c) => `${k}.${c}`) : [k]))
    .sort()

// `pix` é opcional: marca sem ele não mostra a interface do Pix.
const semPix = (o: object) => chaves(o).filter((c) => !c.startsWith('pix.'))
test.each(lerMarcas('.').marcas)('$pasta tem os mesmos campos da vfit', ({ config }) => {
  expect(semPix(config!)).toEqual(semPix(vfit))
})

// Guarda: identidade de uma marca fixa no código quebra a outra marca.
const PROIBIDOS = ['vfitcoach', 'victor celli', '177235', '#0a1424', '#3f72a6', '#0b1e3d', '#5c93cc', '#7faedd', '#2c5c8f']
const arquivos = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`
    return e.isDirectory() ? arquivos(p) : /\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name) ? [p] : []
  })

test('src não tem identidade de marca fixa', () => {
  const achados = arquivos('src').flatMap((f) => {
    const t = readFileSync(f, 'utf8').toLowerCase()
    return PROIBIDOS.filter((x) => t.includes(x)).map((x) => `${f}: "${x}"`)
  })
  expect(achados, 'Leia de @marca/marca.json (nome, responsável, cores), não fixe no código').toEqual([])
})
