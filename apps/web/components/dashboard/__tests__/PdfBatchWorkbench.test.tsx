import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { PdfBatchWorkbench } from '../PdfBatchWorkbench'
import { buildUploadBatchResult, confirmPdfImportBatch, previewPdfImportBatch, type UploadPreview } from '@/lib/api'

const statement: UploadPreview = {
  success: true,
  filename: 'ekstre.pdf',
  fileHash: 'same-statement',
  fileSize: 1024,
  totalParsed: 1,
  lowConfidenceCount: 1,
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
    confidence: 65,
    tags: [],
  }],
}

const confirmedStatement = {
  success: true,
  filename: statement.filename,
  totalParsed: 1,
  totalSaved: 1,
  lowConfidenceCount: 1,
  errors: [],
  transactions: [],
}

const previousStatement: UploadPreview = {
  ...statement,
  fileHash: 'previously-imported',
  duplicate: true,
}

function mockPreviews(...previews: UploadPreview[]) {
  const fetchMock = jest.fn()
  for (const preview of previews) {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => preview })
  }
  global.fetch = fetchMock
  return fetchMock
}

const originalFetch = global.fetch

afterEach(() => {
  global.fetch = originalFetch
  localStorage.clear()
})

function fileQueue() {
  return within(screen.getByRole('region', { name: 'Dosya kuyruğu' }))
}

it('ranks batch review signals by their source file when PDFs reuse row IDs', async () => {
  const names = ['ilk.pdf', 'ikinci.pdf', 'ucuncu.pdf']
  mockPreviews(...[95, 72, 40].map((confidence, index) => ({
    ...statement,
    fileHash: `statement-${index}`,
    transactions: [{ ...statement.transactions[0], description: `İşlem ${index + 1}`, confidence }],
  })))
  const batch = await previewPdfImportBatch(names.map((name) => new File(['%PDF-1.4'], name)))
  render(<PdfBatchWorkbench batch={batch} language="tr" onConfirm={jest.fn()} onDiscard={jest.fn()} />)

  const suspiciousCounts = screen.getAllByText('Supheli', { selector: 'p' })
  expect(suspiciousCounts.map((label) => label.nextElementSibling?.textContent)).toEqual(['1', '0'])
  const ranked = within(screen.getByRole('region', { name: 'Öncelikli inceleme' })).getAllByRole('listitem')
  expect(ranked).toHaveLength(2)
  expect(ranked[0]).toHaveTextContent(/İşlem 3.*ucuncu\.pdf.*Supheli/)
  expect(ranked[1]).toHaveTextContent(/İşlem 2.*ikinci\.pdf.*Incele/)

  fireEvent.click(screen.getByRole('button', { name: 'Sadece dusuk guven' }))
  fireEvent.click(within(ranked[0]).getByRole('button', { name: /Satıra git/ }))
  expect(fileQueue().getByRole('button', { name: /ucuncu\.pdf/, pressed: true })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'İşlem 3' })).toHaveFocus()

  fireEvent.click(within(ranked[1]).getByRole('button', { name: /Satıra git/ }))
  expect(fileQueue().getByRole('button', { name: /ikinci\.pdf/, pressed: true })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'İşlem 2' })).toHaveFocus()
})

it('explains both kinds of duplicate and submits only the first copy', async () => {
  const filenames = ['ekstre.pdf', 'ekstre-kopya.pdf', 'eski-ekstre.pdf']
  mockPreviews(statement, statement, previousStatement)
  const batch = await previewPdfImportBatch(filenames.map((name) => new File(['%PDF-1.4'], name)))
  const onConfirm = jest.fn().mockResolvedValue(buildUploadBatchResult([{
    id: statement.fileHash,
    filename: filenames[0],
    result: confirmedStatement,
  }]))

  expect(batch).toMatchObject({
    totalFiles: 3,
    actionableFiles: 1,
    duplicateFiles: 2,
    errorFiles: 0,
    totalParsed: 1,
    totalLowConfidenceCount: 1,
  })
  render(<PdfBatchWorkbench batch={batch} language="tr" onConfirm={onConfirm} onDiscard={jest.fn()} />)

  fireEvent.click(fileQueue().getByRole('button', { name: /eski-ekstre\.pdf/ }))
  expect(screen.getByText('Bu ekstre daha önce içe aktarıldı.')).toBeVisible()
  fireEvent.click(fileQueue().getByRole('button', { name: /ekstre-kopya\.pdf/ }))
  expect(screen.getByText('Bu dosyanın ilk kopyası kuyrukta: ekstre.pdf.')).toBeVisible()
  expect(screen.queryByRole('checkbox', { name: /import anyway/i })).toBeNull()
  expect(screen.getByText('1 dosya · 1 satır kayda hazır')).toBeVisible()

  const confirm = screen.getByTestId('pdf-import-confirm')
  fireEvent.click(confirm)
  await waitFor(() => expect(screen.getByText('Kaydedilebilecek dosya kalmadı.')).toBeVisible())
  expect(onConfirm).toHaveBeenCalledTimes(1)
  expect(onConfirm).toHaveBeenCalledWith([expect.objectContaining({
    filename: filenames[0],
    fileHash: statement.fileHash,
    transactions: statement.transactions,
  })])
})

it('disables confirmation when all files were already imported', async () => {
  mockPreviews(previousStatement)
  const batch = await previewPdfImportBatch([new File(['%PDF-1.4'], 'eski-ekstre.pdf')])
  const onConfirm = jest.fn()

  render(<PdfBatchWorkbench batch={batch} language="en" onConfirm={onConfirm} onDiscard={jest.fn()} />)

  const confirm = screen.getByTestId('pdf-import-confirm')
  expect(confirm).toBeDisabled()
  expect(screen.getByText('This statement has already been imported.')).toBeVisible()
  expect(screen.getByText('There are no files left to save.')).toBeVisible()
  fireEvent.click(confirm)
  expect(onConfirm).not.toHaveBeenCalled()
})


it('preserves edited rows and retries only rejections received before saving', async () => {
  const fetchMock = mockPreviews(
    statement,
    {
      ...statement,
      fileHash: 'rate-limited',
      transactions: [{ ...statement.transactions[0], id: 'second-row' }],
    },
    {
      ...statement,
      fileHash: 'unknown-outcome',
      transactions: [{ ...statement.transactions[0], id: 'third-row' }],
    },
  )
  const batch = await previewPdfImportBatch(
    ['ilk.pdf', 'ikinci.pdf', 'ucuncu.pdf'].map((name) => new File(['%PDF-1.4'], name)),
  )
  fetchMock.mockClear()
  const successResponse = { ok: true, status: 200, json: async () => confirmedStatement }
  fetchMock
    .mockResolvedValueOnce(successResponse)
    .mockResolvedValueOnce({
      ok: false,
      status: 429,
      headers: new Headers(),
      json: async () => ({ message: 'Rate limited' }),
    })
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(successResponse)

  render(<PdfBatchWorkbench batch={batch} language="tr" onConfirm={confirmPdfImportBatch} onDiscard={jest.fn()} />)
  fireEvent.click(fileQueue().getByRole('button', { name: /ikinci\.pdf/ }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Aciklama' }), {
    target: { value: 'Düzeltilmiş açıklama' },
  })

  const confirm = screen.getByTestId('pdf-import-confirm')
  fireEvent.click(confirm)
  expect(screen.getByRole('textbox', { name: 'Aciklama' })).toBeDisabled()
  await waitFor(() => expect(confirm).toHaveTextContent('Başarısız dosyaları yeniden dene'))
  expect(fileQueue().queryByRole('button', { name: /ilk\.pdf/ })).toBeNull()
  expect(screen.getByRole('textbox', { name: 'Aciklama' })).toHaveValue('Düzeltilmiş açıklama')
  expect(screen.getByText('1 dosya · 1 satır yeniden denenecek')).toBeVisible()

  fireEvent.click(confirm)
  await waitFor(() => expect(screen.getByText(/Bu ekstrenin kayıt sonucu doğrulanamadı/)).toBeVisible())
  expect(fileQueue().queryByRole('button', { name: /ikinci\.pdf/ })).toBeNull()
  expect(screen.getByRole('textbox', { name: 'Aciklama' })).toHaveValue('Test işlemi')
  expect(confirm).toBeDisabled()
  expect(fetchMock.mock.calls.map(([, request]) => JSON.parse(request.body).fileHash)).toEqual([
    'same-statement', 'rate-limited', 'unknown-outcome', 'rate-limited',
  ])
  expect(JSON.parse(fetchMock.mock.calls[3][1].body).transactions[0].description).toBe('Düzeltilmiş açıklama')
})

it.each([
  ['the first request rolled back', confirmedStatement],
  ['the first request saved the file', { ...confirmedStatement, success: false, duplicate: true, totalSaved: 0 }],
])('retries the same atomic request when %s', async (_, result) => {
  const fetchMock = mockPreviews({ ...statement, confirmationMode: 'atomic-v1' })
  const batch = await previewPdfImportBatch([new File(['%PDF-1.4'], 'ekstre.pdf')])
  fetchMock.mockClear()
  fetchMock
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce({
      ok: false,
      status: 429,
      headers: new Headers(),
      json: async () => ({ message: 'Rate limited' }),
    })
    .mockResolvedValueOnce({
      ok: false,
      status: 404,
      headers: new Headers(),
      json: async () => ({ message: 'Not found' }),
    })
    .mockResolvedValueOnce({ ok: true, status: 200, json: async () => result })

  render(<PdfBatchWorkbench batch={batch} language="en" onConfirm={confirmPdfImportBatch} onDiscard={jest.fn()} />)
  const confirm = screen.getByTestId('pdf-import-confirm')
  const description = screen.getByRole('textbox', { name: 'Aciklama' })
  fireEvent.change(description, { target: { value: 'Retained correction' } })
  fireEvent.click(confirm)

  await waitFor(() => expect(screen.getByText('The save outcome is unknown. You can safely retry with the same edits.')).toBeVisible())
  expect(description).toHaveValue('Retained correction')
  expect(description).toBeDisabled()

  fireEvent.click(confirm)
  await waitFor(() => expect(confirm).toBeEnabled())
  expect(screen.getByText('The save outcome is unknown. You can safely retry with the same edits.')).toBeVisible()
  expect(description).toBeDisabled()

  fireEvent.click(confirm)
  await waitFor(() => expect(confirm).toBeEnabled())
  expect(screen.getByText('The save outcome is unknown. You can safely retry with the same edits.')).toBeVisible()

  fireEvent.click(confirm)
  await waitFor(() => expect(screen.getByText('There are no files left to save.')).toBeVisible())
  expect(confirm).toBeDisabled()
  expect(fetchMock).toHaveBeenCalledTimes(4)
  for (const [url, request] of fetchMock.mock.calls) {
    expect(url).toMatch(/\/uploads\/pdf\/confirm\/atomic$/)
    expect(request.body).toBe(fetchMock.mock.calls[0][1].body)
    expect(JSON.parse(request.body)).toEqual({
      filename: 'ekstre.pdf',
      fileHash: statement.fileHash,
      fileSize: 8,
      totalParsed: 1,
      transactions: [{ ...statement.transactions[0], description: 'Retained correction' }],
    })
  }
})

it('requires a valid day and a compatible category before submitting corrected rows', async () => {
  const marketRow = { ...statement.transactions[0], description: 'Market ödemesi' }
  mockPreviews({ ...statement, transactions: [marketRow] })
  const batch = await previewPdfImportBatch([new File(['%PDF-1.4'], 'ekstre.pdf')])
  const onConfirm = jest.fn().mockResolvedValue(buildUploadBatchResult([{
    id: statement.fileHash,
    filename: 'ekstre.pdf',
    result: confirmedStatement,
  }]))
  render(<PdfBatchWorkbench batch={batch} language="tr" onConfirm={onConfirm} onDiscard={jest.fn()} />)
  const date = screen.getByLabelText('Tarih')
  const type = screen.getByRole('combobox', { name: 'Tip' })
  const category = screen.getByRole('combobox', { name: 'Kategori' })
  const confirm = screen.getByTestId('pdf-import-confirm')
  fireEvent.change(date, { target: { value: '' } })
  fireEvent.change(type, { target: { value: 'income' } })

  expect(date).toHaveAttribute('aria-invalid', 'true')
  expect(category).toHaveValue('')
  expect(category).toHaveAttribute('aria-invalid', 'true')
  expect(screen.queryByRole('option', { name: 'Market' })).not.toBeInTheDocument()
  fireEvent.click(confirm)
  expect(screen.getByText(/Kaydetmeden önce işaretli tarih/)).toBeVisible()
  expect(onConfirm).not.toHaveBeenCalled()

  fireEvent.change(date, { target: { value: '2026-10-03' } })
  fireEvent.focus(category)
  fireEvent.change(category, { target: { value: 'salary' } })
  expect(screen.getByText('3 Eki 2026 · Gelir')).toBeVisible()
  fireEvent.click(confirm)
  await waitFor(() => expect(screen.getByText('Kaydedilebilecek dosya kalmadı.')).toBeVisible())
  expect(onConfirm).toHaveBeenCalledWith([expect.objectContaining({
    transactions: [expect.objectContaining({
      date: '2026-10-03', type: 'income', categoryId: 'salary', categoryLabel: 'Maaş',
    })],
  })])
})

it.each([
  ['transfer', 'Transfer'],
  ['custom-refund', 'İade'],
])('shows the existing category %s without altering the row', async (categoryId, categoryLabel) => {
  mockPreviews({
    ...statement,
    transactions: [{ ...statement.transactions[0], categoryId, categoryLabel }],
  })
  const batch = await previewPdfImportBatch([new File(['%PDF-1.4'], 'ekstre.pdf')])
  render(<PdfBatchWorkbench batch={batch} language="tr" onConfirm={jest.fn()} onDiscard={jest.fn()} />)
  const category = screen.getByRole('combobox', { name: 'Kategori' })
  expect(category).toHaveDisplayValue(categoryLabel)
  if (categoryId === 'transfer') {
    fireEvent.change(screen.getByRole('combobox', { name: 'Tip' }), { target: { value: 'income' } })
    expect(category).toHaveValue('transfer')
  }
})

it('only offers shared categories when selected rows have different types', async () => {
  mockPreviews({
    ...statement,
    transactions: [
      statement.transactions[0],
      { ...statement.transactions[0], id: 'income-row', description: 'Maaş', type: 'income', categoryId: 'salary', categoryLabel: 'Maaş' },
    ],
  })
  const batch = await previewPdfImportBatch([new File(['%PDF-1.4'], 'ekstre.pdf')])
  render(<PdfBatchWorkbench batch={batch} language="tr" onConfirm={jest.fn()} onDiscard={jest.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Tumunu sec' }))

  const bulkCategory = screen.getByRole('combobox', { name: 'Toplu kategori sec' })
  expect(Array.from((bulkCategory as HTMLSelectElement).options, ({ value }) => value)).toEqual(['', 'transfer'])
  fireEvent.change(bulkCategory, { target: { value: 'transfer' } })
  fireEvent.click(screen.getByRole('button', { name: 'Kategori uygula' }))
  for (const select of screen.getAllByRole('combobox', { name: 'Kategori' })) {
    expect(select).toHaveValue('transfer')
  }
})

it('keeps invalid amount text visible and stops confirmation while it is being corrected', async () => {
  mockPreviews(statement)
  const batch = await previewPdfImportBatch([new File(['%PDF-1.4'], 'ekstre.pdf')])
  const onConfirm = jest.fn()
  render(<PdfBatchWorkbench batch={batch} language="tr" onConfirm={onConfirm} onDiscard={jest.fn()} />)
  const amount = screen.getByRole('textbox', { name: 'Tutar' })

  for (const invalid of ['', '1,', '1.234', '1.23,45', '-12,34', '1e3', '90071992547409,92']) {
    fireEvent.change(amount, { target: { value: invalid } })
    expect(amount).toHaveValue(invalid)
    expect(amount).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('0 satır kayda hazır · 1 satır düzeltme bekliyor')).toBeVisible()
    expect(screen.getByText('Geçersiz tutarlar düzeltilene kadar toplamlara dahil edilmez.')).toBeVisible()
    expect(screen.queryByText(/75,00/)).not.toBeInTheDocument()
    fireEvent.click(screen.getByTestId('pdf-import-confirm'))
    expect(onConfirm).not.toHaveBeenCalled()
  }
})

it.each([
  ['1.234,56', 1234.56],
  ['1,234.56', 1234.56],
  ['1234,5', 1234.5],
  ['0', 0],
])('sends edited amount %s as %s without leaking input text', async (text, expected) => {
  mockPreviews(statement)
  const batch = await previewPdfImportBatch([new File(['%PDF-1.4'], 'ekstre.pdf')])
  const onConfirm = jest.fn().mockResolvedValue(buildUploadBatchResult([{
    id: statement.fileHash,
    filename: 'ekstre.pdf',
    result: confirmedStatement,
  }]))
  render(<PdfBatchWorkbench batch={batch} language="tr" onConfirm={onConfirm} onDiscard={jest.fn()} />)
  const amount = screen.getByRole('textbox', { name: 'Tutar' })
  fireEvent.change(amount, { target: { value: text } })
  expect(amount).not.toHaveAttribute('aria-invalid')
  fireEvent.click(screen.getByTestId('pdf-import-confirm'))
  await waitFor(() => expect(screen.getByText('Kaydedilebilecek dosya kalmadı.')).toBeVisible())
  expect(onConfirm).toHaveBeenCalledWith([expect.objectContaining({
    transactions: [{ ...statement.transactions[0], amount: expected }],
  })])
})

it('filters correction rows across files and keeps a repaired row mounted until focus leaves it', async () => {
  const makeRow = (id: string, description: string, date = '2026-10-02') => ({
    ...statement.transactions[0], id, description, date,
  })
  mockPreviews(
    { ...statement, transactions: [makeRow('clean', 'Hazır işlem')] },
    { ...statement, fileHash: 'second', lowConfidenceCount: 0, transactions: [
      { ...makeRow('date', 'Tarihi eksik işlem', ''), confidence: 95 },
      makeRow('valid', 'Bu satırda düzeltme gerekmiyor'),
    ] },
    { ...statement, fileHash: 'third', transactions: [makeRow('other-date', 'Üçüncü dosya işlemi', '')] },
  )
  const batch = await previewPdfImportBatch(
    ['hazir.pdf', 'ikinci.pdf', 'ucuncu.pdf'].map((name) => new File(['%PDF-1.4'], name)),
  )
  const onConfirm = jest.fn()
  render(<PdfBatchWorkbench batch={batch} language="tr" onConfirm={onConfirm} onDiscard={jest.fn()} />)

  expect(screen.getByText('2 satır kayda hazır · 2 satır düzeltme bekliyor')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Düzeltmeleri aç' })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Düzeltme bekleyenler (2)' }))
  expect(fileQueue().queryByRole('button', { name: /hazir\.pdf/ })).not.toBeInTheDocument()
  const secondFile = fileQueue().getByRole('button', { name: /ikinci\.pdf/ })
  expect(secondFile).toHaveAttribute('aria-pressed', 'true')
  expect(secondFile).toHaveTextContent('1 tarih')
  expect(secondFile).toHaveTextContent('Düzeltme gerekli')
  expect(screen.getAllByLabelText('Tarih')).toHaveLength(1)

  fireEvent.click(fileQueue().getByRole('button', { name: /ucuncu\.pdf/ }))
  fireEvent.click(screen.getByTestId('pdf-import-confirm'))
  expect(secondFile).toHaveAttribute('aria-pressed', 'true')
  expect(onConfirm).not.toHaveBeenCalled()

  const date = screen.getByLabelText('Tarih')
  expect(date).toHaveFocus()
  expect(date).toHaveAccessibleDescription('Geçerli bir işlem tarihi girin.')
  fireEvent.change(date, { target: { value: '2026-10-03' } })
  expect(date).toHaveValue('2026-10-03')
  expect(screen.getByRole('button', { name: 'Düzeltme bekleyenler (1)' })).toBeVisible()
  expect(screen.getByText('3 satır kayda hazır · 1 satır düzeltme bekliyor')).toBeVisible()
  expect(secondFile).not.toHaveTextContent('1 tarih')
  expect(secondFile).toHaveTextContent('Hazır')
  fireEvent.blur(date)
  expect(screen.queryByLabelText('Tarih')).not.toBeInTheDocument()

  fireEvent.click(fileQueue().getByRole('button', { name: /ucuncu\.pdf/ }))
  expect(fileQueue().queryByRole('button', { name: /ikinci\.pdf/ })).not.toBeInTheDocument()
  expect(screen.getByLabelText('Tarih')).toHaveValue('')
  fireEvent.click(screen.getByTestId('pdf-import-confirm'))
  expect(screen.getByLabelText('Tarih')).toHaveFocus()
  expect(onConfirm).not.toHaveBeenCalled()
})
