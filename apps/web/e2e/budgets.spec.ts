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
  await mockAppRoutes(page, { budgets: [spentWithZeroLimit, idleZeroLimit, { ...market, period: 'yearly' }] })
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
  await expect(marketCard.getByText('Yıllık')).toBeVisible()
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

test('retries a first-load failure and shows a confirmed empty budget list', async ({ page }) => {
  await mockAppRoutes(page, { budgets: [] })
  let requests = 0
  let releaseRetry!: () => void
  const retryGate = new Promise<void>((resolve) => { releaseRetry = resolve })
  await page.route('**/budgets/status', async (route) => {
    requests += 1
    if (requests === 1) {
      await route.fulfill({ status: 503, json: { message: 'Service unavailable' } })
      return
    }
    await retryGate
    await route.fallback()
  })

  await page.goto('/dashboard/budgets')
  const error = page.getByRole('region', { name: 'Bütçeler yüklenemedi.' })
  const empty = page.getByText('Henuz butce bulunmuyor')
  try {
    await expect(error.getByRole('alert')).toBeVisible()
    await expect(empty).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Butce Planlama' })).toHaveCount(0)
    const retry = error.getByRole('button', { name: 'Tekrar Dene' })
    await retry.press('Enter')
    await expect(retry).toBeDisabled()
    await expect(error.getByRole('status')).toHaveText('Bütçeler yeniden yükleniyor…')
  } finally {
    releaseRetry()
  }

  await expect(error).toHaveCount(0)
  await expect(empty).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard\/budgets$/)
})

test('keeps cached budget cards and filters when a refresh fails', async ({ page }) => {
  await page.clock.install()
  await mockAppRoutes(page)
  let failRefresh = false
  await page.route('**/budgets/status', async (route) => {
    if (failRefresh) {
      await route.fulfill({ status: 503, json: { message: 'Service unavailable' } })
      return
    }
    await route.fallback()
  })

  await page.goto('/dashboard/budgets')
  const rentCard = page.getByRole('article', { name: 'Kira' })
  const marketCard = page.getByRole('article', { name: 'Market' })
  await expect(rentCard).toBeVisible()
  await page.getByRole('button', { name: 'Dikkat', exact: true }).click()
  await expect(marketCard).toHaveCount(0)

  // Let SWR's deduplication window expire before triggering a reconnect refresh.
  await page.clock.fastForward(3_000)
  failRefresh = true
  const failedRefresh = page.waitForResponse((response) =>
    response.url().endsWith('/budgets/status') && response.status() === 503,
  )
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await failedRefresh
  const error = page.getByRole('region', { name: 'Bütçeler yüklenemedi.' })
  await expect(error.getByText('Son alınan bütçe verileri gösteriliyor.')).toBeVisible()
  await expect(rentCard).toBeVisible()
  failRefresh = false
  await error.getByRole('button', { name: 'Tekrar Dene' }).press('Enter')
  await expect(error).toHaveCount(0)
  await expect(rentCard).toBeVisible()
  await expect(marketCard).toHaveCount(0)
})

test('shows totals by budget period and uses monthly figures on the dashboard', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await mockAppRoutes(page, {
    budgets: [
      { ...rent, period: 'weekly', limitAmount: 400, spent: 100 },
      market,
      { ...rent, id: 'yearly-transport', categoryId: 'transport', categoryLabel: 'Ulaşım', period: 'yearly', limitAmount: 10000, spent: 9000 },
    ],
  })
  await page.goto('/dashboard/budgets')

  for (const [name, limit, spent, remaining, usage] of [
    ['Haftalık', '400,00', '100,00', '300,00', '%25'],
    ['Aylık', '5.000,00', '3.500,00', '1.500,00', '%70'],
    ['Yıllık', '10.000,00', '9.000,00', '1.000,00', '%90'],
  ]) {
    const summary = page.getByRole('article', { name, exact: true })
    const values = summary.locator('dd')
    await expect(values).toHaveText([
      limit + ' ₺',
      spent + ' ₺',
      remaining + ' ₺',
      usage,
    ])
    expect(await summary.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
  }

  await page.goto('/dashboard')
  const indicators = page.getByRole('region', { name: 'Diğer göstergeler' })
  const monthlyUsage = indicators.getByText('Bütçe kullanımı', { exact: true }).locator('../..')
  await expect(monthlyUsage.getByText('%70,0', { exact: true })).toBeVisible()
  await expect(monthlyUsage.getByText('Aylık bütçeler')).toBeVisible()
})
