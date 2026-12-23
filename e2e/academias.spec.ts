import { expect, test } from '@playwright/test'
import { atualizarCampos, criarAluno, criarCoach, gravarDoc, lerDoc, limparEmuladores, listarDocs } from './seed'

// #530: vínculos de academia pela ficha do aluno e pelo cadastro. Dados sintéticos, tela de celular.
const COACH = { nome: 'Gislane', email: 'gislane.acad@teste.com', senha: 'senha123' }
const ALUNO = { nome: 'Bia Unidades', email: 'bia.acad@teste.com', senha: 'senha123' }

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'pt-BR' })

type Doc = any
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
  // Cadastro antigo: só academiaId.
  await atualizarCampos(`usuarios/${alunoId}`, { academiaId: 'a-centro' })

  await page.goto('/')
  await page.getByLabel('E-mail').fill(COACH.email)
  await page.getByLabel('Senha').fill(COACH.senha)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()

  const abrirAcademias = async () => {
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
    await page.getByRole('button', { name: 'Criar', exact: true }).click()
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

  await test.step('desvincular a principal mantém a outra', async () => {
    await abrirAcademias()
    await page.getByRole('listitem', { name: 'Smart · Bairro' }).getByRole('button', { name: 'Desvincular' }).click()
    await expect.poll(async () => await perfil(alunoId)).toEqual({ principal: null, ids: ['a-centro'] })
  })
})
