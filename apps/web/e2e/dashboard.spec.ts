import { test, expect, type Page } from '@playwright/test'
import { trackUnexpectedConsoleErrors } from './console'
import { defaultBudgetStatus, defaultTransactions, mockAppRoutes, seedAuthenticatedSession } from './helpers'

async function selectPdfTransactions(page: Page) {
  await page.getByLabel('Tum PDF islemlerini sec').check()
}

test('retries a failed transaction request with the same active filters', async ({ page }) => {
  const consoleMonitor = trackUnexpectedConsoleErrors(page, { ignoredPatterns: ['status of 503'] })
  await seedAuthenticatedSession(page)
  await mockAppRoutes(page)
  let requests = 0
  let releaseResponse!: () => void
  const responseGate = new Promise<void>((resolve) => { releaseResponse = resolve })
  await page.route((url) => url.pathname.endsWith('/transactions') &&
    url.searchParams.get('type') === 'expense' &&
    url.searchParams.get('search') === 'Kira', async (route) => {
    requests += 1
    if (requests === 1) {
      await route.fulfill({ status: 503, json: { message: 'Service unavailable' } })
      return
    }
    await responseGate
    await route.fallback()
  })

  await page.goto('/dashboard/transactions?type=expense')
  const filters = page.getByRole('region', { name: 'Filtrele' })
  const search = page.locator('#transactions-search-input')
  await search.fill('Kira')
  const results = page.getByRole('region', { name: 'İşlemler', exact: true })
  await expect(results.getByRole('alert')).toHaveText('İşlemler yüklenemedi.')

  try {
    const retry = results.getByRole('button', { name: 'Tekrar Dene' })
    await retry.press('Enter')
    await expect.poll(() => requests).toBe(2)
    await expect(retry).toBeDisabled()
    await expect(results.getByRole('status')).toHaveText('İşlemler yeniden yükleniyor…')
    await expect(search).toHaveValue('Kira')
    await expect(filters.getByRole('combobox', { name: 'Tür' })).toHaveValue('expense')
    await expect(page).toHaveURL(/\?type=expense$/)
  } finally {
    releaseResponse()
  }
  await expect(results.getByRole('alert')).toHaveCount(0)
  await expect(page.getByTitle('Kira Odemesi', { exact: true })).toBeVisible()
  await expect(page.getByTitle('Migros Market')).toHaveCount(0)
  await consoleMonitor.assertClean()
})

test('loads and retries budget and subscription sections independently', async ({ page }) => {
  const consoleMonitor = trackUnexpectedConsoleErrors(page, { ignoredPatterns: ['status of 503'] })
  await seedAuthenticatedSession(page)
  await mockAppRoutes(page)
  let releaseInitialBudget!: () => void
  let releaseBudgetRetry!: () => void
  const initialBudget = new Promise<void>((resolve) => { releaseInitialBudget = resolve })
  const budgetRetry = new Promise<void>((resolve) => { releaseBudgetRetry = resolve })
  let budgetRequests = 0
  let subscriptionRequests = 0
  await page.route('**/budgets/status', async (route) => {
    budgetRequests += 1
    if (budgetRequests === 1) {
      await initialBudget
      await route.fulfill({ status: 503, json: { message: 'Service unavailable' } })
      return
    }
    await budgetRetry
    await route.fallback()
  })
  await page.route('**/subscriptions/summary', async (route) => {
    subscriptionRequests += 1
    if (subscriptionRequests === 1) {
      await route.fulfill({ status: 503, json: { message: 'Service unavailable' } })
      return
    }
    await route.fallback()
  })

  await page.goto('/dashboard')
  const overview = page.getByRole('region', { name: 'Aylık özet' })
  const indicators = page.getByRole('region', { name: 'Diğer göstergeler' })
  const budgets = page.getByRole('region', { name: 'Bütçe durumu' })
  const subscriptions = page.getByRole('region', { name: 'Abonelikler' })
  const retryBudget = budgets.getByRole('button', { name: 'Tekrar Dene' })
  const retrySubscriptions = subscriptions.getByRole('button', { name: 'Tekrar Dene' })

  try {
    await expect(overview).toBeVisible()
    await expect(budgets.getByRole('status')).toHaveText('Veriler yükleniyor…')
    await expect(indicators.getByText('Yükleniyor…', { exact: true })).toHaveCount(2)
    await expect(subscriptions.getByRole('alert')).toHaveText('Abonelik özeti yüklenemedi.')
    releaseInitialBudget()

    await expect(budgets.getByRole('alert')).toHaveText('Bütçe durumu yüklenemedi.')
    await expect(indicators.getByText('Hesaplanamadı', { exact: true })).toHaveCount(2)
    await expect(indicators.getByText('—', { exact: true })).toHaveCount(2)
    await retryBudget.press('Enter')
    await expect(retryBudget).toBeDisabled()
    await expect(budgets.getByRole('status')).toHaveText('Veriler yükleniyor…')
    await expect(overview).toBeVisible()
    await expect(retrySubscriptions).toBeEnabled()
    expect(subscriptionRequests).toBe(1)
  } finally {
    releaseInitialBudget()
    releaseBudgetRetry()
  }

  await expect(budgets.getByRole('link', { name: 'Yönet' })).toBeVisible()
  await expect(budgets.getByRole('alert')).toHaveCount(0)
  await expect(indicators.getByText('Hesaplanamadı', { exact: true })).toHaveCount(1)
  await retrySubscriptions.press('Enter')
  await expect(subscriptions.getByText('Total Monthly')).toBeVisible()
  await expect(subscriptions.getByRole('alert')).toHaveCount(0)
  await expect(indicators.getByText('Hesaplanamadı', { exact: true })).toHaveCount(0)
  await expect(indicators.getByText('—', { exact: true })).toHaveCount(0)
  await expect(page).toHaveURL(/\/dashboard$/)
  await consoleMonitor.assertClean()
})

test.describe('Dashboard', () => {
  let consoleMonitor: ReturnType<typeof trackUnexpectedConsoleErrors>

  test.beforeEach(async ({ page }) => {
    consoleMonitor = trackUnexpectedConsoleErrors(page)
    await seedAuthenticatedSession(page)
    await mockAppRoutes(page)
  })

  test.afterEach(async () => {
    await consoleMonitor.assertClean()
  })

  test('renders dashboard 2.0 components', async ({ page }) => {
    await page.goto('/dashboard')

    const summary = page.getByRole('region', { name: 'Aylık özet' })
    await expect(summary.getByText('Net bakiye', { exact: true })).toBeVisible({ timeout: 20000 })
    await expect(summary.getByText('Gelir', { exact: true })).toBeVisible()
    await expect(summary.getByText('Gider', { exact: true })).toBeVisible()
    const indicators = page.getByRole('region', { name: 'Diğer göstergeler' })
    for (const name of ['Tasarruf oranı', 'Bütçe kullanımı', 'Düzenli gider payı', 'Yaklaşan ödemeler', 'Bütçe uyarıları']) {
      await expect(indicators.getByText(name, { exact: true })).toBeVisible()
    }

    // Check Sections
    await expect(page.getByRole('heading', { name: 'Bütçe durumu' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Abonelikler' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Smart Insights' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Quick Actions' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Recent Activity' })).toBeVisible()

    // Check Quick Actions
    await expect(page.getByText('Import PDF')).toBeVisible()
    await expect(page.getByText('Transactions', { exact: true })).toBeVisible()
    await expect(page.getByText('Budgets', { exact: true })).toBeVisible()
    
    // Legacy assertions that were valid for transactions list
    await expect(page.getByTitle('Mart Maasi')).toBeVisible()
    await expect(page.getByTitle('Migros Market')).toBeVisible()
  })

  test('shows zero percentages when all three ratios can be calculated', async ({ page }) => {
    await mockAppRoutes(page, {
      transactions: [
        defaultTransactions[0],
        { ...defaultTransactions[1], amount: -defaultTransactions[0].amount },
      ],
      budgets: [{
        ...defaultBudgetStatus[1],
        spent: 0,
        remaining: defaultBudgetStatus[1].limitAmount,
        percentage: 0,
      }],
      subscriptions: [],
    })
    await page.goto('/dashboard')

    const indicators = page.getByRole('region', { name: 'Diğer göstergeler' })
    await expect(indicators.getByText('%0,0', { exact: true })).toHaveCount(3)
    await expect(indicators.getByText('Hesaplanamadı', { exact: true })).toHaveCount(0)
  })

  test('classifies zero-limit budgets by spending without displaying a percentage', async ({ page }) => {
    const [rent, market] = defaultBudgetStatus
    await page.setViewportSize({ width: 320, height: 720 })
    await mockAppRoutes(page, {
      budgets: [
        { ...rent, id: 'zero-idle', categoryId: 'coffee', categoryLabel: 'Kahve', limitAmount: 0, spent: 0, remaining: 0, percentage: 0, status: 'ok' },
        { ...rent, limitAmount: 0, remaining: 0, percentage: 100, status: 'over' },
        { ...market, spent: 4500, remaining: 500, percentage: 90, status: 'warning' },
      ],
    })
    await page.goto('/dashboard')

    const pressure = page.getByRole('region', { name: 'Bütçe durumu' })
    for (const status of ['Güvenli', 'Takipte', 'Limit aşıldı']) {
      await expect(pressure.getByText(status, { exact: true }).locator('..')).toContainText('1')
    }
    const overLimit = pressure.getByText('Kira', { exact: true }).locator('../../..')
    await expect(overLimit).toContainText('Sıfır limit aşıldı')
    await expect(overLimit).toContainText('₺25.000,00 / ₺0,00')
    await expect(pressure.getByText('%90', { exact: true })).toBeVisible()
    await expect(pressure).not.toContainText(/Infinity|NaN/)
    await expect(pressure.getByText('Kahve', { exact: true })).toHaveCount(0)

    const indicators = page.getByRole('region', { name: 'Diğer göstergeler' })
    const alerts = indicators.getByText('Bütçe uyarıları', { exact: true }).locator('../..')
    await expect(alerts.getByText('2', { exact: true })).toBeVisible()
    expect(await pressure.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  })

  test('explains when recurring costs have no expenses to compare with', async ({ page }) => {
    await mockAppRoutes(page, { transactions: [defaultTransactions[0]] })
    await page.goto('/dashboard')

    const indicators = page.getByRole('region', { name: 'Diğer göstergeler' })
    await expect(indicators.getByText('Hesaplanamadı', { exact: true })).toHaveCount(1)
    await expect(indicators.getByText('Bu ay gider kaydı yok')).toBeVisible()
    await expect(indicators.getByText('%100,0', { exact: true })).toBeVisible()
  })

  test('keeps the signed monthly totals readable at 320 pixels', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 })
    await mockAppRoutes(page, {
      transactions: [{ ...defaultTransactions[1], amount: -1234567890.12 }],
      budgets: [],
    })
    await page.goto('/dashboard')

    const summary = page.getByRole('region', { name: 'Aylık özet' })
    await expect(summary.locator('dt')).toHaveText(['Net bakiye', 'Gelir', 'Gider'])
    await expect(summary.locator('dd')).toHaveText(['-₺1.234.567.890,12', '₺0,00', '₺1.234.567.890,12'])
    await expect(summary.getByText('Gider', { exact: true })).toBeInViewport()
    expect(await summary.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
    await expect(page.getByText('Net bakiye', { exact: true })).toHaveCount(1)
    const indicators = page.getByRole('region', { name: 'Diğer göstergeler' })
    await expect(indicators.getByText('Hesaplanamadı', { exact: true })).toHaveCount(2)
    await expect(indicators.getByText('Bu ay gelir kaydı yok')).toBeVisible()
    await expect(indicators.getByText('Aylık bütçe limiti yok')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Bütçe durumu' }).getByText('Henüz bütçe oluşturulmadı.')).toBeVisible()
    expect(await indicators.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true)
  })

  test('submits a manual transaction from transactions page', async ({ page }) => {
    await page.goto('/dashboard/transactions')

    await page.getByTestId('add-transaction-toggle').click()
    await page.fill('input[name="description"]', 'E2E Kahve Harcamasi')
    await page.fill('input[name="amount"]', '245')
    await page.selectOption('select[name="type"]', 'expense')
    await page.fill('input[name="date"]', '2026-03-07')
    await page.locator('form button[type="submit"]').click()

    await expect(page.getByText(/İşlem başarıyla eklendi!/i)).toBeVisible()
    await expect(page.getByTitle('E2E Kahve Harcamasi')).toBeVisible()
  })

  for (const width of [1280, 390]) {
    test(`opens the manual form from the dashboard at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 })
      await page.goto('/dashboard')

      const entry = page.getByRole('link', { name: /^(İşlem Ekle|Add Transaction)$/i })
      await expect(entry).toHaveCount(1)
      await entry.click()
      await expect(page).toHaveURL(/\/dashboard\/transactions\?new=1$/)
      const form = page.locator('#manual-transaction-panel')
      const toggle = page.getByTestId('add-transaction-toggle')
      await expect(form).toBeFocused()
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await expect(entry).toHaveCount(0)

      await page.keyboard.press('Escape')
      await expect(page).toHaveURL(/\/dashboard\/transactions$/)
      await expect(form).toHaveCount(0)
      await expect(toggle).toBeFocused()
      await page.keyboard.press('n')
      await expect(form).toBeFocused()
      await page.goBack()
      await expect(page).toHaveURL(/\/dashboard$/)
    })
  }

  test('applies quick expense filter', async ({ page }) => {
    await page.goto('/dashboard/transactions')

    const filteredResponse = page.waitForResponse((response) => {
      const url = new URL(response.url())
      return url.pathname.endsWith('/transactions') && url.searchParams.get('type') === 'expense'
    })

    const preset = page.getByRole('button', { name: /T[üu]m Giderler/i })
    await preset.click()
    await filteredResponse
    await expect(preset).toHaveAttribute('aria-pressed', 'true')
    await expect(page).toHaveURL(/\?type=expense$/)

    await expect(page.getByTitle('Kira Odemesi', { exact: true })).toBeVisible()
    await expect(page.getByTitle('Migros Market')).toBeVisible()
    await expect(page.getByTitle('Mart Maasi')).toHaveCount(0)
  })

  test('clears all filters directly from empty search results', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/dashboard/transactions?type=expense')
    const search = page.locator('#transactions-search-input')
    await search.fill('no-matching-merchant')
    const results = page.getByRole('region', { name: 'İşlemler', exact: true })
    await expect(results.getByRole('heading', { name: 'Filtrelere uyan işlem bulunamadı' })).toBeVisible()
    await results.getByRole('button', { name: 'Filtreleri Temizle' }).press('Enter')
    await expect(page).toHaveURL(/\/dashboard\/transactions$/)
    await expect(search).toHaveValue('')
    await expect(search).toBeFocused()
    await expect(page.getByRole('region', { name: 'Filtrele' }).getByRole('combobox', { name: 'Tür' })).toHaveValue('')
    await expect(page.getByText('Toplam 4 işlem', { exact: true })).toBeVisible()
    await expect(page.getByText('Mart Maasi', { exact: true }).filter({ visible: true })).toBeVisible()
  })

  test('offers PDF upload when the transaction history is empty', async ({ page }) => {
    await mockAppRoutes(page, { transactions: [] })
    await page.goto('/dashboard/transactions')
    const results = page.getByRole('region', { name: 'İşlemler', exact: true })
    await expect(results.getByRole('heading', { name: 'Henüz işlem yok' })).toBeVisible()
    await expect(results.getByRole('link', { name: 'PDF Yükle' })).toHaveAttribute('href', '/dashboard/upload')
    await expect(results.getByRole('button', { name: 'Filtreleri Temizle' })).toHaveCount(0)
  })

  test('syncs the transaction type link with the filters and browser history', async ({ page }) => {
    await page.goto('/dashboard/transactions?type=income&new=1')
    const type = page.getByRole('region', { name: 'Filtrele' }).getByRole('combobox', { name: 'Tür' })
    await expect(type).toHaveValue('income')
    await expect(page.getByTitle('Mart Maasi')).toBeVisible()
    await expect(page.getByTitle('Migros Market')).toHaveCount(0)

    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\?type=income$/)
    await type.selectOption('expense')
    await expect(page).toHaveURL(/\?type=expense$/)
    await expect(page.getByTitle('Migros Market')).toBeVisible()
    await expect(page.getByTitle('Mart Maasi')).toHaveCount(0)
    await page.reload()
    await expect(type).toHaveValue('expense')

    await page.getByRole('button', { name: 'Göster', exact: true }).click()
    await page.getByRole('button', { name: 'Filtreleri Temizle' }).click()
    await expect(page).toHaveURL(/\/dashboard\/transactions$/)
    await expect(type).toHaveValue('')
    await expect(page.getByTitle('Mart Maasi')).toBeVisible()
    await expect(page.getByTitle('Migros Market')).toBeVisible()
    await page.goBack()
    await expect(type).toHaveValue('expense')
    await page.goBack()
    await expect(type).toHaveValue('income')

    await page.goto('/dashboard/transactions?type=unknown')
    await expect(type).toHaveValue('')
    await expect(page.getByTitle('Mart Maasi')).toBeVisible()
    await expect(page.getByTitle('Migros Market')).toBeVisible()
  })

  test('suggests similar transaction clusters and applies a category to the whole cluster', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Cluster suggestion smoke is covered on desktop layout.')
    await page.goto('/dashboard/transactions')

    await expect(page.getByTestId('similar-cluster-panel')).toBeVisible()
    await page.getByTestId('similar-cluster-apply-kira-odemesi-expense').click()

    await expect(page.getByText(/2 benzer islem .* kategorisine alindi/i)).toBeVisible()

    const similarRow = page.locator('tr', { has: page.getByTitle('Kira Odemesi 2026', { exact: true }) })
    await expect(similarRow.locator('td').nth(3)).toContainText('Kira')
    await expect(page.getByTestId('similar-cluster-panel')).toHaveCount(0)
  })

  test('bulk categorizes selected pdf transactions', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Bulk transaction smoke is covered on desktop layout.')
    await page.goto('/dashboard/transactions')

    await selectPdfTransactions(page)
    await expect(page.getByTestId('bulk-categorize-button')).toBeVisible()

    await page.getByTestId('bulk-categorize-button').click()
    await page.getByTestId('bulk-category-option-transport').click()

    await expect(page.getByText(/1 islem .* kategorisine tasindi/i)).toBeVisible()
    const updatedRow = page.locator('tr', { has: page.getByTitle('Kira Odemesi', { exact: true }) })
    await expect(updatedRow.getByText(/Ulasim|Ulaşım/)).toBeVisible()
  })

  test('bulk categorizes similar merchant transactions when requested', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Bulk transaction smoke is covered on desktop layout.')
    await page.goto('/dashboard/transactions')

    await selectPdfTransactions(page)
    await page.getByTestId('bulk-categorize-button').click()
    await page.getByTestId('bulk-apply-similar-toggle').check()
    await page.getByTestId('bulk-category-option-transport').click()

    await expect(page.getByText(/2 islem .* kategorisine tasindi/i)).toBeVisible()

    const selectedRow = page.locator('tr', { has: page.getByTitle('Kira Odemesi', { exact: true }) })
    const similarRow = page.locator('tr', { has: page.getByTitle('Kira Odemesi 2026', { exact: true }) })

    await expect(selectedRow.getByText(/Ulasim|Ulaşım/)).toBeVisible()
    await expect(similarRow.getByText(/Ulasim|Ulaşım/)).toBeVisible()
  })

  test('bulk updates selected pdf transaction type', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Bulk transaction smoke is covered on desktop layout.')
    await page.goto('/dashboard/transactions')

    await selectPdfTransactions(page)
    await page.getByTestId('bulk-type-button').click()
    await page.getByTestId('bulk-type-option-income').click()

    await expect(page.getByText(/1 islem gelir tipine tasindi/i)).toBeVisible()
    const updatedRow = page.locator('tr', { has: page.getByTitle('Kira Odemesi', { exact: true }) })
    await expect(updatedRow.getByText('Gelir')).toBeVisible()
  })

  test('bulk applies tags to selected pdf transactions', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Bulk transaction smoke is covered on desktop layout.')
    await page.goto('/dashboard/transactions')

    await selectPdfTransactions(page)
    await page.getByTestId('bulk-tags-button').click()
    await page.getByTestId('bulk-tags-input').fill('denetim, mart')
    await page.getByTestId('bulk-tags-apply-button').click()

    await expect(page.getByText(/1 islem guncellendi/i)).toBeVisible()
    const updatedRow = page.locator('tr', { has: page.getByTitle('Kira Odemesi', { exact: true }) })
    await expect(updatedRow.getByText('#denetim')).toBeVisible()
    await expect(updatedRow.getByText('#mart')).toBeVisible()
  })
})
