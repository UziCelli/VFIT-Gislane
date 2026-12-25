// App em modo de teste: emuladores (Auth + Firestore) com dados de mentira, sem login real, 2º fator nem App Check.
// Uso: npm run dev:emuladores (VFIT) ou npm run dev:emuladores:gislane. Ver docs/emuladores-demo.md.
// Roda dentro do `firebase emulators:exec` (projeto demo-forca): ao fechar (Ctrl+C), os emuladores param e os dados somem.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { lerMarcas, marcaDoDev } from './marcas.mjs'

const marca = marcaDoDev(lerMarcas(fileURLToPath(new URL('..', import.meta.url))), process.argv[2])
if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.error('Rode pelo npm run dev:emuladores (precisa dos emuladores no ar).')
  process.exit(1)
}

const rodar = (cmd, args, env = {}) =>
  new Promise((ok, falha) => {
    const p = spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ...env } })
    p.on('exit', (c) => (c === 0 ? ok() : falha(new Error(`${cmd} ${args.join(' ')} saiu com ${c}`))))
  })

console.log('\n▶ Criando os dados de mentira (coach, alunos, mesos, check-ins)…')
await rodar('npx', ['playwright', 'test', '-c', 'playwright.demo.config.ts', 'popular', '--reporter=line'])

// VITE_USE_EMULATOR=1 vence o .env.local/.env.gislane: o app fala só com 127.0.0.1 (src/lib/firebase.ts).
console.log(`\n▶ App ${marca.nome} em http://127.0.0.1:5173`)
console.log('  Coach: coach.demo@teste.com · Aluna: ana.demo@teste.com · Senha: senha123\n')
await rodar('npx', ['vite', '--host', '127.0.0.1', '--port', '5173', '--strictPort', ...marca.args], { VITE_USE_EMULATOR: '1' })
