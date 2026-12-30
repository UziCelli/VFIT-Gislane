import { expect, test, devices } from '@playwright/test'
import { criarAluno, criarCoach, criarMeso, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'
const COACH = {nome:'Victor',email:'coach.iso@teste.com',senha:'senha123'}
const ALUNO = {nome:'Bia Iso',email:'aluno.iso@teste.com',senha:'senha123'}
const NOME = 'Prancha Frontal Isométrica (cotovelos)'
test.use({...devices['Pixel 7']})
const LIGADO = process.env.VITE_TREINO_2027 === '1'

test('isometria: 3×30 s, cronômetro por série, segundos persistem offline e coach vê tensão separada do volume', async ({page,browser,context}) => {
  test.setTimeout(90_000)
  await limparEmuladores()
  await criarCoach(COACH.nome,COACH.email,COACH.senha)
  const alunoId = await criarAluno(ALUNO.nome,ALUNO.email,ALUNO.senha,80)
  const mesoId = await criarMeso({alunoId,nome:'Meso isometria',frequencia:1,semanas:2,inicio:hojeSaoPaulo(),pausaS:60,
    divisao:{t1:[{slotId:'supino',nome:'Supino Reto Barra'},{slotId:'prancha',nome:NOME}]},
    progressao:{principais:{w1:[8,8,8],w2:[8,8,8]},auxiliares:{w1:[8,8,8],w2:[8,8,8]}}})
  await page.goto('/')
  await page.getByLabel('E-mail').fill(ALUNO.email); await page.getByLabel('Senha').fill(ALUNO.senha)
  await page.getByRole('button',{name:'Entrar',exact:true}).click()
  await page.getByRole('navigation',{name:'Menu'}).getByRole('link',{name:'Treino',exact:true}).click()
  await page.getByRole('button',{name:/Treino 1/}).click()
  const iso = page.locator('.rounded-xl.border').filter({hasText:NOME})
  await expect(iso.getByText('30 s',{exact:true})).toHaveCount(3)
  await expect(iso.getByRole('button',{name:`Iniciar isometria: ${NOME}, S1 de 3, alvo 30 s`})).toBeDisabled()
  await page.getByRole('button',{name:'Iniciar treino',exact:true}).click()
  const supino=page.locator('.rounded-xl.border').filter({hasText:'Supino Reto Barra'})
  for(let k=0;k<3;k++) { const kg=supino.locator('input[inputmode="decimal"]').nth(k*2); await kg.fill('10');await kg.blur() }
  // #370: OK por série; o da última recolhe o cartão (nome e status ficam). Abrir mantém valores e OKs; desfazer a S2 volta a pendência.
  for(let k=1;k<=3;k++) {
    await page.waitForTimeout(750) // um toque por vez: a guarda de toque duplo vale para a etapa toda
    await supino.getByRole('button',{name:`S${k} de 3 feita: Supino Reto Barra`}).click()
  }
  if (LIGADO) await expect(supino.getByText('Exercício concluído',{exact:true})).toBeVisible() // no foco o cartão não recolhe
  else {
    await expect(supino.getByText('Exercício concluído · 3/3')).toBeVisible()
    await expect(supino.locator('input')).toHaveCount(0)
    await supino.getByRole('button',{name:'Abrir Supino Reto Barra'}).click()
  }
  await expect(supino.locator('input[inputmode="decimal"]').first()).toHaveValue('10')
  await expect(supino.getByRole('button',{name:'S1 de 3 feita: Supino Reto Barra'})).toHaveAttribute('aria-pressed','true')
  await supino.getByRole('button',{name:'S2 de 3 feita: Supino Reto Barra'}).click()
  await expect(supino.getByText('2 de 3 séries feitas')).toBeVisible()
  await expect(page.getByText('Treino concluído')).toHaveCount(0) // nada conclui o treino sozinho
  if (LIGADO) await page.locator('[data-rodape-etapas]').getByRole('button',{name:/^Próximo:/}).click() // uma etapa por vez
  await iso.getByRole('button',{name:`Iniciar isometria: ${NOME}, S1 de 3, alvo 30 s`}).click()
  // #362: a faixa diz a série ativa e o botão da série vira pausa; o descanso continua com rótulo próprio.
  await expect(page.getByText('Isometria · S1 de 3',{exact:true})).toBeVisible()
  await expect(iso.getByRole('button',{name:`Pausar isometria: ${NOME}, S1 de 3, alvo 30 s`})).toHaveAttribute('aria-pressed','true')
  await expect(page.getByRole('button',{name:'Pular isometria S1 de 3'})).toBeVisible()
  await expect(page.getByRole('button',{name:'Registrar segundos feitos na isometria S1 de 3'})).toBeVisible()
  await expect(iso.getByRole('button',{name:'Descansar 60 s'})).toContainText(LIGADO ? 'Descansar 60 s' : 'Descanso')
  // Zerar: no treino em foco, na hora certa, grava a meta e o OK; com a chave desligada não grava nada.
  await expect(page.getByText('Isometria · S1 de 3',{exact:true})).toHaveCount(0,{timeout:35_000})
  const s1 = LIGADO ? '30' : ''
  await expect(iso.getByLabel(`${NOME}, S1, segundos feitos`)).toHaveValue(s1)
  if (LIGADO) await expect(iso.getByRole('status').filter({hasText:'Série feita'})).toBeVisible()
  // Registrar: para e grava só os segundos feitos (≈3 s de 30), na S2; o toque duplo não grava de novo.
  await iso.getByRole('button',{name:`Iniciar isometria: ${NOME}, S2 de 3, alvo 30 s`}).click()
  await page.waitForTimeout(3_000)
  await page.getByRole('button',{name:'Registrar segundos feitos na isometria S2 de 3'}).dblclick()
  await expect(page.getByText('Isometria · S2 de 3',{exact:true})).toHaveCount(0)
  await expect(iso.getByLabel(`${NOME}, S2, segundos feitos`)).toHaveValue(/^[2-5]$/)
  await expect(iso.getByLabel(`${NOME}, S1, segundos feitos`)).toHaveValue(s1)
  // #370: Registrar já é o OK da S2 (sem segundo OK); a S1 segue pendente.
  await expect(iso.getByRole('button',{name:`S2 de 3 feita: ${NOME}`})).toHaveAttribute('aria-pressed','true')
  await expect(iso.getByRole('button',{name:`S1 de 3 feita: ${NOME}`})).toHaveAttribute('aria-pressed',String(LIGADO))
  await expect(iso.getByText(`${LIGADO ? 2 : 1} de 3 séries feitas`)).toBeVisible()
  // Série feita fica bloqueada no treino em foco: para corrigir, desfazer.
  if (LIGADO) for (const k of [1,2]) {
    await expect(iso.getByLabel(`${NOME}, S${k}, segundos feitos`)).toBeDisabled()
    await iso.getByRole('button',{name:`S${k} de 3 feita: ${NOME}`}).click()
  }
  for(let k=0;k<3;k++) { const kg=iso.locator('input[inputmode="decimal"]').nth(k*2);await kg.fill('5');await kg.blur() }
  await context.setOffline(true)
  for(const [k,s] of [25,30,35].entries()) {
    const campo = iso.getByLabel(`${NOME}, S${k+1}, segundos feitos`)
    await campo.fill(String(s));await campo.blur()
  }
  await expect(page.getByRole('status').filter({hasText:'Tempo sob tensão: 90 s'})).toBeVisible()
  await page.setViewportSize({width:360,height:800})
  await iso.screenshot({path:test.info().outputPath('isometria-360.png'),animations:'disabled'})
  await context.setOffline(false)
  const regId=`${mesoId}_s01_t1`
  await expect.poll(async()=> {
    const d=await lerDoc(`registros/${regId}`) as any
    return Number(d?.fields?.reps?.mapValue?.fields?.prancha?.mapValue?.fields?.s3?.integerValue)
  }).toBe(35)
  const ctx=await browser.newContext(); const pc=await ctx.newPage()
  await pc.goto('/');await pc.getByLabel('E-mail').fill(COACH.email);await pc.getByLabel('Senha').fill(COACH.senha)
  await pc.getByRole('button',{name:'Entrar',exact:true}).click()
  await expect(pc.getByRole('heading',{name:/^Início/})).toBeVisible()
  await pc.goto(`/#/meso/${mesoId}/semana/1`)
  const linha=pc.locator(`li[data-exercicio="${NOME}"]`).first()
  await expect(linha.getByText('30→25 s',{exact:true})).toBeVisible()
  await expect(linha.locator('[data-metrica="tempoSobTensao"]')).toHaveText('90 s')
  await expect(linha.locator('[data-metrica="volume"]')).toHaveCount(0) // isometria: segundos, sem volume em kg
  const dinamico=pc.locator('li[data-exercicio="Supino Reto Barra"]').first()
  await expect(dinamico.locator('[data-metrica="volume"]')).toHaveText('240')
  await ctx.close()
})
