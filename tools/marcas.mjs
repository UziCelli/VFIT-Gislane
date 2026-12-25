// Leitor e validador das marcas. Offline: não usa rede, Firebase nem credenciais.
// Fontes de verdade: .firebaserc (id → projeto) e marcas/<id>/marca.json (identidade e domínio). Ver docs/marcas.md.
//   node tools/marcas.mjs                    valida as marcas do repositório
//   node tools/marcas.mjs exemplo <destino>  cria uma marca fictícia numa pasta temporária nova
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ARTEFATOS = [
  'marca.json',
  'tema.css',
  'Logo.tsx',
  'logoPaths.ts',
  ...['icon.svg', 'favicon.ico', 'badge-96.png', 'apple-touch-icon-180x180.png', 'maskable-icon-512x512.png']
    .concat(['64x64', '192x192', '512x512'].map((t) => `pwa-${t}.png`))
    .map((n) => `public/${n}`),
  'previa-2027/inicio.webp',
  'previa-2027/treino.webp',
]
const TEXTOS = [
  ...['id', 'nome', 'titulo', 'doNome', 'boasVindas', 'nomeCurto', 'themeColor', 'backgroundColor', 'iconeFundo', 'dominio'],
  ...['nome', 'pedirA', 'papel', 'cref', 'contato'].map((c) => `responsavel.${c}`),
]
// Cor do marca.json (usada no canvas) → variável do tema.css.
const CORES = {
  s950: 'slate-950', s800: 'slate-800', s300: 'slate-300',
  ...Object.fromEntries([300, 400, 500, 600, 700, 900].map((n) => [`m${n}`, `marca-${n}`])),
}

// `pix` e `avaliarGoogle` são opcionais: ficam fora da comparação de campos entre marcas.
const OPCIONAIS = ['pix', 'avaliarGoogle']
const folhas = (o) =>
  Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? folhas(v).map((c) => `${k}.${c}`) : [k]))

/** Campos obrigatórios presentes no marca.json, para comparar a paridade entre marcas. */
export const camposDaMarca = (config) =>
  folhas(config).filter((c) => !OPCIONAIS.includes(c.split('.')[0])).sort()

const ler = (arquivo) => {
  try {
    return JSON.parse(readFileSync(arquivo, 'utf8'))
  } catch (e) {
    throw new Error(`${arquivo}: ${e.message}`)
  }
}
const lerSe = (arquivo, leitor) => (existsSync(arquivo) ? leitor(arquivo) : undefined)

export function lerMarcas(raiz = '.') {
  const base = join(raiz, 'marcas')
  const pastas = readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
  return {
    projetos: ler(join(raiz, '.firebaserc')).projects ?? {},
    marcas: pastas.map((pasta) => {
      const dir = join(base, pasta)
      return {
        pasta,
        config: lerSe(join(dir, 'marca.json'), ler),
        arquivos: ARTEFATOS.filter((a) => existsSync(join(dir, a)) && statSync(join(dir, a)).isFile()),
        temaCss: lerSe(join(dir, 'tema.css'), (f) => readFileSync(f, 'utf8')),
        twa: lerSe(join(dir, 'twa-manifest.json'), ler),
      }
    }),
  }
}

/** Devolve a lista de problemas (vazia = tudo certo). Não lê nem grava nada. */
export function validarMarcas({ projetos, marcas }) {
  const erros = []
  const donos = { projeto: new Map(), domínio: new Map() }
  const unico = (tipo, valor, id) => {
    if (!valor) return
    const chave = String(valor).toLowerCase()
    const outro = donos[tipo].get(chave)
    if (outro) erros.push(`${id}: ${tipo} "${valor}" repetido (já usado por ${outro})`)
    else donos[tipo].set(chave, id)
  }

  if (!marcas.length) erros.push('nenhuma pasta em marcas/')
  for (const { pasta: id, config, arquivos, temaCss, twa } of marcas) {
    const erro = (m) => erros.push(`${id}: ${m}`)
    const valor = (campo) => campo.split('.').reduce((o, k) => o?.[k], config)
    const texto = (campo) => {
      const v = valor(campo)
      if (typeof v !== 'string' || !v.trim()) erro(`campo "${campo}" ausente ou vazio`)
    }

    if (!/^[a-z][a-z0-9-]*$/.test(id) || id === 'default') erro('nome de pasta inválido (use a-z, 0-9 e hífen)')
    if (!Object.hasOwn(projetos, id)) erro('sem alias no .firebaserc')
    unico('projeto', projetos[id], id)
    for (const a of ARTEFATOS) if (a !== 'marca.json' && !arquivos.includes(a)) erro(`falta ${a}`)
    if (!config) {
      erro('falta marca.json')
      continue
    }

    TEXTOS.forEach(texto)
    // Vazio é válido (marca sem APK), mas o campo precisa existir.
    if (typeof config.apk !== 'string') erro('campo "apk" ausente (use "" se não houver)')
    if (config.id !== id) erro(`"id" é "${config.id}", diferente da pasta`)
    const { dominio } = config
    if (dominio && !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(dominio)) erro('"dominio" deve ser só o host, sem https:// nem caminho')
    unico('domínio', dominio, id)

    if (config.pix !== undefined) {
      ;['pix.chave', 'pix.nome', 'pix.cidade'].forEach(texto)
      for (const c of ['pix.atraso.multa', 'pix.atraso.jurosMes'])
        if (valor('pix.atraso') !== undefined && typeof valor(c) !== 'number') erro(`campo "${c}" deve ser número`)
    }
    // Ausente ou "" desativa o atalho (docs/mapa.md).
    const { avaliarGoogle: link = '' } = config
    if (link !== '' && !(typeof link === 'string' && link.startsWith('https://')))
      erro('"avaliarGoogle" deve começar com https:// (ou ficar "")')

    for (const [cor, variavel] of Object.entries(CORES)) {
      const hex = temaCss?.match(new RegExp(`--color-${variavel}:\\s*(#[0-9a-fA-F]+)`))?.[1]
      const v = config.cores?.[cor]
      if (!v || v.toLowerCase() !== hex?.toLowerCase()) erro(`cor "${cor}" ausente ou diferente de --color-${variavel} no tema.css`)
    }
    if (twa && twa.host !== dominio) erro('twa-manifest.json: "host" diferente do "dominio"')
  }

  for (const [alias, projeto] of Object.entries(projetos))
    if (typeof projeto !== 'string' || !projeto.trim()) erros.push(`${alias}: projeto no .firebaserc deve ser um texto não vazio`)

  const ids = new Set(marcas.map((m) => m.pasta))
  for (const alias of Object.keys(projetos))
    if (alias !== 'default' && !ids.has(alias)) erros.push(`${alias}: alias no .firebaserc sem pasta em marcas/`)
  if (!projetos.default) erros.push('.firebaserc sem projeto "default"')
  else if (!marcas.some((m) => projetos[m.pasta] === projetos.default))
    erros.push('.firebaserc: o "default" não é o projeto de nenhuma marca')
  return erros
}

/** Marca do app local (dev:emuladores). Mesma regra do vite.config.ts: sem pasta correspondente, vfit. */
export function marcaDoDev({ marcas }, pedida) {
  const { pasta: id, config } = marcas.find((m) => m.pasta === pedida && m.config) ?? marcas.find((m) => m.pasta === 'vfit')
  return { id, nome: config.nome, args: id === 'vfit' ? [] : ['--mode', id] }
}

/** Marca fictícia, só com valores inventados, numa pasta nova dentro do diretório temporário. */
export function criarExemplo(destino) {
  if (!destino) throw new Error('informe o destino (pasta nova no diretório temporário)')
  const alvo = resolve(destino)
  const temp = realpathSync(tmpdir())
  if (existsSync(alvo)) throw new Error(`${alvo} já existe: nada foi alterado`)
  const pai = realpathSync(dirname(alvo))
  if (pai !== temp && !pai.startsWith(temp + sep)) throw new Error(`o destino precisa ficar no diretório temporário (${temp})`)

  const raiz = join(pai, basename(alvo))
  mkdirSync(raiz) // sem recursive: falha se a pasta surgiu nesse meio-tempo
  const gravar = (nome, conteudo) => {
    mkdirSync(dirname(join(raiz, nome)), { recursive: true })
    writeFileSync(join(raiz, nome), conteudo, { flag: 'wx' })
  }
  const json = (o) => `${JSON.stringify(o, null, 2)}\n`
  const cores = Object.fromEntries(Object.keys(CORES).map((c, i) => [c, `#${String(i + 1).repeat(6)}`]))
  const marca = {
    id: 'exemplo',
    nome: 'Exemplo',
    titulo: 'Exemplo — Treino',
    doNome: 'do Exemplo',
    boasVindas: 'Bem-vindo(a) ao Exemplo',
    nomeCurto: 'Exemplo',
    themeColor: cores.m900,
    backgroundColor: cores.s950,
    apk: '',
    iconeFundo: cores.m900,
    dominio: 'app.exemplo.invalid',
    responsavel: { nome: 'Pessoa Fictícia', pedirA: 'à pessoa responsável', papel: 'a responsável', cref: '000000-X/XX', contato: 'contato fictício' },
    cores,
  }
  gravar('.firebaserc', json({ projects: { default: 'demo-exemplo', exemplo: 'demo-exemplo' } }))
  // Arquivos vazios só marcam o lugar: a fixture serve ao validador, não gera um app.
  for (const a of ARTEFATOS) {
    const conteudo =
      a === 'marca.json' ? json(marca)
      : a === 'tema.css' ? `@theme {\n${Object.entries(CORES).map(([c, v]) => `  --color-${v}: ${cores[c]};\n`).join('')}}\n`
      : ''
    gravar(`marcas/exemplo/${a}`, conteudo)
  }
  return raiz
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [comando, destino] = process.argv.slice(2)
  try {
    if (comando === 'exemplo') console.log(`Marca fictícia criada em ${criarExemplo(destino)}`)
    else if (comando) throw new Error('uso: node tools/marcas.mjs [exemplo <destino>]')
    else {
      const inventario = lerMarcas(fileURLToPath(new URL('..', import.meta.url)))
      const erros = validarMarcas(inventario)
      if (erros.length) throw new Error(erros.join('\n'))
      console.log(`Marcas válidas: ${inventario.marcas.map((m) => m.pasta).join(', ')}`)
    }
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
