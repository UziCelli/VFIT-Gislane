// O build de e2e leva o VITE_PUSH_URL real: nenhum pedido (/convite, /avisar-coach, /agendar…) sai para o Worker.
import { test as base, type BrowserContext } from '@playwright/test'
export * from '@playwright/test'

const bloquear = (c: BrowserContext) => c.route(/^https:\/\/[^/]*vfit-descanso[^/]*\.workers\.dev\//, (r) => r.abort())

export const test = base.extend<object, { semPush: void }>({
  semPush: [async ({ browser }, use) => {
    const novo = browser.newContext.bind(browser)
    browser.newContext = async (opcoes) => {
      const c = await novo(opcoes)
      await bloquear(c)
      return c
    }
    await use()
    browser.newContext = novo
  }, { scope: 'worker', auto: true }],
})
