import { expect, test } from '@playwright/test'
import { atualizarCampos, criarAluno, criarCoach, criarMeso, criarRegistro, gravarDoc, hojeSaoPaulo, lerDoc, limparEmuladores, listarDocs } from './seed'

// #530: vínculos de academia pela ficha do aluno e pelo cadastro. Dados sintéticos, tela de celular.
const COACH = { nome: 'Gislane', email: 'gislane.acad@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Bia Unidades', email: 'bia.acad@teste.com', senha: 'senha123' }

test.setTimeout(150_000)
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR' })

type Doc = any
const REF = 'mq-eeeeeeeeeeeeeeeeeeee'
const perfil = async (id: string) => {
  const f = ((await lerDoc(`usuarios/${id}`)) as Doc)?.fields
  return { principal: f?.academiaId?.stringValue ?? null, ids: (f?.academiaIds?.arrayValue?.values ?? []).map((v: Doc) => v.stringValue).sort() }
}

test('academias: legado vira principal, vincula 2ª filial, filtra, arquiva e cadastra aluno sem perder o formulário', async ({ page }) => {
  await limparEmuladores()
  await criarCoach(COACH.nome, COACH.email, COACH.senha)
  const alunoId = await criarAluno(ALUNO.nome, ALUNO.email, ALUNO.senha, 70)
  await gravarDoc('academias/a-centro', { nome: 'Smart', filial: 'Centro', em: new Date() })
  const f = ((await lerDoc(`usuarios/${alunoId}`)) as Doc).fields
  expect(f.academiaIds).toBeUndefined()
  await gravarDoc('maquinas/m-eeeeeeeeeeeeeeeeeeee', { nome: 'Extensora', local: 'Smart · Centro', academiaId: 'a-centro', tipo: 'maquina', unidade: 'kg', incremento: 5, maximo: 80, porLado: false, exercicios: ['cadeira-extensora-tradicional'], ref: REF, por: 'Gislane', em: new Date() })
  const w = { w1: [10, 10, 10], w2: [10, 10, 10] }
  const mesoId = await criarMeso({
    alunoId, nome: 'Meso unidades', frequencia: 1, semanas: 2, inicio: hojeSaoPaulo(), pausaS: 60,
    divisao: { t1: [{ slotId: 'ext', nome: 'Cadeira Extensora Tradicional' }] }, progressao: { principais: w, auxiliares: w },
  })
  await criarRegistro(mesoId, alunoId, 1, 1, { cargas: { ext: { s1: 20 } } }) // semana 1 já iniciada
  // Cadastro antigo: só academiaId.
  await atualizarCampos(`usuarios/${alunoId}`, { academiaId: 'a-centro' })

  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()

  const abrirAcademias = async () => {
    await page.goto('/#/alunos')
    await page.reload() // parte sempre sem folha aberta
    await page.goto(`/#/alunos?aluno=${alunoId}`)
    await page.getByRole('button', { name: 'Academias', exact: true }).click()
  }

  await test.step('cria 2ª filial na ficha: fica vinculada e a principal não muda', async () => {
    await abrirAcademias()
    await expect(page.getByRole('listitem', { name: 'Smart · Centro' })).toContainText('Principal')
    await page.getByRole('button', { name: '+ Nova academia' }).click()
    await page.getByLabel('Nova academia', { exact: true }).fill('Smart')
    await expect(page.getByText('Parecidas: Smart · Centro')).toBeVisible()
    await page.getByLabel('Filial (opcional)').fill('Bairro')
    // Falha real: o servidor recusa a gravação (segurada para o toque duplo).
    let commits = 0
    let soltar = () => {}
    const segura = new Promise<void>((r) => (soltar = r))
    await page.route(/:commit/, async (rota) => {
      commits++
      await segura
      await rota.fulfill({ status: 403, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([{ error: { code: 403, status: 'PERMISSION_DENIED', message: 'negado no teste' } }]) })
    })
    const criar = page.getByRole('button', { name: 'Criar', exact: true })
    await criar.dblclick()
    await expect(criar).toBeDisabled()
    await page.getByLabel('Nova academia', { exact: true }).press('Enter')
    await expect.poll(() => commits).toBe(1)
    await expect(page.getByRole('listitem', { name: 'Smart · Bairro' })).toHaveCount(0)
    soltar()
    await expect(page.getByText('Não deu para salvar a academia.')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByLabel('Filial (opcional)')).toHaveValue('Bairro')
    expect((await listarDocs('academias')).length).toBe(1)
    expect((await perfil(alunoId)).ids).toEqual([])
    await page.unroute(/:commit/)
    await criar.click()
    await expect(page.getByRole('listitem', { name: 'Smart · Bairro' })).toBeVisible()
    await expect.poll(async () => (await perfil(alunoId)).ids.length).toBe(2)
    expect((await perfil(alunoId)).principal).toBe('a-centro')
    if (process.env.PRINT_CATALOGO) await page.screenshot({ path: `${process.env.PRINT_CATALOGO}/academias-ficha.png` })
  })

  const bairro = ((await listarDocs('academias')) as Doc[]).map((d) => d.name.split('/').pop()).find((id) => id !== 'a-centro')!

  await test.step('troca a principal sem perder a anterior', async () => {
    await page.getByRole('listitem', { name: 'Smart · Bairro' }).getByRole('button', { name: 'Tornar principal' }).click()
    await page.getByRole('button', { name: 'Só salvar vínculo' }).click()
    await expect.poll(async () => (await perfil(alunoId)).principal).toBe(bairro)
    expect((await perfil(alunoId)).ids).toEqual(['a-centro', bairro].sort())
  })

  await test.step('principal trocada em outro aparelho com a confirmação aberta: recusa', async () => {
    await abrirAcademias()
    await page.getByRole('listitem', { name: 'Smart · Centro' }).getByRole('button', { name: 'Tornar principal' }).click()
    await expect(page.getByText('Máquinas associadas · 1')).toBeVisible()
    const antes = JSON.stringify(await lerDoc(`mesos/${mesoId}`))
    await atualizarCampos(`usuarios/${alunoId}`, { academiaId: 'a-outra' })
    await expect(page.getByRole('listitem', { name: 'Smart · Bairro' }).getByText('Principal', { exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Aplicar', exact: true }).click()
    await expect(page.getByText('Nenhum treino mudou.')).toBeVisible({ timeout: 15_000 })
    expect((await perfil(alunoId)).principal).toBe('a-outra')
    expect(JSON.stringify(await lerDoc(`mesos/${mesoId}`))).toBe(antes)
    await atualizarCampos(`usuarios/${alunoId}`, { academiaId: bairro })
  })

  await test.step('falha ao gravar a principal: nenhum treino muda', async () => {
    await abrirAcademias()
    const antes = JSON.stringify((await lerDoc(`mesos/${mesoId}`)) as Doc)
    await page.getByRole('listitem', { name: 'Smart · Centro' }).getByRole('button', { name: 'Tornar principal' }).click()
    await expect(page.getByText('Máquinas associadas · 1')).toBeVisible()
    await page.route(/:commit/, (rota) => rota.fulfill({ status: 403, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([{ error: { code: 403, status: 'PERMISSION_DENIED', message: 'negado no teste' } }]) }))
    await page.getByRole('button', { name: 'Aplicar', exact: true }).click()
    await expect(page.getByText('Nenhum treino mudou.')).toBeVisible({ timeout: 15_000 })
    await page.unroute(/:commit/)
    expect((await perfil(alunoId)).principal).toBe(bairro)
    expect(JSON.stringify(await lerDoc(`mesos/${mesoId}`))).toBe(antes)
  })

  await test.step('aplicar: semana já iniciada não ganha a máquina, as próximas ganham', async () => {
    await page.getByRole('button', { name: 'Aplicar', exact: true }).click()
    await expect.poll(async () => (await perfil(alunoId)).principal).toBe('a-centro')
    // A divisão passa a ter a máquina; a ocorrência já iniciada (semana 1) volta por troca, sem ela.
    await expect.poll(async () => JSON.stringify(((await lerDoc(`mesos/${mesoId}`)) as Doc).fields.divisao)).toContain(REF)
    const trocas = ((await lerDoc(`mesos/${mesoId}`)) as Doc).fields.trocas?.mapValue?.fields
    expect(trocas?.['1-1-1']).toBeDefined()
    expect(JSON.stringify(trocas['1-1-1'])).not.toContain(REF)
    expect(trocas['2-1-1']).toBeUndefined()
    // Volta a principal para o resto do roteiro.
    await page.getByRole('listitem', { name: 'Smart · Bairro' }).getByRole('button', { name: 'Tornar principal' }).click()
    await page.getByRole('button', { name: 'Só salvar vínculo' }).click()
    await expect.poll(async () => (await perfil(alunoId)).principal).toBe(bairro)
  })

  await test.step('sem a lista de alunos confirmada não dá para arquivar', async () => {
    await page.goto('/#/alunos')
    await page.reload()
    await page.getByRole('button', { name: 'Gerenciar' }).click()
    await page.getByRole('button', { name: 'Academias', exact: true }).click()
    const centro = page.getByRole('listitem', { name: 'Smart · Centro' })
    await expect(centro.getByRole('button', { name: 'Arquivar' })).toBeEnabled()
    await page.context().setOffline(true)
    await expect(centro).toContainText('Contagem de alunos não confirmada', { timeout: 45_000 })
    await expect(centro.getByRole('button', { name: 'Arquivar' })).toBeDisabled()
    await page.context().setOffline(false)
  })

  await test.step('arquivar mostra o impacto e não desfaz vínculos; filtro acha pelas duas', async () => {
    await page.goto('/#/alunos')
    await page.reload() // fecha a folha do aluno
    await page.getByRole('button', { name: 'Gerenciar' }).click()
    await page.getByRole('button', { name: 'Academias', exact: true }).click()
    const centro = page.getByRole('listitem', { name: 'Smart · Centro' })
    await expect(centro).toContainText('Alunos vinculados: 1 · como principal: 0')
    await centro.getByRole('button', { name: 'Arquivar' }).click()
    await expect(centro).toContainText('Treinos, máquinas e histórico não mudam.')
    await centro.getByRole('button', { name: 'Confirmar arquivamento' }).click()
    await expect(centro).toContainText('(arquivada)')
    expect((await perfil(alunoId)).ids).toHaveLength(2)
    await page.reload()
    await page.getByRole('button', { name: /^Filtros/ }).click()
    for (const id of ['a-centro', bairro]) {
      await page.getByLabel('Filtrar por academia').selectOption(id)
      await expect(page.getByText('1 aluno', { exact: true })).toBeVisible()
    }
  })

  await test.step('cadastro de aluno: criar academia preserva o que foi digitado', async () => {
    await page.goto('/#/alunos/novo')
    await page.getByRole('button', { name: 'Presencial (sem app)' }).click()
    await page.getByLabel('Nome', { exact: true }).fill('Caio Novo')
    await expect(page.getByLabel('Academia', { exact: true }).locator('option')).toHaveText(['Sem academia', 'Smart · Bairro'])
    await page.getByRole('button', { name: '+ Nova academia' }).click()
    await page.getByLabel('Nova academia', { exact: true }).fill('Condomínio Sul')
    await page.getByLabel('Nova academia', { exact: true }).press('Enter')
    await expect(page.getByLabel('Nome', { exact: true })).toHaveValue('Caio Novo')
    await expect(page.getByLabel('Academia', { exact: true }).locator('option:checked')).toHaveText('Condomínio Sul')
    await page.getByRole('button', { name: 'Cadastrar' }).click()
    await expect.poll(async () => ((await listarDocs('usuarios')) as Doc[]).find((d) => d.fields.nome.stringValue === 'Caio Novo')?.fields.academiaId?.stringValue ?? null).toMatch(/^a-/)
  })

  await test.step('pela academia: vincula aluno existente sem tocar a principal nem os treinos', async () => {
    const nomeDe = async (nome: string) => ((await listarDocs('usuarios')) as Doc[]).find((d) => d.fields.nome.stringValue === nome)!.name.split('/').pop()!
    const caio = await nomeDe('Caio Novo')
    const antes = await perfil(caio)
    const mesoAntes = JSON.stringify(await lerDoc(`mesos/${mesoId}`))
    await page.goto('/#/alunos')
    await page.reload()
    await page.getByRole('button', { name: 'Gerenciar' }).click()
    await page.getByRole('button', { name: 'Academias', exact: true }).click()
    await page.getByRole('listitem', { name: 'Smart · Bairro' }).getByRole('button', { name: 'Vincular alunos' }).click()
    await expect(page.getByRole('checkbox', { name: ALUNO.nome })).toHaveCount(0) // já vinculada
    await page.getByLabel('Buscar aluno').fill('caio')
    await page.getByRole('checkbox', { name: 'Caio Novo' }).check()
    await page.getByRole('button', { name: 'Vincular (1)' }).click()
    await expect(page.getByText('1 aluno vinculado.')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole('checkbox', { name: 'Caio Novo' })).toHaveCount(0)
    const depois = await perfil(caio)
    expect(depois.principal).toBe(antes.principal)
    expect(depois.ids).toHaveLength(2)
    expect(JSON.stringify(await lerDoc(`mesos/${mesoId}`))).toBe(mesoAntes)
  })

  await test.step('pela academia: mudanças de outro aparelho no meio da gravação', async () => {
    const novo = (id: string, nome: string, extra: Record<string, unknown> = {}) =>
      gravarDoc(`usuarios/${id}`, { papel: 'aluno', nome, email: '', status: 'ativo', presencial: true, ...extra })
    const outras = (n: number) => Array.from({ length: n }, (_, i) => `a-x${i}`)
    await novo('duda', 'Duda Arquiva')
    await novo('edu', 'Edu Limite', { academiaIds: outras(19) })
    await novo('fabi', 'Fabi Repete')
    await novo('gil', 'Gil Fechada')
    await novo('lotado', 'Hugo Lotado', { academiaIds: outras(20) })
    await novo('saiu', 'Ivo Arquivado', { status: 'arquivado' })
    const aluno = (nome: string) => page.getByRole('checkbox', { name: nome })
    await page.getByLabel('Buscar aluno').fill('')
    await expect(aluno('Duda Arquiva')).toBeVisible()
    await expect(aluno('Hugo Lotado')).toHaveCount(0)
    await expect(aluno('Ivo Arquivado')).toHaveCount(0)

    // Segura o commit da transação, muda o servidor como outro aparelho faria e só então deixa passar.
    const vincularCom = async (nome: string, mudar: () => Promise<unknown>) => {
      let mudou = false
      await page.route('**/documents:commit*', async (rota) => {
        if (!mudou) {
          mudou = true
          await mudar()
        }
        await rota.continue()
      })
      await aluno(nome).check()
      await page.getByRole('button', { name: 'Vincular (1)' }).click()
      await expect.poll(() => mudou).toBe(true)
      await expect(page.getByRole('button', { name: 'Voltar' })).toBeEnabled({ timeout: 15_000 })
      await page.unroute('**/documents:commit*')
    }

    await vincularCom('Duda Arquiva', () => atualizarCampos('usuarios/duda', { status: 'arquivado' }))
    await expect(page.getByText('Não vinculou: Duda Arquiva.')).toBeVisible()
    expect((await perfil('duda')).ids).toEqual([])

    await vincularCom('Edu Limite', () => atualizarCampos('usuarios/edu', { academiaIds: outras(20) }))
    await expect(page.getByText('Não vinculou: Edu Limite.')).toBeVisible()
    expect((await perfil('edu')).ids).toEqual(outras(20).sort())
    await expect(aluno('Edu Limite')).toHaveCount(0)

    await vincularCom('Fabi Repete', () => atualizarCampos('usuarios/fabi', { academiaIds: [bairro] }))
    await expect(page.getByText('1 aluno vinculado.')).toBeVisible()
    await expect(page.getByText(/Não vinculou/)).toHaveCount(0)
    expect((await perfil('fabi')).ids).toEqual([bairro])

    await vincularCom('Gil Fechada', () => atualizarCampos(`academias/${bairro}`, { arquivada: true }))
    await expect(page.getByText('Academia arquivada ou removida. Confira a lista.')).toBeVisible()
    await expect(page.getByText('Academia arquivada. Reative para vincular.')).toBeVisible()
    expect((await perfil('gil')).ids).toEqual([])
    await atualizarCampos(`academias/${bairro}`, { arquivada: false })
  })

  await test.step('desvincular a principal mantém a outra', async () => {
    await abrirAcademias()
    await page.getByRole('listitem', { name: 'Smart · Bairro' }).getByRole('button', { name: 'Desvincular' }).click()
    await expect.poll(async () => await perfil(alunoId)).toEqual({ principal: null, ids: ['a-centro'] })
  })
})
