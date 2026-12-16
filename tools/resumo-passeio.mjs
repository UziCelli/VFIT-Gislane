// Junta os resultados do passeio pelas telas (test-results/demo/<versão>/resultado.json) numa tabela em Markdown.
// Uso: node tools/resumo-passeio.mjs esta pr417 ...  (escreve na saída padrão; o workflow manda para o resumo da rodada)
import { existsSync, readFileSync } from 'node:fs'

const versoes = process.argv.slice(2)
const dados = versoes.map((v) => {
  const pasta = `test-results/demo/${v}`
  const temResultado = existsSync(`${pasta}/resultado.json`)
  const r = temResultado ? JSON.parse(readFileSync(`${pasta}/resultado.json`, 'utf8')) : { tempos: [], erros: [] }
  const falhou = existsSync(`${pasta}/falhou`) ? readFileSync(`${pasta}/falhou`, 'utf8').trim() : temResultado ? '' : 'sem resultado'
  return { v, ...r, falhou }
})
const passos = [...new Set(dados.flatMap((d) => d.tempos.map((t) => t.passo)))]
const linhas = [
  '### Passeio pelas telas do coach (celular, dados de mentira)',
  '',
  `| Passo | ${versoes.join(' | ')} |`,
  `| --- | ${versoes.map(() => '---:').join(' | ')} |`,
  ...passos.map((p) => `| ${p} | ${dados.map((d) => { const t = d.tempos.find((x) => x.passo === p); return t ? `${t.ms} ms` : '—' }).join(' | ')} |`),
  `| **Resultado** | ${dados.map((d) => (d.falhou ? `❌ parou (${d.falhou})` : '✅ completo')).join(' | ')} |`,
  `| **Erros no console** | ${dados.map((d) => d.erros.length).join(' | ')} |`,
  '',
  'Prints de cada tela no artifact "telas" (3 dias).',
]
for (const d of dados.filter((x) => x.erros.length))
  linhas.push('', `<details><summary>Erros em ${d.v} (${d.erros.length})</summary>`, '', ...d.erros.slice(0, 20).map((e) => `- \`${e.replaceAll('`', "'").slice(0, 300)}\``), '', '</details>')
console.log(linhas.join('\n'))
