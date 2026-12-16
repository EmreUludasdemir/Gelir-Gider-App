import { expect, test } from '@playwright/test'
import { defaultBudgetStatus, mockAppRoutes, seedAuthenticatedSession } from './helpers'

const [rent, market] = defaultBudgetStatus
const spentWithZeroLimit = { ...rent, limitAmount: 0, remaining: 0, percentage: 100, status: 'over' }
const idleZeroLimit = {
  ...market,
  categoryLabel: 'Kahve',
  categoryId: 'coffee',
  id: 'budget-coffee',
  limitAmount: 0,
  alertThreshold: 0,
  spent: 0,
  remaining: 0,
  percentage: 0,
  status: 'warning',
}

test.beforeEach(async ({ page }) => {
  await seedAuthenticatedSession(page)
})

test('shows the amount over a zero budget and filters zero-limit rows by spending', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await mockAppRoutes(page, { budgets: [spentWithZeroLimit, idleZeroLimit, market] })
  await page.goto('/dashboard/budgets')

  const rentCard = page.getByRole('article', { name: 'Kira' })
  const coffeeCard = page.getByRole('article', { name: 'Kahve' })
  const marketCard = page.getByRole('article', { name: 'Market' })
  await expect(rentCard.getByText('Sıfır limit aşıldı.')).toBeVisible()
  await expect(rentCard.getByText('Limit aşımı', { exact: true }).locator('..')).toContainText('25.000,00')
  await expect(rentCard.getByRole('progressbar')).toHaveCount(0)
  await expect(rentCard).not.toContainText('%')
  await expect(coffeeCard.getByText('Sıfır limit, harcama yok.')).toBeVisible()
  await expect(coffeeCard.getByRole('progressbar')).toHaveCount(0)
  await expect(marketCard.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '70')

  const notifications = page.getByRole('region', { name: 'Bildirimler' })
  await expect(notifications).toContainText(/Kira .*25\.000,00/)
  await expect(notifications).not.toContainText('Kahve')
  await page.getByRole('button', { name: 'Asildi', exact: true }).click()
  await expect(rentCard).toBeVisible()
  await expect(coffeeCard).toHaveCount(0)
  await expect(marketCard).toHaveCount(0)
  await page.getByRole('button', { name: 'Guvenli', exact: true }).click()
  await expect(coffeeCard).toBeVisible()
  await expect(rentCard).toHaveCount(0)
})

test('explains why total usage is unavailable when the total limit is zero', async ({ page }) => {
  await mockAppRoutes(page, { budgets: [spentWithZeroLimit, idleZeroLimit] })
  await page.goto('/dashboard/budgets')

  await expect(page.getByText('Toplam limit sıfır', { exact: true })).toBeVisible()
  await expect(page.getByText('Toplam limit aşımı', { exact: true }).locator('..')).toContainText('25.000,00')
  await expect(page.getByRole('progressbar')).toHaveCount(0)
})
