// Tabela de fatores entre variações do mesmo movimento (#426): lê mesos e registros (SÓ LEITURA) e escreve só o agregado
// (movimento, variações, fator, bruto e contagens) no resumo do GitHub Actions e no console. Nada de id, nome, data ou carga
// individual: o repositório é público. A tabela vai para o Celli validar antes de entrar na calculadora.
// A conta é a mesma do app: src/lib/fatoresImplemento.ts, carregado pelo Vite (runnerImport) para rodar o TypeScript no Node.
// Uso local: PROJETO=forca--app GOOGLE_APPLICATION_CREDENTIALS=sa.json node tools/fatores-implemento.mjs
// (FIRESTORE_EMULATOR_HOST aponta para o emulador; lá o PROJETO pode ser demo-*.)
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { initializeApp, applicationDefault } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { runnerImport } from 'vite'

// Projeto SEMPRE explícito (env PROJETO): nunca vem do JSON da credencial nem de padrão. Sem ele, sai.
const PROJETOS = { 'forca--app': 'vfit', 'gislane-personal-trainer': 'gislane' }
const emulador = !!process.env.FIRESTORE_EMULATOR_HOST
const projeto = process.env.PROJETO?.trim()
if (!projeto || !(projeto in PROJETOS || (emulador && projeto.startsWith('demo-')))) {
  console.error(`Informe PROJETO: ${Object.keys(PROJETOS).join(' ou ')} (recebido: ${projeto || 'nada'}).`)
  process.exit(1)
}
const marca = PROJETOS[projeto] ?? projeto
initializeApp({ ...(emulador ? {} : { credential: applicationDefault() }), projectId: projeto })
const db = getFirestore()

const { module: lib } = await runnerImport(fileURLToPath(new URL('../src/lib/fatoresImplemento.ts', import.meta.url)), { configFile: false, logLevel: 'error' })

// Só leitura: get() em mesos, registros e ajustesCatalogo. Nenhum set/update/delete/batch.
const ms = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : null)
const [mesosSnap, regsSnap, ajustesSnap] = await Promise.all([
  db.collection('mesos').get(),
  db.collection('registros')
    .select('alunoId', 'mesoId', 'semana', 'treino', 'cargas', 'reps', 'lados', 'pc', 'realizado', 'realizadoEm', 'inicioEm', 'atualizadoEm', 'prescricaoRegistrada')
    .get(),
  db.collection('ajustesCatalogo').get(),
])

// Correções do coach no catálogo (2 lados, peso do corpo), como o app aplica (features/catalogo/useAjustes.ts).
lib.definirAjustes(Object.fromEntries(ajustesSnap.docs.map((d) => {
  const { por: _p, em: _e, ...aj } = d.data()
  return [d.id, aj]
})))

const mesos = mesosSnap.docs.map((d) => ({ ...d.data(), id: d.id }))
const registros = regsSnap.docs.map((d) => {
  const x = d.data()
  return { ...x, quando: ms(x.realizadoEm) ?? ms(x.inicioEm) ?? ms(x.atualizadoEm) }
})

const pessoas = lib.pessoasDosDocs(mesos, registros)
const linhas = lib.fatoresImplemento(pessoas)
const saida = lib.tabelaMarkdown(linhas, marca, pessoas.length)
console.log(saida)
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, saida)
