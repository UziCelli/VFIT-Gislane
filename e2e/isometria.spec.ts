import { expect, test, devices, type Page } from './semPush'
import { criarAluno, criarCoach, criarMeso, criarRegistro, hojeSaoPaulo, lerDoc, limparEmuladores } from './seed'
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

// Fim automático no treino em foco, com meta curta (5 s).
test.describe('isometria que zera sozinha (chave ligada)', () => {
  test.skip(!LIGADO, 'precisa de VITE_TREINO_2027=1')
  const PRANCHA = NOME, FLEXAO = 'Flexão de Braços Isométrica (meio do movimento)' // corpo é a carga (0,64 de 80 kg = 51,2)
  let n = 0

  async function semear(page: Page, nome: string, semana1?: Record<string, unknown>) {
    await limparEmuladores()
    await criarCoach('Victor', `coach.zero${++n}@teste.com`, 'senha123')
    const email = `bia.zero${n}-${Date.now()}@teste.com`
    const alunoId = await criarAluno('Bia Zero', email, 'senha123', 80)
    const cinco = [5, 5, 5, null, null, null]
    const semanas = { w1: [8, 8, 8], w2: [8, 8, 8] }
    const mesoId = await criarMeso({
      alunoId, nome: 'Meso zero', frequencia: 1, semanas: 2, inicio: new Date(Date.now() - 3 * 3600_000 - 7 * 86_400_000).toISOString().slice(0, 10), pausaS: 5,
      divisao: { t1: [{ slotId: 'iso', nome }] },
      progressao: { principais: semanas, auxiliares: semanas },
      progressaoExercicio: { iso: { w1: cinco, w2: cinco } },
    })
    const antes = new Date(Date.now() - 7 * 86_400_000)
    const anterior = semana1 ?? (nome === PRANCHA ? { cargas: { iso: { s1: 10, s2: 10, s3: 10 } } } : null)
    if (anterior) await criarRegistro(mesoId, alunoId, 1, 1, { ...anterior, inicioEm: antes, realizado: true, realizadoEm: antes })
    await page.addInitScript(() => localStorage.setItem('forca-novidades-pc', '2'))
    await page.goto('/')
    await page.getByLabel('E-mail').fill(email); await page.getByLabel('Senha').fill('senha123')
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await expect(page.getByRole('navigation', { name: 'Menu' })).toBeVisible()
    const url = `/#/treino/${mesoId}/2/1`
    await page.goto(url)
    await page.getByRole('button', { name: 'Iniciar treino' }).click()
    return { url, reg: `registros/${mesoId}_s02_t1` }
  }
  const iniciar = (page: Page, nome: string, s: number) => page.getByRole('button', { name: `Iniciar isometria: ${nome}, S${s} de 3, alvo 5 s` }).click()
  const segundos = (page: Page, nome: string, s: number) => page.getByLabel(`${nome}, S${s}, segundos feitos`)
  const carga = (page: Page, nome: string, s: number) => page.getByLabel(new RegExp(`, S${s}, carga`))
  const ok = (page: Page, nome: string, s: number) => page.getByRole('button', { name: new RegExp(`^S${s} de 3 feita`) })
  const contando = (page: Page, s: number) => page.getByText(`Isometria · S${s} de 3`, { exact: true })
  const valor = async (reg: string, mapa: string, s?: number) => {
    let v = ((await lerDoc(reg)) as any)?.fields?.[mapa]?.mapValue?.fields?.iso
    if (s) v = v?.mapValue?.fields?.[`s${s}`]
    return v === undefined ? undefined : v.booleanValue ?? Number(v.integerValue ?? v.doubleValue)
  }
  const serie = async (reg: string, s: number) => [await valor(reg, 'cargas', s), await valor(reg, 'reps', s), await valor(reg, 'ok', s)]
  // Quantas gravações levaram o OK da série.
  const contar = (page: Page, s: number) => {
    const c = { n: 0 }
    page.on('request', (r) => { if (decodeURIComponent((r.postData() ?? '').replace(/\+/g, ' ')).includes(`"ok.iso.s${s}"`)) c.n++ })
    return c
  }

  // No relógio do aparelho: a contagem só some no prazo (nunca no meio segundo antes) e pausar perto do fim guarda o que falta.
  test('não completa antes do prazo; pausar com menos de 0,5 s não zera', async ({ page }) => {
    const { reg } = await semear(page, PRANCHA)
    const fim = () => page.evaluate(() => Number(JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith('forca-descanso:'))?.[1] ?? '{}').fimEm))
    const gravado = contar(page, 1)
    // Instantes em que a tela mostra 0:00 e em que a vibração do fim (marco 0) é chamada.
    await page.evaluate(() => {
      const w = window as unknown as { __zero: number[]; __vibra: number[] }
      w.__zero = []
      w.__vibra = []
      navigator.vibrate = (v) => { if (Array.isArray(v) && v.length) w.__vibra.push(Date.now()); return true }
      new MutationObserver(() => {
        if (document.querySelector('[data-barra-descanso]')?.textContent?.includes('0:00')) w.__zero.push(Date.now())
      }).observe(document.body, { subtree: true, childList: true, characterData: true })
    })
    const sinais = () => page.evaluate(() => { const w = window as unknown as { __zero: number[]; __vibra: number[] }; return { zero: w.__zero, vibra: w.__vibra } })
    await iniciar(page, PRANCHA, 1)
    await expect.poll(fim).toBeGreaterThan(0)
    const prazo = await fim()
    // Espera dentro da página até faltar 300 ms e pausa.
    await page.evaluate(async (prazo) => {
      while (Date.now() < prazo - 300) await new Promise((r) => setTimeout(r, 10))
      document.querySelector<HTMLButtonElement>('button[aria-label="Pausar isometria S1 de 3"]')?.click()
    }, prazo)
    await page.waitForTimeout(2500)
    expect(await serie(reg, 1)).toEqual([undefined, undefined, undefined])
    await expect(contando(page, 1)).toBeVisible()
    await expect(page.locator('[data-barra-descanso]')).toContainText('0:01') // faltam 0,3 s: nunca 0
    expect(await sinais()).toEqual({ zero: [], vibra: [] })
    // Continuar: falta o que faltava; a contagem só some no prazo ou depois.
    const sumiu = await page.evaluate(async () => {
      document.querySelector<HTMLButtonElement>('button[aria-label="Continuar isometria S1 de 3"]')!.click()
      const salvo = () => JSON.parse(Object.entries(localStorage).find(([k]) => k.startsWith('forca-descanso:'))?.[1] ?? '{}')
      while (!salvo().fimEm || !String(salvo().slot).startsWith('iso:')) await new Promise((r) => setTimeout(r, 5))
      const prazo = salvo().fimEm, falta = prazo - Date.now()
      while (String(salvo().slot).startsWith('iso:')) await new Promise((r) => setTimeout(r, 5))
      return { falta, prazo, antes: prazo - Date.now() }
    })
    const { zero, vibra } = await sinais()
    expect(vibra).toHaveLength(1)
    for (const t of [...vibra, ...zero]) expect(t).toBeGreaterThanOrEqual(sumiu.prazo)
    expect(sumiu.falta).toBeGreaterThan(100)
    expect(sumiu.antes).toBeLessThanOrEqual(0)
    await expect.poll(() => serie(reg, 1)).toEqual([10, 5, true])
    await page.waitForTimeout(1000)
    expect(gravado.n).toBe(1)
  })

  test('corpo automático, extra 0 em cinza: zera e grava o corpo', async ({ page }) => {
    const { reg } = await semear(page, FLEXAO, { cargas: { iso: { s1: 51.2, s2: 51.2, s3: 51.2 } }, pc: { iso: 51.2 } })
    await expect(carga(page, FLEXAO, 1)).toHaveAttribute('placeholder', '0')
    await iniciar(page, FLEXAO, 1)
    await expect.poll(() => serie(reg, 1), { timeout: 20_000 }).toEqual([51.2, 5, true])
    await expect.poll(() => valor(reg, 'pc')).toBe(51.2)
    await expect(carga(page, FLEXAO, 1)).toHaveValue('0')
  })

  test('corpo automático + extra: grava o peso do corpo e o extra continua o mesmo na tela', async ({ page }) => {
    const { reg } = await semear(page, FLEXAO)
    await iniciar(page, FLEXAO, 1)
    await carga(page, FLEXAO, 1).fill('10')
    await expect.poll(() => serie(reg, 1), { timeout: 20_000 }).toEqual([61.2, 5, true])
    await expect.poll(() => valor(reg, 'pc')).toBe(51.2)
    await expect(carga(page, FLEXAO, 1)).toHaveValue('10')
  })

  test('pausar, Pular, recarregar vencida, offline e "Confere?"', async ({ page, context }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 320, height: 568 })
    const { url, reg } = await semear(page, PRANCHA)
    const s1 = contar(page, 1), s2 = contar(page, 2)
    const barra = page.locator('[data-barra-descanso]')

    // Pausa guarda o tempo: esperar mais que o restante não conta.
    await iniciar(page, PRANCHA, 1)
    await page.waitForTimeout(1500)
    await page.getByRole('button', { name: 'Pausar isometria S1 de 3' }).click()
    await page.waitForTimeout(6000)
    await expect(contando(page, 1)).toBeVisible()
    expect(await serie(reg, 1)).toEqual([undefined, undefined, undefined])
    await page.getByRole('button', { name: 'Continuar isometria S1 de 3' }).click()
    await expect.poll(() => serie(reg, 1), { timeout: 20_000 }).toEqual([10, 5, true])
    await expect(page.locator('[data-serie-ativa]')).toContainText('Série 2 de 3')

    // Pular o descanso e começar outro antes de a barra sair: o fim natural do novo não rola a página.
    await expect(barra).toBeVisible()
    await page.evaluate(async () => {
      const botao = (re: RegExp) => [...document.querySelectorAll('button')].find((b) => re.test(b.getAttribute('aria-label') ?? b.textContent ?? ''))!
      botao(/^Pular$/).click()
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      botao(/^Descansar 5 s$/).click()
    })
    await page.waitForTimeout(800)
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(barra).toHaveCount(0, { timeout: 15_000 })
    await page.waitForTimeout(800)
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    expect(s1.n).toBe(1)

    // Pular antes da meta: nem segundos nem OK.
    await iniciar(page, PRANCHA, 2)
    await page.getByRole('button', { name: 'Pular isometria S2 de 3' }).click()
    await page.waitForTimeout(7000)
    expect(await serie(reg, 2)).toEqual([undefined, undefined, undefined])

    // Recarregar com a contagem já vencida: não marca.
    await iniciar(page, PRANCHA, 2)
    await page.goto('about:blank')
    await page.waitForTimeout(8000)
    await page.goto(url)
    await expect(ok(page, PRANCHA, 2)).toBeVisible()
    await page.waitForTimeout(1500)
    await expect(ok(page, PRANCHA, 2)).toHaveAttribute('aria-pressed', 'false')
    expect(await serie(reg, 2)).toEqual([undefined, undefined, undefined])

    // Cumprir offline: uma gravação só ao reconectar; desfazer mantém os segundos.
    const depois = contar(page, 2)
    await context.setOffline(true)
    await iniciar(page, PRANCHA, 2)
    await expect(segundos(page, PRANCHA, 2)).toHaveValue('5', { timeout: 20_000 })
    await expect(ok(page, PRANCHA, 2)).toHaveAttribute('aria-pressed', 'true')
    await context.setOffline(false)
    await expect.poll(() => serie(reg, 2), { timeout: 20_000 }).toEqual([10, 5, true])
    await page.waitForTimeout(2000)
    expect(depois.n).toBe(1)
    await ok(page, PRANCHA, 2).click()
    await expect.poll(() => serie(reg, 2)).toEqual([10, 5, undefined]) // desfazer apaga o OK
    await expect(segundos(page, PRANCHA, 2)).toHaveValue('5')
    await expect(segundos(page, PRANCHA, 2)).toBeEnabled()
    expect(s2.n).toBeGreaterThan(0)

    // "Confere?" na carga ao zerar: só os segundos, sem OK e sem descanso.
    await expect(barra).toHaveCount(0, { timeout: 15_000 })
    await iniciar(page, PRANCHA, 3)
    await carga(page, PRANCHA, 3).fill('400')
    await expect.poll(() => valor(reg, 'reps', 3), { timeout: 20_000 }).toBe(5)
    await expect(page.getByRole('button', { name: 'Está certo' })).toBeVisible()
    await page.waitForTimeout(1000)
    expect(await serie(reg, 3)).toEqual([undefined, 5, undefined])
    await expect(ok(page, PRANCHA, 3)).toHaveAttribute('aria-pressed', 'false')
    await expect(barra).toHaveCount(0)
  })
})
