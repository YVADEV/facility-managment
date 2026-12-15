import { expect, test } from '@playwright/test'

async function login(page: import('@playwright/test').Page) {
  await page.goto('/login')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.getByRole('button', { name: 'Autentificare' }).click()
  await expect(page.getByRole('heading', { name: /Bun venit, Ana/ })).toBeVisible()
}

test.describe('desktop', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(info.project.name === 'mobile', 'Desktop navigation')
    await login(page)
  })

  test('dashboard shows calculated portfolio figures', async ({ page }) => {
    await expect(page.getByText('Venit net operațional')).toBeVisible()
    await expect(page.getByText('Apartamente ocupate')).toBeVisible()
    await expect(page.getByRole('button', { name: /Apartament 01/ })).toBeVisible()
  })

  test('filters one apartment and adds an expense', async ({ page }) => {
    await page.getByRole('button', { name: 'Toate apartamentele' }).click()
    await page.getByRole('listbox').getByRole('button', { name: 'Apartament 03' }).click()
    await page.getByRole('button', { name: 'Adaugă', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Adaugă cheltuială' }).click()
    await page.getByLabel('Sumă').fill('125')
    await page.getByRole('button', { name: 'Salvează' }).click()
    await expect(page.getByText('Cheltuiala a fost salvată.')).toBeVisible()
  })

  test('calendar opens the current month', async ({ page }) => {
    await page.getByRole('link', { name: 'Calendar', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Calendar' })).toBeVisible()
    await expect(page.getByText('2026').first()).toBeVisible()
    await expect(page.getByText('Total facturi luna aceasta')).toBeVisible()
  })

  test('creates a property and a maintenance ticket', async ({ page }) => {
    await page.getByRole('link', { name: 'Apartamente' }).click()
    await page.getByRole('button', { name: 'Apartament nou' }).click()
    await page.getByRole('textbox', { name: 'Nume', exact: true }).fill('Apartament test')
    await page.getByRole('textbox', { name: 'Adresă', exact: true }).fill('Str. Test 1')
    await page.getByRole('button', { name: 'Continuă' }).click()
    await page.getByRole('button', { name: 'Salvează' }).click()
    await expect(page.getByRole('heading', { name: 'Apartament test' })).toBeVisible()
    await page.getByRole('link', { name: 'Mentenanță' }).click()
    await page.getByRole('button', { name: 'Intervenție nouă' }).click()
    await page.getByLabel('Titlu').fill('Verificare centrală')
    await page.getByRole('button', { name: 'Salvează' }).click()
    await expect(page.getByText('Verificare centrală').first()).toBeVisible()
  })

  test('a new account cannot see the demo organization', async ({ page }) => {
    await page.getByRole('button', { name: 'Ieșire' }).click()
    await page.goto('/register')
    const email = `izolat-${Date.now()}@exemplu.ro`
    await page.getByLabel('Prenume').fill('Nou')
    await page.getByRole('textbox', { name: 'Nume', exact: true }).fill('Utilizator')
    await page.getByLabel('Email').fill(email)
    await page.getByLabel('Parolă').fill('ParolaNoua123')
    await page.getByLabel('Organizație').fill('Alt portofoliu')
    await page.getByRole('button', { name: 'Creează cont' }).click()
    await expect(page.getByRole('heading', { name: /Bun venit, Nou/ })).toBeVisible()
    await page.goto('/app/properties')
    await expect(page.getByText('Nu ai apartamente în acest filtru.')).toBeVisible()
    await expect(page.getByText('Apartament 01')).toHaveCount(0)
  })
})

test('mobile layout does not overflow', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', 'Mobile viewport')
  await login(page)
  const home = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(home).toBeLessThanOrEqual(1)
  await page.getByRole('link', { name: 'Calendar' }).click()
  const calendar = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(calendar).toBeLessThanOrEqual(1)
})
