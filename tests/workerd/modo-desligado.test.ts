// Prazos por ciclo dos vídeos (#275) entram DESLIGADOS. Este teste falha se algo os ligar sem a entrega de ativação
// (docs/rascunho-ativacao-videos.md): Worker, regras do Firestore, app das duas marcas ou nota no histórico.
import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { ATUALIZACOES } from '../../src/data/atualizacoes'
import { empacotarWorker } from './apoio'

const ler = (f: string) => readFileSync(f, 'utf8')
const SO_DA_ATIVACAO = /servico-midia|servicoMidia|TECNICO_EMULADOR|primeiraResposta|quarentena|beginTransaction/i

it('o Worker publicado é o index.ts e não leva nada dos prazos', async () => {
  const toml = ler('push/wrangler.toml')
  expect(toml).toMatch(/^main = "src\/index\.ts"$/m)
  expect(toml).not.toMatch(SO_DA_ATIVACAO)
  expect(await empacotarWorker('index')).not.toMatch(SO_DA_ATIVACAO)
  expect(await empacotarWorker('comPrazos'), 'a busca acha o que procura').toMatch(SO_DA_ATIVACAO)
})

it('regras publicadas sem a identidade técnica', () => expect(ler('firestore.rules')).not.toMatch(SO_DA_ATIVACAO))

it('nenhuma marca nem publicação liga a orientação por ciclo', () => {
  const arquivos = ['.env.production', '.env.gislane', '.env.example', 'vite.config.ts', 'package.json', ...readdirSync('.github/workflows').map((f) => `.github/workflows/${f}`)]
  for (const f of arquivos) expect(ler(f), f).not.toMatch(/VITE_ORIENTACAO_POR_CICLO|TECNICO_EMULADOR|comPrazos/)
})

it('o histórico do app não anuncia o que está desligado', () => expect(ATUALIZACOES.map((a) => a.id)).not.toContain('orientacao-por-ciclo'))
