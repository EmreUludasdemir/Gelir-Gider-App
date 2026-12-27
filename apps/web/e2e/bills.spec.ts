import { expect, test } from '@playwright/test'
import { defaultUpcomingBills, mockAppRoutes, seedAuthenticatedSession } from './helpers'

test('filters and pages through bills, and retries a failed load on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await seedAuthenticatedSession(page)
  await mockAppRoutes(page)

  const [electricity, internet] = defaultUpcomingBills
  let firstRequest = true
  await page.route(/\/bills\?/, (route) => {
    const query = new URL(route.request().url()).searchParams
    const pageNumber = Number(query.get('page'))
    if (firstRequest) {
      firstRequest = false
      return route.fulfill({ status: 503, json: {} })
    }

    const status = query.get('isPaid')
    const data = status === 'false' ? [] : pageNumber === 2 ? [internet] : [
      status === 'true' ? { ...electricity, isPaid: true, currency: 'EUR' } : electricity,
    ]
    return route.fulfill({ json: {
      data,
      meta: { page: pageNumber, totalPages: status === null ? 2 : data.length },
    } })
  })

  await page.goto('/dashboard/bills')
  const list = page.getByRole('region', { name: 'Fatura listesi' })
  await expect(list.getByRole('alert')).toHaveText('Faturalar yüklenemedi.')
  await list.getByRole('button', { name: 'Tekrar dene' }).click()
  await expect(list.getByRole('heading', { name: electricity.name })).toBeVisible()
  await expect(list.getByRole('listitem')).toContainText('Son ödeme')

  await list.getByRole('button', { name: 'Sonraki' }).click()
  await expect(list.getByRole('heading', { name: internet.name })).toBeVisible()
  await expect(list.getByRole('button', { name: 'Sonraki' })).toBeDisabled()

  const filter = page.getByRole('combobox', { name: 'Ödeme durumu' })
  await filter.selectOption('true')
  await expect(list.getByRole('listitem')).toContainText('Ödendi')
  await expect(list.getByRole('listitem')).toContainText('€')
  await filter.selectOption('false')
  await expect(list.getByRole('status')).toHaveText('Bu görünümde fatura yok.')
})

test('offers a path back to the list when a bill no longer exists', async ({ page }) => {
  await seedAuthenticatedSession(page)
  await mockAppRoutes(page)
  await page.route((url) => /^\/(?:api\/)?bills\/bill-1$/.test(url.pathname), (route) => route.fulfill({ status: 404, json: {} }))
  await page.route(/\/bills\?page=1$/, (route) => route.fulfill({ json: {
    data: defaultUpcomingBills,
    meta: { page: 1, totalPages: 1 },
  } }))

  await page.goto('/dashboard/bills')
  const list = page.getByRole('region', { name: 'Fatura listesi' })
  await list.getByRole('link', { name: defaultUpcomingBills[0].name }).click()
  await expect(page.getByRole('region', { name: 'Fatura bilgileri' }).getByRole('alert')).toHaveText('Fatura bulunamadı.')
  await page.getByRole('link', { name: 'Faturalara dön' }).click()
  await expect(page).toHaveURL(/\/dashboard\/bills$/)
})
