import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ler = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? ler(join(dir, x.name)) : [join(dir, x.name)]))

const PUBLICAR = join('.github/workflows', 'deploy.yml')

describe('chaves do redesenho 2027', () => {
  it('fora do Publicar, nenhum workflow, .env, marca, package.json ou vite.config liga o Treino ou o Início', () => {
    const raiz = readdirSync('.').filter((n) => /^\.env|^vite\.config|^package\.json$|^firebase\.json$/.test(n))
    const arquivos = [...raiz, ...ler('.github/workflows'), ...ler('marcas')]
    expect(arquivos).toContain(PUBLICAR)
    expect(arquivos.filter((a) => a !== PUBLICAR && /VITE_(TREINO|INICIO)_2027/.test(readFileSync(a, 'utf8')))).toEqual([])
  })

  it('o Publicar liga só o Início e o Treino, só nos dois passos de build, iguais nas duas marcas', () => {
    const yml = readFileSync(PUBLICAR, 'utf8').replaceAll('\r\n', '\n')
    const passo = /\n {8}env:\n {10}VITE_INICIO_2027: '1'\n {10}VITE_TREINO_2027: '1'\n {8}run: npm run (build(?::gislane)?)\n/g
    expect([...yml.matchAll(passo)].map((m) => m[1])).toEqual(['build', 'build:gislane'])
    // Nenhuma outra menção a VITE_ no arquivo: motor, orientação por ciclo e qualquer outra chave ficam fora.
    expect(yml.match(/VITE_/g)).toHaveLength(4)
  })
})
