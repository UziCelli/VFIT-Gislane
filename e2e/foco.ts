import type { Page } from '@playwright/test'

export const LIGADO = process.env.VITE_TREINO_2027 === '1'

// Treino em foco mostra um exercício por vez. Specs que conferem a tela inteira abrem a lista completa
// ("Ver todos" > "Lista completa"), onde ficam os mesmos cartões e o "Concluir treino". Desligado, não faz nada.
export async function listaCompleta(page: Page) {
  if (!LIGADO) return
  await page.getByRole('button', { name: 'Ver todos' }).click()
  await page.getByRole('button', { name: 'Lista completa' }).click()
}
