import { expect, test } from '@playwright/test'
import { defaultUpcomingBills, mockAppRoutes, seedAuthenticatedSession } from './helpers'

test.beforeEach(async ({ page }) => {
  await seedAuthenticatedSession(page)
  await mockAppRoutes(page)
})

test('loads the feed only when opened, recovers from failure and shows an empty result', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  let requests = 0
  await page.route('**/notifications/smart', (route) => {
    return ++requests === 1
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: [] })
  })
  await page.goto('/dashboard')
  const bell = page.getByRole('button', { name: 'Bildirimler', exact: true })
  await expect(bell).toBeVisible()
  expect(requests).toBe(0)

  await bell.focus()
  await bell.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Bildirimler' })
  await expect(dialog.getByRole('alert')).toHaveText('Bildirimler yüklenemedi.')
  await dialog.getByRole('button', { name: 'Tekrar dene' }).click()
  await expect(dialog.getByRole('status')).toHaveText('Şu anda bildirim yok.')
  expect(requests).toBe(2)

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(bell).toBeFocused()
})

test('opens the bill from a reminder and keeps a list link for older reminders', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.route('**/notifications/smart', (route) => route.fulfill({ json: [
    {
      id: 'budget-warning', title: 'Bütçe uyarısı', message: 'Market bütçenizin %90’ı kullanıldı.',
      icon: '🟠', priority: 'high', actionUrl: '/budgets',
    },
    {
      id: 'bill-reminder', title: 'Fatura hatırlatıcısı', message: 'Faturanızın vadesi yaklaşıyor.',
      icon: '📅', priority: 'high', actionUrl: '/bills', data: { billId: 'bill-1' },
    },
    {
      id: 'older-bill-reminder', title: 'Eski fatura hatırlatıcısı', message: 'Faturalarınızı inceleyin.',
      icon: '📅', priority: 'high', actionUrl: '/bills',
    },
  ] }))
  let attempts = 0
  await page.route((url) => /^\/(?:api\/)?bills\/bill-1$/.test(url.pathname), (route) => {
    if (++attempts === 1) return route.fulfill({ status: 503, json: {} })
    return route.fulfill({ json: { ...defaultUpcomingBills[0], notes: 'Otomatik ödeme talimatı var.' } })
  })
  await page.goto('/dashboard')
  await page.getByRole('button', { name: 'Bildirimler', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Bildirimler' })
  await expect(dialog.getByRole('listitem')).toHaveCount(3)
  await expect(dialog.getByText('Market bütçenizin %90’ı kullanıldı.')).toBeVisible()
  await expect(dialog.getByRole('link', { name: 'İlgili sayfayı aç · Bütçe uyarısı' }))
    .toHaveAttribute('href', '/dashboard/budgets')
  await expect(dialog.getByRole('link', { name: 'İlgili sayfayı aç · Eski fatura hatırlatıcısı' }))
    .toHaveAttribute('href', '/dashboard/bills')
  await dialog.getByRole('link', { name: 'İlgili sayfayı aç · Fatura hatırlatıcısı', exact: true }).click()
  await expect(page).toHaveURL(/\/dashboard\/bills\/bill-1$/)
  await expect(page.getByRole('region', { name: 'Fatura bilgileri' }).getByRole('alert')).toHaveText('Fatura yüklenemedi.')
  await page.getByRole('button', { name: 'Tekrar dene' }).click()
  await expect(page.getByRole('heading', { name: 'Elektrik Faturasi' })).toBeVisible()
  await expect(page.getByText('Otomatik ödeme talimatı var.')).toBeVisible()
  await expect(dialog).toBeHidden()
})
