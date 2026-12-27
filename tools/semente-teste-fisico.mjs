// Dados fictícios do teste em aparelho da reposição (docs/plano-reposicao-rollout.md). Só fala com os emuladores locais
// (demo-forca); não há opção de outro destino. Apaga tudo do emulador e recria. Vale para as duas marcas.
//   node tools/semente-teste-fisico.mjs   (emuladores auth+firestore já no ar)
const P = 'demo-forca', AUTH = 'http://127.0.0.1:9099', FS = 'http://127.0.0.1:8080', SENHA = 'senha123'
const DOCS = `${FS}/v1/projects/${P}/databases/(default)/documents`
const dono = { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }
const DIA = 86_400_000
const dia = (n) => new Date(Date.now() - 3 * 3600_000 + n * DIA).toISOString().slice(0, 10) // calendário de São Paulo
const em = (n, h) => new Date(`${dia(n)}T${h}:00-03:00`)
const val = (v) => v === null ? { nullValue: null } : v instanceof Date ? { timestampValue: v.toISOString() }
  : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } } : { mapValue: { fields: campos(v) } }
const campos = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]))
const chamar = async (url, opcoes) => { const r = await fetch(url, opcoes); if (!r.ok) throw new Error(`${r.status} ${url} ${await r.text()}`); return r.json() }
const gravar = (c, d) => chamar(`${DOCS}/${c}`, { method: 'PATCH', headers: dono, body: JSON.stringify({ fields: campos(d) }) })
const conta = async (quem) => (await chamar(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${quem}@teste.com`, password: SENHA }) })).localId

await chamar(`${FS}/emulator/v1/projects/${P}/databases/(default)/documents`, { method: 'DELETE' })
await chamar(`${AUTH}/emulator/v1/projects/${P}/accounts`, { method: 'DELETE' })

const coach = await conta('coach')
await chamar(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${P}/accounts:update`, { method: 'POST', headers: dono, body: JSON.stringify({ localId: coach, customAttributes: '{"mfaDispensado":true}' }) })
await gravar(`usuarios/${coach}`, { papel: 'coach', status: 'ativo', nome: 'Coach Ficticio', email: 'coach@teste.com' })
await gravar('planos/p1', { nome: 'Mensal', valor: 1, tipo: 'mensal', aulasSemana: 7, remarcacoesSemana: 1, reposicoesMes: 4, ativo: true })
await gravar('config/horarios', { livres: [0, 1, 2, 3, 4, 5, 6].flatMap((d) => ['10:00', '15:00'].map((hora) => ({ dia: d, hora }))), duracaoMin: 60 })

const aluno = async (quem, nome) => {
  const id = await conta(quem)
  await gravar(`usuarios/${id}`, { papel: 'aluno', status: 'ativo', nome, email: `${quem}@teste.com`, planoId: 'p1', pagoAte: new Date(Date.now() + 30 * DIA), privacidadeVersao: '2026-12-17b', privacidadeEm: new Date() })
  await gravar(`anamneses/${quem}`, { alunoId: id, versao: 1, origem: 'aluno', em: new Date(), atualizadoEm: new Date(), r: { coracao: false, dorPeito: false, tontura: false, doencaCronica: false, remedio: false, ossoArticulacao: false, supervisaoMedica: false, declaracao: true } })
  await gravar(`agenda/${id}`, { fixos: [{ dia: 1, hora: '06:00' }], atualizadoEm: new Date(Date.now() - 100 * DIA) })
  return id
}
const marca = async (id, atras, n, tipo, hora = '06:00') => {
  const doc = `${id}_${dia(-atras).slice(0, 7)}_${n}`
  await gravar(`desmarcacoes/${doc}`, { alunoId: id, em: em(-atras, hora), tipo, criadaEm: new Date() })
  return doc
}
const reposicao = async (id, doc, atras, quando) => {
  await gravar(`reposicoes/${doc}`, { alunoId: id, em: quando, criadaEm: new Date() })
  await gravar(`origensReposicao/${id}_${em(-atras, '06:00').getTime()}`, { alunoId: id, desmarcacaoId: doc })
}

// Linha 1 do checklist: crédito livre para marcar.
await marca(await aluno('ana', 'Ana Ficticia'), 3, 1, 'repoe')
// Linha 2: reposição já marcada, para cancelar.
const bia = await aluno('bia', 'Bia Ficticia'); await reposicao(bia, await marca(bia, 3, 1, 'repoe'), 3, em(5, '10:00'))
// Linha 3: desmarcação sem reposição, para o coach desfazer.
await marca(await aluno('duda', 'Duda Ficticia'), 2, 1, 'repoe')
// Linha 4: aluno de pacote com a aula de hoje às 22:00 cancelada, para trocar para Faltou; "eva" ocupa o horário depois.
const caio = await aluno('caio', 'Caio Ficticio')
await gravar(`agenda/${caio}`, { fixos: [{ dia: new Date(`${dia(0)}T12:00:00-03:00`).getUTCDay(), hora: '22:00' }], atualizadoEm: new Date(Date.now() - 100 * DIA) })
await gravar('planos/p2', { nome: 'Pacote', valor: 1, tipo: 'pacote', aulasSemana: 1, remarcacoesSemana: 1, aulasPacote: 8, reposicoesMes: 4, ativo: true })
await chamar(`${DOCS}/usuarios/${caio}?updateMask.fieldPaths=planoId&updateMask.fieldPaths=pacoteDesde&updateMask.fieldPaths=pacoteFeitas`, { method: 'PATCH', headers: dono, body: JSON.stringify({ fields: campos({ planoId: 'p2', pacoteDesde: new Date(Date.now() - 2 * DIA), pacoteFeitas: 0 }) }) })
await marca(caio, 0, 50, 'cancelada', '22:00')
await marca(await aluno('eva', 'Eva Ficticia'), 3, 1, 'repoe')

console.log(`Pronto (${dia(0)}). Senha de todos: ${SENHA}
coach@teste.com | ana (marcar) | bia (cancelar) | duda (desfazer) | caio (pacote; Cancelada→Faltou, hoje 22:00) | eva (ocupa 22:00) — todos @teste.com`)
