import { test, expect } from '@playwright/test'
import { trackUnexpectedConsoleErrors } from './console'
import { mockAppRoutes, seedAuthenticatedSession } from './helpers'

let consoleMonitor: ReturnType<typeof trackUnexpectedConsoleErrors>

async function waitForBankConnectionsPage(page: any) {
  await expect(page.getByRole('heading', { name: /Banka Bağlantıları/i })).toBeVisible({
    timeout: 30000,
  })
  await expect(page.getByRole('button', { name: /Banka Ekle/i })).toBeVisible()
}

test.beforeEach(async ({ page }, testInfo) => {
  const ignoredPatterns: (string | RegExp)[] = []

  if (/successful pdf upload|retries an unverified PDF save/.test(testInfo.title)) {
    ignoredPatterns.push(/status of 503 \(Service Unavailable\)/)
  }

  consoleMonitor = trackUnexpectedConsoleErrors(page, { ignoredPatterns })
})

test.afterEach(async () => {
  await consoleMonitor.assertClean()
})

test.describe('Export Feature', () => {
  test.beforeEach(async ({ page }) => {
    await seedAuthenticatedSession(page)
    await mockAppRoutes(page)
    await page.goto('/dashboard/transactions')
  })

  test('shows export button', async ({ page }) => {
    await expect(page.getByTestId('export-button')).toBeVisible()
  })

  test('opens export menu', async ({ page }) => {
    await page.getByTestId('export-button').click()

    await expect(page.getByTestId('export-csv')).toBeVisible()
    await expect(page.getByTestId('export-json')).toBeVisible()
  })

  test('downloads CSV file', async ({ page }) => {
    await page.getByTestId('export-button').click()

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-csv').click(),
    ])

    expect(download.suggestedFilename()).toMatch(/\.csv$/)
  })

  test('downloads JSON file', async ({ page }) => {
    await page.getByTestId('export-button').click()

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-json').click(),
    ])

    expect(download.suggestedFilename()).toMatch(/\.json$/)
  })
})

test.describe('Bank Connections', () => {
  test.beforeEach(async ({ page }) => {
    await seedAuthenticatedSession(page)
    await mockAppRoutes(page)
    await page.goto('/bank-connections')
    await waitForBankConnectionsPage(page)
  })

  test('renders existing bank connections', async ({ page }) => {
    await expect(page.getByText('Akbank')).toBeVisible()
    await expect(page.getByText('Ana Hesap')).toBeVisible()
    await expect(page.getByText('Bağlı')).toBeVisible()
  })

  test('starts the bank consent flow and completes callback', async ({ page }) => {
    await page.getByRole('button', { name: /Banka Ekle/i }).click()
    await page.selectOption('select', 'garanti')
    await page.fill('input[placeholder="Ana Hesap"]', 'Yedek Hesap')
    await page.getByRole('button', { name: /İzin Akışını Başlat/i }).click()

    await expect(page.getByRole('heading', { name: 'Garanti BBVA' }).first()).toBeVisible()
    await expect(page.getByText('Yedek Hesap')).toBeVisible()
  })
})

test.describe('PDF Upload Review', () => {
  test.use({ timezoneId: 'America/Los_Angeles' })

  test.beforeEach(async ({ page }) => {
    await seedAuthenticatedSession(page)
    await mockAppRoutes(page)
    await page.goto('/dashboard/upload')
  })

  test('shows import review after a successful pdf upload', async ({ page }) => {
    await page.setInputFiles('#pdf-file-input', [
      {
        name: 'mart-ekstre.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4 test file'),
      },
      {
        name: 'nisan-ekstre.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4 second test file'),
      },
    ])

    await page.getByTestId('pdf-upload-submit').click()

    await expect(page.getByTestId('pdf-import-workbench')).toBeVisible()
    await expect(page.getByRole('heading', { name: /Birden fazla PDF'i tek akista duzenle ve kaydet/i })).toBeVisible()
    const queue = page.getByRole('region', { name: 'Dosya kuyruğu' })
    await expect(queue.getByRole('button', { name: /mart-ekstre\.pdf/i })).toBeVisible()
    await expect(queue.getByRole('button', { name: /nisan-ekstre\.pdf/i })).toBeVisible()
    await expect(page.getByText('Hata').first()).toBeVisible()
    await page.getByRole('button', { name: /Sadece dusuk guven/i }).click()
    await expect(page.getByText('Istanbulkart Yukleme').first()).toBeVisible()
    await expect(page.getByText('Incele').first()).toBeVisible()
    await expect(page.getByText('Parser guveni inceleme gerektiriyor')).toBeVisible()
    await expect(page.getByText('Akilli kategori hamleleri')).toBeVisible()
    const priorityReview = page.getByRole('region', { name: 'Öncelikli inceleme' })
    const transitRow = priorityReview.getByRole('listitem').filter({ hasText: 'Istanbulkart Yukleme' })
    await expect(transitRow).toContainText('mart-ekstre.pdf')
    await expect(transitRow).toContainText('Incele')
    await queue.getByRole('button', { name: /nisan-ekstre\.pdf/i }).click()
    await expect(page.getByText('Bu dosya parser tarafinda hata verdi.')).toBeVisible()
    await transitRow.getByRole('button', { name: /Satıra git/ }).press('Enter')
    await expect(queue.getByRole('button', { name: /mart-ekstre\.pdf/i, pressed: true })).toBeVisible()
    const destination = page.getByRole('heading', { name: 'Istanbulkart Yukleme' })
    await expect(destination).toBeFocused()
    await expect(destination).toBeInViewport()
    await page.getByTestId('pdf-import-confirm').click()

    await expect(page.getByTestId('pdf-import-review')).toBeVisible()
    await expect(page.getByText('Toplu import review hazir')).toBeVisible()
    await expect(page.getByText('Dosya bazli kalite sinyali')).toBeVisible()
    await expect(page.getByRole('heading', { name: /PDF ar[şs]ivi \(4\)/i })).toBeVisible()
  })

  test('retries an unverified PDF save with the original edits', async ({ page }) => {
    const requests: Array<{
      fileHash: string
      transactions: Array<{ description: string; date: string; type: string; categoryId: string; amount: number }>
    }> = []
    await page.route('**/uploads/pdf/preview', (route) => route.fulfill({
      json: {
        success: true,
        confirmationMode: 'atomic-v1',
        fileHash: 'atomic-test-hash',
        totalParsed: 1,
        lowConfidenceCount: 0,
        errors: [],
        transactions: [{
          id: 'statement-row',
          date: '2026-10-02',
          description: 'Test işlemi',
          amount: 75,
          currency: 'TRY',
          type: 'expense',
          categoryId: 'market',
          categoryLabel: 'Market',
          confidence: 95,
          tags: [],
        }],
      },
    }))
    await page.route('**/uploads/pdf/confirm/atomic', (route) => {
      requests.push(route.request().postDataJSON())
      return requests.length === 1
        ? route.fulfill({ status: 503, json: { message: 'Save status unknown' } })
        : route.fulfill({
            json: {
              success: false,
              duplicate: true,
              totalParsed: 1,
              totalSaved: 0,
              lowConfidenceCount: 0,
              errors: [],
              transactions: [],
            },
          })
    })

    await page.setInputFiles('#pdf-file-input', {
      name: 'ekstre.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 test file'),
    })
    await page.getByTestId('pdf-upload-submit').click()
    const workbench = page.getByTestId('pdf-import-workbench')
    const description = workbench.getByRole('textbox', { name: 'Aciklama' })
    await description.fill('Düzeltilmiş açıklama')
    const date = workbench.getByLabel('Tarih')
    const category = workbench.getByRole('combobox', { name: 'Kategori' })
    await date.fill('')
    await workbench.getByRole('combobox', { name: 'Tip' }).selectOption('income')
    const confirm = workbench.getByTestId('pdf-import-confirm')
    await expect(confirm).toHaveAccessibleName('Düzeltmeleri aç')
    await expect(workbench.getByText('0 satır kayda hazır · 1 satır düzeltme bekliyor')).toBeVisible()
    await confirm.press('Enter')
    await expect(date).toHaveAttribute('aria-invalid', 'true')
    await expect(date).toBeFocused()
    await expect(date).toBeInViewport()
    await expect(date).toHaveAccessibleDescription('Geçerli bir işlem tarihi girin.')
    await expect(category).toHaveValue('')
    await expect(workbench.getByText(/Kaydetmeden önce işaretli tarih/)).toBeVisible()
    expect(requests).toHaveLength(0)

    await expect(workbench.getByRole('button', { name: 'Düzeltme bekleyenler (1)' })).toHaveAttribute('aria-pressed', 'true')
    const queuedFile = workbench.getByRole('button', { name: /1 satır düzeltme bekliyor/ })
    await expect(queuedFile).toContainText('1 tarih · 1 kategori')
    const amount = workbench.getByRole('textbox', { name: 'Tutar' })
    await amount.fill('')
    await expect(queuedFile).toContainText('1 tarih · 1 tutar · 1 kategori')
    await date.fill('2026-10-03')
    await confirm.press('Enter')
    await expect(amount).toBeFocused()
    await expect(amount).toHaveAccessibleDescription(/Geçerli bir tutar girin/)
    expect(requests).toHaveLength(0)
    await amount.fill('1.234,56')
    await expect(amount).toHaveValue('1.234,56')
    await confirm.press('Enter')
    await expect(category).toBeFocused()
    await expect(category).toHaveAccessibleDescription('İşlem türüne uygun bir kategori seçin.')
    await category.selectOption('salary')
    await expect(queuedFile).toHaveCount(0)
    await expect(workbench.getByText('3 Eki 2026 · Gelir')).toBeVisible()
    await expect(confirm).toHaveAccessibleName('İçe aktarmayı onayla')
    await expect(workbench.getByText('1 dosya · 1 satır kayda hazır')).toBeVisible()
    await confirm.press('Enter')

    await expect(workbench.getByText(/Kayıt sonucu doğrulanamadı/)).toBeVisible()
    await expect(description).toBeDisabled()
    await expect(description).toHaveValue('Düzeltilmiş açıklama')
    await workbench.getByRole('button', { name: 'Başarısız dosyaları yeniden dene' }).click()

    await expect(workbench).toHaveCount(0)
    await expect(page.getByText('Bu PDF daha önce kaydedilmiş. Bu denemede yeni satır eklenmedi.')).toBeVisible()
    expect(requests).toHaveLength(2)
    expect(requests[0].fileHash).toBe('atomic-test-hash')
    expect(requests[0].transactions[0]).toMatchObject({
      description: 'Düzeltilmiş açıklama', date: '2026-10-03', type: 'income', categoryId: 'salary', amount: 1234.56,
    })
    expect(requests[1]).toEqual(requests[0])
  })
})

test.describe('Subscription Center', () => {
  test.beforeEach(async ({ page }) => {
    await seedAuthenticatedSession(page)
    await mockAppRoutes(page)
    await page.goto('/dashboard/subscriptions')
  })

  test('renders subscription summary, can dismiss, and can add a detected subscription', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Abonelikleri tek merkezde yonet/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Tespit edilen tekrarli odemeler/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Kayitli abonelikler/i })).toBeVisible()
    await expect(page.getByText('Spotify')).toBeVisible()
    await expect(page.getByText('Adobe CC')).toBeVisible()

    await page.getByRole('button', { name: /Goz ardi et/i }).first().click()

    await expect(page.getByText('Tekrarli odeme onerisi reddedildi.')).toBeVisible()
    await expect(page.getByText('Spotify')).not.toBeVisible()
    await expect(page.getByText('Adobe CC')).toBeVisible()

    await page.getByRole('button', { name: 'Onayla' }).first().click()

    await expect(page.getByText('Abonelik onaylandi ve listeye eklendi.')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Onayla$/ })).toHaveCount(0)
    await expect(page.getByText('Aktif abonelik')).toBeVisible()
    await expect(page.getByRole('button', { name: /Pasife al/i }).first()).toBeVisible()
  })
})
