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

test('confirms and retries marking a bill paid, then refreshes the bill list', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await seedAuthenticatedSession(page)
  await mockAppRoutes(page)
  let bill = { ...defaultUpcomingBills[0] }
  let attempts = 0
  let finishPayment!: () => void
  const pendingPayment = new Promise<void>((resolve) => { finishPayment = resolve })

  await page.route((url) => /^\/(?:api\/)?bills\/bill-1$/.test(url.pathname),
    (route) => route.fulfill({ json: bill }))
  await page.route('**/bills/bill-1/mark-paid', async (route) => {
    expect(route.request().method()).toBe('PATCH')
    if (++attempts === 1) return route.fulfill({ status: 503, json: {} })
    await pendingPayment
    bill = { ...bill, isPaid: true }
    return route.fulfill({ json: bill })
  })
  await page.route(/\/bills\?page=1$/, (route) => route.fulfill({ json: {
    data: [bill],
    meta: { page: 1, totalPages: 1 },
  } }))

  await page.goto('/dashboard/bills')
  const listItem = page.getByRole('region', { name: 'Fatura listesi' }).getByRole('listitem')
  await expect(listItem).toContainText('Ödenmemiş')
  await listItem.getByRole('link', { name: bill.name }).click()

  const details = page.getByRole('region', { name: 'Fatura bilgileri' })
  const open = details.getByRole('button', { name: 'Ödendi olarak işaretle' })
  await open.click()
  await details.getByRole('button', { name: 'Vazgeç' }).click()
  expect(attempts).toBe(0)

  await open.click()
  const confirm = details.getByRole('button', { name: 'Ödemeyi kaydet' })
  await confirm.click()
  await expect(details.getByRole('alert')).toHaveText('Ödeme durumu kaydedilemedi. Tekrar deneyin.')
  await expect(details).toContainText('Ödenmemiş')

  await confirm.click()
  try {
    await expect(details.getByRole('button', { name: 'Kaydediliyor…' })).toBeDisabled()
    await expect.poll(() => attempts).toBe(2)
  } finally {
    finishPayment()
  }
  await expect(details.getByRole('status')).toHaveText('Fatura ödendi olarak işaretlendi.')
  await expect(open).toHaveCount(0)

  await page.getByRole('link', { name: 'Faturalara dön' }).click()
  await expect(listItem).toContainText('Ödendi')
})

test('creates a scheduled bill from the web form and keeps inputs after a failed save', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await seedAuthenticatedSession(page)
  await mockAppRoutes(page)
  const newBill = {
    ...defaultUpcomingBills[0], id: 'new-electricity', name: 'Yeni elektrik',
    amount: 125.5, currency: 'EUR', dueDate: '2027-01-31', frequency: 'monthly',
  }
  const requests: unknown[] = []
  const keys: (string | undefined)[] = []
  await page.route((url) => /^\/(?:api\/)?bills$/.test(url.pathname), async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    requests.push(route.request().postDataJSON())
    keys.push(route.request().headers()['idempotency-key'])
    return requests.length === 1
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ status: 201, json: newBill })
  })
  await page.route((url) => /^\/(?:api\/)?bills\/new-electricity$/.test(url.pathname),
    (route) => route.fulfill({ json: newBill }))
  await page.route(/\/bills\?page=1$/, (route) => route.fulfill({ json: {
    data: [], meta: { page: 1, totalPages: 0 },
  } }))

  await page.goto('/dashboard/bills')
  await page.getByRole('link', { name: 'Fatura ekle' }).click()
  const form = page.getByRole('form', { name: 'Yeni fatura' })
  await form.getByLabel('Fatura adı').fill('  Yeni elektrik  ')
  await form.getByLabel('Tutar').fill('125,555')
  await form.getByLabel('Para birimi').selectOption('EUR')
  await form.getByLabel('Son ödeme tarihi').fill('2027-01-31')
  await form.getByLabel('Tekrar sıklığı').selectOption('monthly')
  const save = form.getByRole('button', { name: 'Faturayı kaydet' })
  await save.click()
  await expect(form.getByRole('alert')).toContainText('en fazla iki ondalıklı')
  expect(requests).toHaveLength(0)

  await form.getByLabel('Tutar').fill('125,50')
  await save.click()
  await expect(form.getByRole('alert')).toContainText('Fatura kaydı doğrulanamadı.')
  await expect(form.getByLabel('Tutar')).toHaveValue('125,50')
  await expect(form.getByLabel('Tekrar sıklığı')).toHaveValue('monthly')

  await save.click()
  await expect(page).toHaveURL(/\/dashboard\/bills\/new-electricity$/)
  await expect(page.getByRole('heading', { name: newBill.name })).toBeVisible()
  expect(requests).toHaveLength(2)
  expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/)
  expect(keys[1]).toBe(keys[0])
  expect(requests[1]).toEqual({
    name: newBill.name, amount: 125.5, currency: 'EUR', dueDate: '2027-01-31',
    frequency: 'monthly', categoryId: 'utilities', categoryLabel: 'Faturalar',
  })
})

test('edits a bill on mobile and retries only changed fields', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await seedAuthenticatedSession(page)
  await mockAppRoutes(page)
  let bill = {
    ...defaultUpcomingBills[0],
    amount: 160.125,
    currency: 'EUR',
    dueDate: '2027-02-28T00:00:00.000Z',
    frequency: 'monthly',
    categoryId: 'custom-utilities',
    categoryLabel: 'Ev faturaları',
  }
  const requests: unknown[] = []
  await page.route((url) => /^\/(?:api\/)?bills\/bill-1$/.test(url.pathname), async (route) => {
    if (route.request().method() === 'PATCH') {
      const changes = route.request().postDataJSON()
      requests.push(changes)
      if (requests.length === 1) return route.fulfill({ status: 503, json: {} })
      bill = { ...bill, ...changes }
    }
    return route.fulfill({ json: bill })
  })

  await page.goto('/dashboard/bills/bill-1')
  await page.getByRole('link', { name: 'Faturayı düzenle' }).click()
  const form = page.getByRole('form', { name: 'Faturayı düzenle' })
  await expect(form.getByLabel('Fatura adı')).toHaveValue(bill.name)
  await expect(form.getByLabel('Tutar')).toHaveValue('160.125')
  await expect(form.getByLabel('Para birimi')).toHaveValue('EUR')
  await expect(form.getByLabel('Son ödeme tarihi')).toHaveValue('2027-02-28')
  await expect(form.getByLabel('Tekrar sıklığı')).toHaveValue('monthly')
  await expect(form.getByLabel('Kategori')).toHaveValue('custom-utilities')

  await form.getByRole('button', { name: 'Faturayı kaydet' }).click()
  await expect(page).toHaveURL(/\/dashboard\/bills\/bill-1$/)
  expect(requests).toHaveLength(0)
  await page.getByRole('link', { name: 'Faturayı düzenle' }).click()

  const name = form.getByLabel('Fatura adı')
  await name.fill('Güncel elektrik faturası')
  await form.getByRole('button', { name: 'Faturayı kaydet' }).click()
  await expect(form.getByRole('alert')).toHaveText('Değişiklikler kaydedilemedi. Tekrar deneyin.')
  await expect(name).toHaveValue('Güncel elektrik faturası')
  await form.getByRole('button', { name: 'Faturayı kaydet' }).click()
  await expect(page).toHaveURL(/\/dashboard\/bills\/bill-1$/)
  await expect(page.getByRole('heading', { name: 'Güncel elektrik faturası' })).toBeVisible()
  await expect(page.getByText('Ev faturaları')).toBeVisible()
  expect(requests).toEqual([
    { name: 'Güncel elektrik faturası' },
    { name: 'Güncel elektrik faturası' },
  ])
})
