import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ler = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? ler(join(dir, x.name)) : [join(dir, x.name)]))

describe('chaves do redesenho 2027', () => {
  it('nenhum workflow, .env, marca, package.json ou vite.config liga o Treino ou o Início', () => {
    const raiz = readdirSync('.').filter((n) => /^\.env|^vite\.config|^package\.json$|^firebase\.json$/.test(n))
    const arquivos = [...raiz, ...ler('.github/workflows'), ...ler('marcas')]
    expect(arquivos.length).toBeGreaterThan(raiz.length)
    expect(arquivos.filter((a) => /VITE_(TREINO|INICIO)_2027/.test(readFileSync(a, 'utf8')))).toEqual([])
  })
})
