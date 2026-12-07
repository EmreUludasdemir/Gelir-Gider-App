'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  CheckSquare,
  Filter,
  Layers3,
  PieChart,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Tags,
  Trash2,
  X,
} from 'lucide-react'
import {
  BatchPdfConfirmation,
  isActionablePdfPreview,
  UploadBatchPreview,
  UploadBatchPreviewItem,
  UploadBatchResult,
  UploadBatchResultItem,
  UploadPreviewTransaction,
} from '@/lib/api'
import type { Locale } from '@/lib/i18n'
import { CATEGORIES, getCategoryById } from '@/lib/categories'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { formatCurrency } from '@/lib/utils'

interface PdfBatchWorkbenchProps {
  batch: UploadBatchPreview
  language: Locale
  onConfirm: (payloads: BatchPdfConfirmation[]) => Promise<UploadBatchResult>
  onDiscard: () => void
}

type EditableRow = UploadPreviewTransaction & {
  amountDraft?: { text: string; value: number | null }
}

type EditableItem = Omit<UploadBatchPreviewItem, 'preview'> & {
  preview: Omit<UploadBatchPreviewItem['preview'], 'transactions'> & { transactions: EditableRow[] }
}

type ReviewLevel = 'safe' | 'review' | 'suspicious'

interface RowInsight {
  level: ReviewLevel
  label: 'Guvenli' | 'Incele' | 'Supheli'
  score: number
  reasons: string[]
  merchantKey: string
  suggestedCategoryId?: string
  suggestedCategoryLabel?: string
}

interface CategorySuggestionGroup {
  merchantKey: string
  categoryId: string
  categoryLabel: string
  matchCount: number
  rowIds: string[]
}

const CATEGORY_RULES: Array<{
  matchers: RegExp[]
  categoryId: string
}> = [
  { matchers: [/migros/i, /\ba101\b/i, /\bbim\b/i, /sok market/i, /market/i], categoryId: 'market' },
  { matchers: [/istanbulkart/i, /metro/i, /opet/i, /shell/i, /moov/i, /taksi/i], categoryId: 'transport' },
  { matchers: [/spotify/i, /netflix/i, /icloud/i, /youtube premium/i, /disney/i], categoryId: 'subscription' },
  { matchers: [/yemeksepeti/i, /getir yemek/i, /trendyol yemek/i, /burger king/i, /starbucks/i], categoryId: 'restaurant' },
  { matchers: [/elektrik/i, /internet/i, /su faturasi/i, /dogalgaz/i], categoryId: 'utilities' },
  { matchers: [/kira/i, /rent/i], categoryId: 'rent' },
  { matchers: [/maas/i, /salary/i, /freelance/i, /odemesi/i], categoryId: 'salary' },
]

function normalizeMerchantKey(description: string) {
  return description
    .toLowerCase()
    .replace(/[0-9]/g, ' ')
    .replace(/[^a-zA-Z\u00C0-\u024F\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 2)
    .join(' ')
}

function matchesTransactionType(category: typeof CATEGORIES[number], type: UploadPreviewTransaction['type']) {
  return category.type === type || category.type === 'both'
}

function needsCategory(row: UploadPreviewTransaction) {
  const category = getCategoryById(row.categoryId)
  return !row.categoryId || !row.categoryLabel || (category !== undefined && !matchesTransactionType(category, row.type))
}

function statementCategoryOptions(row: UploadPreviewTransaction) {
  const options: Array<{ value: string; label: string }> = CATEGORIES
    .filter((category) => matchesTransactionType(category, row.type))
    .map((category) => ({ value: category.id, label: category.label }))
  if (!needsCategory(row) && !getCategoryById(row.categoryId)) {
    options.unshift({ value: row.categoryId, label: row.categoryLabel })
  }
  return options
}

function parseAmountDraft(input: string): number | null {
  const text = input.trim()
  let decimal = text

  // Grouping must be accompanied by a decimal separator to avoid interpreting 1.234 as 1234.
  if (/^[0-9]{1,3}(?:\.[0-9]{3})+,[0-9]{1,2}$/.test(text)) {
    decimal = text.replaceAll('.', '').replace(',', '.')
  } else if (/^[0-9]{1,3}(?:,[0-9]{3})+\.[0-9]{1,2}$/.test(text)) {
    decimal = text.replaceAll(',', '')
  } else if (/^[0-9]+(?:[,.][0-9]{1,2})?$/.test(text)) {
    decimal = text.replace(',', '.')
  } else {
    return null
  }

  const [whole, fraction = ''] = decimal.split('.')
  const cents = fraction.padEnd(2, '0')
  const amount = Number(decimal)
  const canonical = `${whole.replace(/^0+(?=[0-9])/, '')}.${cents}`
  return Number.isSafeInteger(Number(whole + cents)) && amount.toFixed(2) === canonical ? amount : null
}

function editedAmount(row: EditableRow): number | null {
  if (row.amountDraft) return row.amountDraft.value
  return Number.isFinite(row.amount) ? row.amount : null
}

function statementDay(date: string): string {
  const day = date.slice(0, 10)
  if (!/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day)) return ''
  const utc = new Date(day)
  return Number.isFinite(utc.getTime()) && utc.toISOString().slice(0, 10) === day ? day : ''
}

const correctionFields = ['date', 'amount', 'category'] as const

function rowCorrections(row: EditableRow) {
  return {
    date: !statementDay(row.date),
    amount: editedAmount(row) === null,
    category: needsCategory(row),
  }
}

function requiresCorrection(row: EditableRow) {
  const corrections = rowCorrections(row)
  return correctionFields.some((field) => corrections[field])
}

function summarizeCorrections(rows: EditableRow[]) {
  const summary = { rows: 0, date: 0, amount: 0, category: 0 }
  for (const row of rows) {
    const corrections = rowCorrections(row)
    let hasCorrection = false
    for (const field of correctionFields) {
      if (!corrections[field]) continue
      summary[field]++
      hasCorrection = true
    }
    if (hasCorrection) summary.rows++
  }
  return summary
}

function getSuggestionForDescription(description: string, type: UploadPreviewTransaction['type']) {
  const rule = CATEGORY_RULES.find((candidate) =>
    candidate.matchers.some((matcher) => matcher.test(description)),
  )

  if (!rule) {
    return null
  }

  const category = getCategoryById(rule.categoryId)
  if (!category || !matchesTransactionType(category, type)) {
    return null
  }

  return {
    categoryId: category.id,
    categoryLabel: category.label,
  }
}

function getReviewTone(level: ReviewLevel) {
  if (level === 'suspicious') {
    return 'border-destructive/25 bg-destructive/10 text-destructive'
  }

  if (level === 'review') {
    return 'border-warning/25 bg-warning/10 text-warning'
  }

  return 'border-success/25 bg-success/10 text-success'
}

function buildRowInsights(rows: EditableRow[]) {
  const expenseAmounts = rows
    .filter((row) => row.type === 'expense')
    .map(editedAmount)
    .filter((amount): amount is number => amount !== null)
    .map(Math.abs)
    .sort((left, right) => left - right)

  const expenseMedian = expenseAmounts.length > 0
    ? expenseAmounts[Math.floor(expenseAmounts.length / 2)]
    : 0

  const duplicateKeys = rows.reduce<Record<string, number>>((acc, row) => {
    const key = `${row.date.slice(0, 10)}-${normalizeMerchantKey(row.description)}-${row.type}`
    acc[key] = (acc[key] || 0) + 1
    return acc
  }, {})

  return rows.reduce<Record<string, RowInsight>>((acc, row) => {
    const reasons: string[] = []
    const confidence = Number(row.confidence || 0)
    const merchantKey = normalizeMerchantKey(row.description)
    const duplicateKey = `${row.date.slice(0, 10)}-${merchantKey}-${row.type}`
    const selectedCategory = CATEGORIES.find((candidate) => candidate.id === row.categoryId)
    const suggestion = getSuggestionForDescription(row.description, row.type)
    const amount = editedAmount(row)
    const absoluteAmount = amount === null ? null : Math.abs(amount)

    if (confidence < 60) {
      reasons.push('Parser guveni kritik seviyede')
    } else if (confidence < 75) {
      reasons.push('Parser guveni inceleme gerektiriyor')
    }

    if (
      expenseMedian > 0 &&
      row.type === 'expense' &&
      absoluteAmount !== null &&
      absoluteAmount > expenseMedian * 2.5 &&
      absoluteAmount > 1000
    ) {
      reasons.push('Tutar dosya medyanina gore belirgin sekilde yuksek')
    }

    if (duplicateKeys[duplicateKey] > 1) {
      reasons.push('Ayni gun benzer merchant tekrari bulundu')
    }

    if (
      selectedCategory &&
      ((row.type === 'income' && selectedCategory.type === 'expense') ||
        (row.type === 'expense' && selectedCategory.type === 'income'))
    ) {
      reasons.push('Tip ve kategori birbiriyle uyusmuyor')
    }

    if (suggestion && suggestion.categoryId !== row.categoryId) {
      reasons.push(`Merchant paterni ${suggestion.categoryLabel} kategorisini oneriyor`)
    }

    const level: ReviewLevel = reasons.some((reason) =>
      reason.includes('kritik') ||
      reason.includes('uyusmuyor') ||
      reason.includes('belirgin'),
    )
      ? 'suspicious'
      : reasons.length > 0
        ? 'review'
        : 'safe'

    acc[row.id] = {
      level,
      label: level === 'suspicious' ? 'Supheli' : level === 'review' ? 'Incele' : 'Guvenli',
      score:
        level === 'suspicious'
          ? Math.max(80, 100 - confidence)
          : level === 'review'
            ? Math.max(45, 85 - confidence)
            : Math.max(12, 40 - confidence / 4),
      reasons,
      merchantKey,
      suggestedCategoryId: suggestion?.categoryId,
      suggestedCategoryLabel: suggestion?.categoryLabel,
    }

    return acc
  }, {})
}

function getConfidenceBadge(confidence: number) {
  if (confidence >= 85) {
    return { label: 'High', tone: 'border-success/25 bg-success/10 text-success' }
  }
  if (confidence >= 70) {
    return { label: 'Medium', tone: 'border-warning/25 bg-warning/10 text-warning' }
  }
  return { label: 'Low', tone: 'border-destructive/25 bg-destructive/10 text-destructive' }
}

function loadCategoryMemory(): Record<string, string> {
  if (typeof window === 'undefined') return {}
  try { return JSON.parse(localStorage.getItem('category_memory') || '{}') }
  catch { return {} }
}

function saveCategoryMemory(merchantKey: string, categoryId: string) {
  if (typeof window === 'undefined') return
  try {
    const mem = loadCategoryMemory()
    mem[merchantKey] = categoryId
    localStorage.setItem('category_memory', JSON.stringify(mem))
  } catch {}
}

export function PdfBatchWorkbench({ batch, language, onConfirm, onDiscard }: PdfBatchWorkbenchProps) {
  const [items, setItems] = useState<EditableItem[]>(batch.items)
  const [selectedItemId, setSelectedItemId] = useState<string | null>(batch.items[0]?.id ?? null)
  const [rowFilter, setRowFilter] = useState<'all' | 'low-confidence' | 'corrections'>('all')
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null)
  const [confirmationFailures, setConfirmationFailures] = useState<Map<string, UploadBatchResultItem>>(new Map())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showCorrectionAlert, setShowCorrectionAlert] = useState(false)
  const [focusTarget, setFocusTarget] = useState<'first-invalid' | { fileId: string; rowId: string } | null>(null)
  const rowEditorRef = useRef<HTMLDivElement>(null)
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set())
  const [bulkCategoryId, setBulkCategoryId] = useState('')
  const copy = language === 'tr' ? {
    duplicate: 'Yinelenen',
    duplicateInBatch: (filename: string) => `Bu dosyanın ilk kopyası kuyrukta: ${filename}.`,
    previouslyImported: 'Bu ekstre daha önce içe aktarıldı.',
    skipped: 'Kayıt kapsamı dışındaki dosyalar atlanır.',
    noFiles: 'Kaydedilebilecek dosya kalmadı.',
    chooseCategory: 'Kategori seçin',
    categoryRequired: 'İşlem türüne uygun bir kategori seçin.',
    dateRequired: 'Geçerli bir işlem tarihi girin.',
    amountRequired: 'Geçerli bir tutar girin. Örnek 1234,56 veya 1.234,56.',
    excludedAmounts: 'Geçersiz tutarlar düzeltilene kadar toplamlara dahil edilmez.',
    corrections: 'Düzeltme bekleyenler',
    correctionCount: (count: number) => `${count} satır düzeltme bekliyor`,
    readyRows: (count: number) => `${count} satır kayda hazır`,
    fileCount: (count: number) => `${count} dosya`,
    retryRows: (count: number) => `${count} satır yeniden denenecek`,
    finishCorrections: 'Toplu kayıt için önce işaretli satırları düzeltin.',
    openCorrections: 'Düzeltmeleri aç',
    confirm: 'İçe aktarmayı onayla',
    cancel: 'İptal et',
    priorityReview: 'Öncelikli inceleme',
    goToRow: 'Satıra git',
    unnamedTransaction: 'Açıklamasız işlem',
    correctionFields: {
      date: (count: number) => `${count} tarih`,
      amount: (count: number) => `${count} tutar`,
      category: (count: number) => `${count} kategori`,
    },
    queue: {
      title: 'Dosya kuyruğu',
      rows: 'satır',
      review: 'inceleme',
      failed: 'Hata',
      correction: 'Düzeltme gerekli',
      needsReview: 'İnceleme gerekli',
      ready: 'Hazır',
    },
    noCorrections: 'Bu dosyada düzeltme bekleyen satır kalmadı.',
    invalidRows: 'Kaydetmeden önce işaretli tarih, tutar ve kategori alanlarını düzeltin.',
    retry: 'Başarısız dosyaları yeniden dene',
    retryStatus: 'Yeniden denenebilir',
    retryNotice: 'Bu ekstre kaydedilmedi. Düzeltmeleriniz hazır. Yeniden deneyebilirsiniz.',
    uncertainStatus: 'Kayıt durumu belirsiz',
    safeRetryNotice: 'Kayıt sonucu doğrulanamadı. Aynı düzeltmelerle güvenle yeniden deneyebilirsiniz.',
    uncertainNotice: 'Bu ekstrenin kayıt sonucu doğrulanamadı. Düzeltmeleriniz bu ekranda duruyor. Yeniden yüklemeden önce PDF arşivindeki işlemleri kontrol edin.',

  } : {
    duplicate: 'Duplicate',
    duplicateInBatch: (filename: string) => `The first copy of this file is in the queue: ${filename}.`,
    previouslyImported: 'This statement has already been imported.',
    skipped: 'Files outside this save are skipped.',
    noFiles: 'There are no files left to save.',
    chooseCategory: 'Choose a category',
    categoryRequired: 'Choose a category for this transaction type.',
    dateRequired: 'Enter a valid transaction date.',
    amountRequired: 'Enter a valid amount, such as 1234.56 or 1,234.56.',
    excludedAmounts: 'Totals exclude invalid amounts until they are corrected.',
    corrections: 'Needs correction',
    correctionCount: (count: number) => count === 1 ? '1 row needs correction' : `${count} rows need correction`,
    readyRows: (count: number) => count === 1 ? '1 row ready to save' : `${count} rows ready to save`,
    fileCount: (count: number) => count === 1 ? '1 file' : `${count} files`,
    retryRows: (count: number) => count === 1 ? '1 row to retry' : `${count} rows to retry`,
    finishCorrections: 'Correct the marked rows before saving the batch.',
    openCorrections: 'Open corrections',
    confirm: 'Confirm import',
    cancel: 'Cancel',
    priorityReview: 'Priority review',
    goToRow: 'Go to row',
    unnamedTransaction: 'Transaction without a description',
    correctionFields: {
      date: (count: number) => count === 1 ? '1 date' : `${count} dates`,
      amount: (count: number) => count === 1 ? '1 amount' : `${count} amounts`,
      category: (count: number) => count === 1 ? '1 category' : `${count} categories`,
    },
    queue: {
      title: 'File queue',
      rows: 'rows',
      review: 'to review',
      failed: 'Error',
      correction: 'Correction required',
      needsReview: 'Review recommended',
      ready: 'Ready',
    },
    noCorrections: 'This file has no rows left to correct.',
    invalidRows: 'Correct the marked dates, amounts and categories before saving.',
    retry: 'Retry failed files',
    retryStatus: 'Ready to retry',
    retryNotice: 'This statement was not saved. Your edits are still here and you can try again.',
    uncertainStatus: 'Save status unknown',
    safeRetryNotice: 'The save outcome is unknown. You can safely retry with the same edits.',
    uncertainNotice: 'We could not verify the outcome for this statement. Your edits are still here. Check the PDF archive before uploading it again.',

  }

  const formatStatementDay = useMemo(() => new Intl.DateTimeFormat(
    language === 'tr' ? 'tr-TR' : 'en-US',
    { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' },
  ), [language])

  useEffect(() => {
    const memory = loadCategoryMemory()
    const memoryAppliedItems = batch.items.map(item => ({
      ...item,
      preview: {
        ...item.preview,
        transactions: item.preview.transactions.map(row => {
          if (item.preview.duplicate) return row
          const mKey = normalizeMerchantKey(row.description)
          if (memory[mKey] && memory[mKey] !== row.categoryId) {
            const cat = CATEGORIES.find(c => c.id === memory[mKey])
            if (cat && matchesTransactionType(cat, row.type)) {
              return {
                ...row,
                categoryId: memory[mKey],
                categoryLabel: cat.label,
                confidence: 99,
                notes: 'Matched your previous correction'
              }
            }
          }
          return row
        })
      }
    }))
    
    setItems(memoryAppliedItems)
    setSelectedItemId(batch.items[0]?.id ?? null)
    setRowFilter('all')
    setFocusedRowId(null)
    setConfirmationFailures(new Map())
    setError(null)
    setShowCorrectionAlert(false)
    setSelectedRowIds(new Set())
    setBulkCategoryId('')
  }, [batch])

  const actionableItems = useMemo(
    () => items.filter(({ preview }) => {
      const failure = confirmationFailures.get(preview.fileHash)
      return isActionablePdfPreview(preview) && (!failure || failure.canRetry === true)
    }),
    [items, confirmationFailures],
  )

  const correctionCounts = useMemo(() => new Map(
    actionableItems.map((item) => [item.id, summarizeCorrections(item.preview.transactions)]),
  ), [actionableItems])
  const correctionCount = Array.from(correctionCounts.values()).reduce((sum, counts) => sum + counts.rows, 0)
  const visibleItems = rowFilter === 'corrections'
    ? items.filter((item) => item.id === selectedItemId || (correctionCounts.get(item.id)?.rows ?? 0) > 0)
    : items

  function changeView(filter: typeof rowFilter, itemId = selectedItemId) {
    setRowFilter(filter)
    setSelectedItemId(itemId)
    setFocusedRowId(null)
    setSelectedRowIds(new Set())
    setBulkCategoryId('')
  }

  const activeItem = useMemo(() => {
    return items.find((item) => item.id === selectedItemId) || items[0] || null
  }, [items, selectedItemId])

  const activeFailure = activeItem && confirmationFailures.get(activeItem.preview.fileHash)
  const retryWithSameEdits = activeFailure?.outcomeUnknown === true && activeFailure.canRetry === true

  const itemInsights = useMemo(
    () =>
      items.reduce<Record<string, Record<string, RowInsight>>>((acc, item) => {
        if (isActionablePdfPreview(item.preview)) {
          acc[item.id] = buildRowInsights(item.preview.transactions)
        }
        return acc
      }, {}),
    [items],
  )

  const activeRows = useMemo(() => {
    if (!activeItem || !isActionablePdfPreview(activeItem.preview)) {
      return []
    }

    if (rowFilter === 'corrections') {
      return activeItem.preview.transactions.filter((row) => requiresCorrection(row) || row.id === focusedRowId)
    }

    if (rowFilter === 'all') {
      return activeItem.preview.transactions
    }

    return activeItem.preview.transactions.filter((row) => {
      const insight = itemInsights[activeItem.id]?.[row.id]
      return Number(row.confidence || 0) < 70 || insight?.level !== 'safe'
    })
  }, [activeItem, itemInsights, rowFilter, focusedRowId])

  useEffect(() => {
    if (!focusTarget) return

    const editor = rowEditorRef.current
    const target = focusTarget === 'first-invalid'
      ? editor?.querySelector<HTMLElement>(
        'input[aria-invalid="true"]:enabled, select[aria-invalid="true"]:enabled',
      )
      : Array.from(editor?.querySelectorAll<HTMLElement>('[data-review-row-id]') ?? [])
        .find((heading) => activeItem?.id === focusTarget.fileId && heading.dataset.reviewRowId === focusTarget.rowId)
    target?.focus({ preventScroll: true })
    // Center the target so sticky controls cannot cover it.
    target?.scrollIntoView?.({ block: 'center', behavior: 'instant' })
    setFocusTarget(null)
  }, [activeItem?.id, focusTarget])

  const activeSuggestionGroups = useMemo<CategorySuggestionGroup[]>(() => {
    if (!activeItem) {
      return []
    }

    const grouped = activeItem.preview.transactions.reduce<Record<string, CategorySuggestionGroup>>((acc, row) => {
      const insight = itemInsights[activeItem.id]?.[row.id]
      if (!insight?.suggestedCategoryId || !insight.merchantKey) {
        return acc
      }

      const key = `${insight.merchantKey}-${insight.suggestedCategoryId}`
      const current = acc[key] || {
        merchantKey: insight.merchantKey,
        categoryId: insight.suggestedCategoryId,
        categoryLabel: insight.suggestedCategoryLabel || row.categoryLabel,
        matchCount: 0,
        rowIds: [],
      }

      current.matchCount += 1
      current.rowIds.push(row.id)
      acc[key] = current
      return acc
    }, {})

    return Object.values(grouped)
      .sort((left, right) => right.matchCount - left.matchCount)
      .slice(0, 4)
  }, [activeItem, itemInsights])

  const batchAnalysis = useMemo(() => {
    const fileRows = actionableItems.flatMap(({ id, preview }) =>
      preview.transactions.map((row) => ({
        fileId: id,
        filename: preview.filename,
        row,
        insight: itemInsights[id][row.id],
      })),
    )
    const rows = fileRows.map(({ row }) => row)
    const rowsWithAmount = rows.flatMap((row) => {
      const amount = editedAmount(row)
      return amount === null ? [] : [{ ...row, amount: Math.abs(amount) }]
    })
    const expenses = rowsWithAmount.filter((row) => row.type === 'expense')
    const incomes = rowsWithAmount.filter((row) => row.type === 'income')
    const totalExpense = expenses.reduce((sum, row) => sum + row.amount, 0)
    const totalIncome = incomes.reduce((sum, row) => sum + row.amount, 0)
    const avgConfidence = rows.length > 0
      ? Math.round(rows.reduce((sum, row) => sum + Number(row.confidence || 0), 0) / rows.length)
      : 0

    const categoryTotals = Object.values(
      rowsWithAmount.reduce<Record<string, { label: string; total: number }>>((acc, row) => {
        const key = row.categoryId || row.categoryLabel
        const current = acc[key] || { label: row.categoryLabel, total: 0 }
        current.total += row.amount
        acc[key] = current
        return acc
      }, {}),
    ).sort((left, right) => right.total - left.total)

    const merchantTotals = Object.values(
      rowsWithAmount.reduce<Record<string, { label: string; total: number }>>((acc, row) => {
        const key = row.description.toLowerCase()
        const current = acc[key] || { label: row.description, total: 0 }
        current.total += row.amount
        acc[key] = current
        return acc
      }, {}),
    ).sort((left, right) => right.total - left.total)

    const highRiskRows = fileRows
      .filter(({ insight }) => insight.level !== 'safe')
      .sort((left, right) =>
        right.insight.score - left.insight.score ||
        Number(left.row.confidence || 0) - Number(right.row.confidence || 0),
      )
      .slice(0, 4)

    const suspiciousCount = fileRows.filter(({ insight }) => insight.level === 'suspicious').length

    return {
      rowCount: rows.length,
      invalidAmountCount: rows.length - rowsWithAmount.length,
      totalExpense,
      totalIncome,
      netImpact: totalIncome - totalExpense,
      suspiciousCount,
      avgConfidence,
      topCategories: categoryTotals.slice(0, 3),
      topMerchants: merchantTotals.slice(0, 3),
      highRiskRows,
    }
  }, [actionableItems, itemInsights])

  const handleRowChange = (
    itemId: string,
    rowId: string,
    key: keyof UploadPreviewTransaction,
    value: string | number | string[],
  ) => {
    setItems((current) =>
      current.map((item) => {
        if (item.id !== itemId) {
          return item
        }

        return {
          ...item,
          preview: {
            ...item.preview,
            transactions: item.preview.transactions.map((row) => {
              if (row.id !== rowId) {
                return row
              }

              if (key === 'amount') {
                const text = String(value)
                return { ...row, amountDraft: { text, value: parseAmountDraft(text) } }
              }

              if (key === 'categoryId') {
                const category = getCategoryById(String(value))
                if (!category || !matchesTransactionType(category, row.type)) return row
                saveCategoryMemory(normalizeMerchantKey(row.description), category.id)
                return { ...row, categoryId: category.id, categoryLabel: category.label }
              }

              if (key === 'type') {
                if (value !== 'income' && value !== 'expense') return row
                const category = getCategoryById(row.categoryId)
                return category && matchesTransactionType(category, value)
                  ? { ...row, type: value }
                  : { ...row, type: value, categoryId: '', categoryLabel: '' }
              }

              return {
                ...row,
                [key]: value,
              }
            }),
          },
        }
      }),
    )
  }

  const removeRow = (itemId: string, rowId: string) => {
    setItems((current) =>
      current.map((item) => {
        if (item.id !== itemId) {
          return item
        }

        return {
          ...item,
          preview: {
            ...item.preview,
            transactions: item.preview.transactions.filter((row) => row.id !== rowId),
          },
        }
      }),
    )
  }

  const toggleRowSelection = (rowId: string) => {
    setSelectedRowIds((current) => {
      const next = new Set(current)
      if (next.has(rowId)) {
        next.delete(rowId)
      } else {
        next.add(rowId)
      }
      return next
    })
  }

  const toggleSelectAll = () => {
    if (!activeItem) return
    const visibleIds = activeRows.map((row) => row.id)
    const allSelected = visibleIds.every((id) => selectedRowIds.has(id))
    if (allSelected) {
      setSelectedRowIds((current) => {
        const next = new Set(current)
        visibleIds.forEach((id) => next.delete(id))
        return next
      })
    } else {
      setSelectedRowIds((current) => {
        const next = new Set(current)
        visibleIds.forEach((id) => next.add(id))
        return next
      })
    }
  }

  const removeSelectedRows = () => {
    if (!activeItem || selectedRows.length === 0) return
    setItems((current) =>
      current.map((item) => {
        if (item.id !== activeItem.id) return item
        return {
          ...item,
          preview: {
            ...item.preview,
            transactions: item.preview.transactions.filter((row) => !visibleSelection.has(row.id)),
          },
        }
      }),
    )
    setSelectedRowIds(new Set())
  }

  const selectedRows = activeRows.filter(({ id }) => selectedRowIds.has(id))
  const visibleSelection = new Set(selectedRows.map(({ id }) => id))
  const bulkCategories = CATEGORIES.filter((category) =>
    selectedRows.every(({ type }) => matchesTransactionType(category, type)),
  )
  const bulkCategory = bulkCategories.find((category) => category.id === bulkCategoryId)

  const applyCategoryToSelected = () => {
    if (!activeItem || selectedRows.length === 0) return
    const category = bulkCategory
    if (!category) return
    setItems((current) =>
      current.map((item) => {
        if (item.id !== activeItem.id) return item
        return {
          ...item,
          preview: {
            ...item.preview,
            transactions: item.preview.transactions.map((row) => {
              if (!visibleSelection.has(row.id)) return row
              saveCategoryMemory(normalizeMerchantKey(row.description), category.id)
              return { ...row, categoryId: category.id, categoryLabel: category.label }
            }),
          },
        }
      }),
    )
    setBulkCategoryId('')
  }

  const applySuggestedCategory = (itemId: string, merchantKey: string, categoryId: string) => {
    const category = CATEGORIES.find((candidate) => candidate.id === categoryId)
    if (!category) {
      return
    }

    setItems((current) =>
      current.map((item) => {
        if (item.id !== itemId) {
          return item
        }

        return {
          ...item,
          preview: {
            ...item.preview,
            transactions: item.preview.transactions.map((row) => {
              const insight = itemInsights[item.id]?.[row.id]
              if (insight?.merchantKey !== merchantKey || insight.suggestedCategoryId !== categoryId) {
                return row
              }

              return {
                ...row,
                categoryId,
                categoryLabel: category.label,
              }
            }),
          },
        }
      }),
    )
  }

  const allVisibleSelected = activeRows.length > 0 && activeRows.every((row) => selectedRowIds.has(row.id))
  const someVisibleSelected = activeRows.some((row) => selectedRowIds.has(row.id))
  const selectedCount = activeRows.filter((row) => selectedRowIds.has(row.id)).length
  const hasCorrections = correctionCount > 0
  const isRetry = confirmationFailures.size > 0
  const readyRows = copy.readyRows(batchAnalysis.rowCount - correctionCount)
  const saveSummary = actionableItems.length === 0
    ? copy.noFiles
    : hasCorrections
      ? `${readyRows} · ${copy.correctionCount(correctionCount)}`
      : `${copy.fileCount(actionableItems.length)} · ${isRetry ? copy.retryRows(batchAnalysis.rowCount) : readyRows}`

  const handleConfirm = async () => {
    if (saving) return

    const invalidItem = actionableItems.find(({ id }) => (correctionCounts.get(id)?.rows ?? 0) > 0)
    if (invalidItem) {
      changeView('corrections', invalidItem.id)
      setShowCorrectionAlert(true)
      setFocusTarget('first-invalid')
      return
    }

    const payloads = actionableItems.map((item) => ({
      filename: item.preview.filename,
      fileHash: item.preview.fileHash,
      fileSize: item.preview.fileSize,
      totalParsed: item.preview.totalParsed,
      transactions: item.preview.transactions.map(({ amountDraft, ...row }) => ({
        ...row,
        amount: amountDraft?.value ?? row.amount,
      })),
      confirmationMode: item.preview.confirmationMode,
      previousOutcomeUnknown: confirmationFailures.get(item.preview.fileHash)?.outcomeUnknown,
    }))

    if (payloads.length === 0) {
      setError(copy.noFiles)
      return
    }

    setSaving(true)
    setError(null)
    setShowCorrectionAlert(false)

    try {
      const outcome = await onConfirm(payloads)
      const resolvedHashes = new Set<string>()
      const failures = new Map(confirmationFailures)
      for (const file of outcome.fileResults) {
        if (file.result.success || file.result.duplicate) {
          resolvedHashes.add(file.id)
          failures.delete(file.id)
        } else {
          failures.set(file.id, file)
        }
      }

      const remainingItems = items.filter(({ preview }) => !resolvedHashes.has(preview.fileHash))
      const firstFailedItem = remainingItems.find(({ preview }) =>
        !preview.duplicate && failures.has(preview.fileHash),
      )
      setItems(remainingItems)
      setConfirmationFailures(failures)
      setSelectedItemId(firstFailedItem?.id ?? null)
      setRowFilter('all')
      setFocusedRowId(null)
      setSelectedRowIds(new Set())
      setBulkCategoryId('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Toplu import kaydedilemedi')
    } finally {
      setSaving(false)
    }
  }

  return (
    <fieldset
      data-testid="pdf-import-workbench"
      aria-busy={saving}
      aria-labelledby="pdf-workbench-title"
      disabled={saving}
      className="min-w-0 space-y-6 rounded-[32px] border border-border/70 bg-card/85 p-6 shadow-[0_20px_44px_rgba(15,76,92,0.12)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-primary">
            <Sparkles className="h-3.5 w-3.5" />
            Batch Import Workbench
          </p>
          <h2 id="pdf-workbench-title" className="mt-3 text-2xl font-display font-semibold text-foreground">Birden fazla PDF'i tek akista duzenle ve kaydet</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Dosya bazli queue, satir bazli editor ve toplu analiz katmani ayni workbench icinde birlestirildi.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant={rowFilter === 'low-confidence' ? 'primary' : 'outline'}
            aria-pressed={rowFilter === 'low-confidence'}
            onClick={() => changeView(rowFilter === 'low-confidence' ? 'all' : 'low-confidence')}
          >
            <Filter className="mr-2 h-4 w-4" />
            {rowFilter === 'low-confidence' ? 'Tum satirlari goster' : 'Sadece dusuk guven'}
          </Button>
          <Button
            variant={rowFilter === 'corrections' ? 'primary' : 'outline'}
            aria-pressed={rowFilter === 'corrections'}
            disabled={correctionCount === 0 && rowFilter !== 'corrections'}
            onClick={() => changeView(
              rowFilter === 'corrections' ? 'all' : 'corrections',
              rowFilter === 'corrections'
                ? selectedItemId
                : actionableItems.find(({ id }) => (correctionCounts.get(id)?.rows ?? 0) > 0)?.id ?? null,
            )}
          >
            {copy.corrections} ({correctionCount})
          </Button>
          <Button variant="outline" onClick={onDiscard}>
            <RotateCcw className="mr-2 h-4 w-4" />
            Kuyrugu sifirla
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-5">
        <MetricCard label="Dosya" value={items.length} tone="default" />
        <MetricCard label="Islenebilir" value={actionableItems.length} tone="success" />
        <MetricCard label={copy.duplicate} value={items.filter(({ preview }) => preview.duplicate).length} tone="warning" />
        <MetricCard label="Hata" value={batch.errorFiles} tone="danger" />
        <MetricCard label="Supheli" value={batchAnalysis.suspiciousCount} tone="danger" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-6">
          <section aria-label={copy.queue.title} className="rounded-[26px] border border-border/70 bg-background/75 p-5">
            <div className="flex items-center gap-2">
              <Layers3 className="h-5 w-5 text-primary" />
              <h3 className="font-semibold text-foreground">{copy.queue.title}</h3>
            </div>

            <div className="mt-4 space-y-3">
              {visibleItems.map((item) => {
                const isActive = item.id === activeItem?.id
                const rowCount = item.preview.transactions.length
                const corrections = correctionCounts.get(item.id)
                const hasCorrections = Boolean(corrections?.rows)
                const failure = !item.preview.duplicate && confirmationFailures.get(item.preview.fileHash)
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => changeView(rowFilter, item.id)}
                    className={`w-full rounded-[24px] border p-4 text-left transition-all ${
                      isActive
                        ? 'border-primary/35 bg-primary/10 shadow-[0_10px_24px_rgba(15,76,92,0.14)]'
                        : 'border-border/70 bg-card/70 hover:border-primary/25 hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="break-words font-semibold text-foreground">{item.preview.filename}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {rowCount} {copy.queue.rows} · {item.preview.lowConfidenceCount} {copy.queue.review} · {(item.preview.fileSize / 1024).toFixed(1)} KB
                        </p>
                        {corrections && corrections.rows > 0 && (
                          <>
                            <p className="mt-1 text-sm font-medium text-warning">{copy.correctionCount(corrections.rows)}</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {correctionFields
                                .filter((field) => corrections[field] > 0)
                                .map((field) => copy.correctionFields[field](corrections[field]))
                                .join(' · ')}
                            </p>
                          </>
                        )}
                      </div>
                      <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${
                        failure || (!item.preview.success && !item.preview.duplicate)
                          ? 'border-destructive/25 bg-destructive/10 text-destructive'
                          : item.preview.duplicate || hasCorrections
                          ? 'border-warning/30 bg-warning/10 text-warning'
                          : item.preview.lowConfidenceCount > 0
                            ? 'border-destructive/20 bg-destructive/10 text-destructive'
                            : 'border-success/25 bg-success/10 text-success'
                      }`}>
                        {failure
                          ? (failure.outcomeUnknown ? copy.uncertainStatus : copy.retryStatus)
                          : !item.preview.success && !item.preview.duplicate
                          ? copy.queue.failed
                          : item.preview.duplicate
                            ? copy.duplicate
                            : hasCorrections
                              ? copy.queue.correction
                              : item.preview.lowConfidenceCount > 0
                                ? copy.queue.needsReview
                                : copy.queue.ready}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          </section>

          <div className="rounded-[26px] border border-border/70 bg-background/75 p-5">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-primary" />
              <div>
                <h3 className="font-semibold text-foreground">Batch analizi</h3>
                {batchAnalysis.invalidAmountCount > 0 && (
                  <p className="text-sm text-muted-foreground">{copy.excludedAmounts}</p>
                )}
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-success/25 bg-success/10 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-success">Gelir etkisi</p>
                <p className="mt-2 text-xl font-semibold text-success">+{formatCurrency(batchAnalysis.totalIncome)}</p>
              </div>
              <div className="rounded-2xl border border-destructive/20 bg-destructive/10 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-destructive">Gider etkisi</p>
                <p className="mt-2 text-xl font-semibold text-destructive">-{formatCurrency(batchAnalysis.totalExpense)}</p>
              </div>
              <div className="rounded-2xl border border-primary/20 bg-primary/10 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-primary">Net akis</p>
                <p className={`mt-2 text-xl font-semibold ${batchAnalysis.netImpact >= 0 ? 'text-success' : 'text-destructive'}`}>
                  {batchAnalysis.netImpact >= 0 ? '+' : '-'}{formatCurrency(Math.abs(batchAnalysis.netImpact))}
                </p>
              </div>
              <div className="rounded-2xl border border-warning/25 bg-warning/10 p-4">
                <p className="text-xs uppercase tracking-[0.18em] text-warning">Ortalama guven</p>
                <p className="mt-2 text-xl font-semibold text-warning">%{batchAnalysis.avgConfidence}</p>
              </div>
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-border/70 bg-card/70 p-4">
                <p className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
                  <PieChart className="h-4 w-4 text-primary" />
                  Kategori baskisi
                </p>
                <div className="mt-3 space-y-3">
                  {batchAnalysis.topCategories.length > 0 ? batchAnalysis.topCategories.map((category) => (
                    <div key={category.label}>
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium text-foreground">{category.label}</span>
                        <span className="text-muted-foreground">{formatCurrency(category.total)}</span>
                      </div>
                      <div className="mt-2 h-2 rounded-full bg-muted">
                        <div
                          className="h-2 rounded-full bg-gradient-to-r from-primary to-success"
                          style={{ width: `${batchAnalysis.topCategories[0]?.total ? Math.max((category.total / batchAnalysis.topCategories[0].total) * 100, 16) : 16}%` }}
                        />
                      </div>
                    </div>
                  )) : <p className="text-sm text-muted-foreground">Kategori sinyali icin satir gerekli.</p>}
                </div>
              </div>

              <div className="rounded-2xl border border-border/70 bg-card/70 p-4">
                <p className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
                  <CheckCircle2 className="h-4 w-4 text-primary" />
                  Merchant yogunlugu
                </p>
                <div className="mt-3 space-y-3">
                  {batchAnalysis.topMerchants.length > 0 ? batchAnalysis.topMerchants.map((merchant) => (
                    <div key={merchant.label} className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-medium text-foreground">{merchant.label}</span>
                      <span className="text-muted-foreground">{formatCurrency(merchant.total)}</span>
                    </div>
                  )) : <p className="text-sm text-muted-foreground">Merchant sinyali icin satir gerekli.</p>}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-6">
          {activeItem ? (
            activeItem.preview.duplicate ? (
              <div className="rounded-[26px] border border-warning/25 bg-warning/10 p-6">
                <h3 className="text-xl font-display font-semibold text-foreground">{activeItem.preview.filename}</h3>
                <p className="mt-2 text-sm font-medium text-warning">
                  {activeItem.duplicateOf ? copy.duplicateInBatch(activeItem.duplicateOf) : copy.previouslyImported}
                </p>
              </div>
            ) : !activeItem.preview.success ? (
              <div className="rounded-[26px] border border-destructive/20 bg-destructive/10 p-6">
                <h3 className="text-xl font-display font-semibold text-foreground">{activeItem.preview.filename}</h3>
                <p className="mt-2 text-sm text-muted-foreground">
                  Bu dosya parser tarafinda hata verdi. Queue icinde tutuluyor ama toplu kayit aksiyonuna dahil edilmeyecek.
                </p>
                <div className="mt-4 space-y-2 text-sm text-muted-foreground">
                  {activeItem.preview.errors?.map((item, index) => (
                    <div key={`${item}-${index}`} className="rounded-2xl border border-border/70 bg-background/85 px-4 py-3">
                      {item}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <fieldset disabled={retryWithSameEdits} className="min-w-0 rounded-[26px] border border-border/70 bg-background/80 p-5">
                {activeFailure && (
                  <p role="status" className="mb-4 rounded-2xl border border-warning/25 bg-warning/10 p-4 text-sm text-foreground">
                    {retryWithSameEdits
                      ? copy.safeRetryNotice
                      : activeFailure.outcomeUnknown ? copy.uncertainNotice : copy.retryNotice}
                  </p>
                )}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm uppercase tracking-[0.18em] text-muted-foreground">Secili dosya</p>
                    <h3 className="mt-2 text-xl font-display font-semibold text-foreground">{activeItem.preview.filename}</h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {activeItem.preview.transactions.length} satir · {activeItem.preview.lowConfidenceCount} kontrol gerektiren islem
                    </p>
                  </div>
                  {(() => {
                    const avgConf = activeItem.preview.transactions.length > 0
                      ? Math.round(activeItem.preview.transactions.reduce((sum, row) => sum + Number(row.confidence || 0), 0) / activeItem.preview.transactions.length)
                      : 0
                    const badge = getConfidenceBadge(avgConf)
                    return (
                      <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${badge.tone}`}>
                        {badge.label} · %{avgConf}
                      </span>
                    )
                  })()}
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  <div className="rounded-2xl border border-success/25 bg-success/10 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-success">Guvenli</p>
                    <p className="mt-2 text-2xl font-display font-semibold text-success">
                      {activeItem.preview.transactions.filter((row) => itemInsights[activeItem.id]?.[row.id]?.level === 'safe').length}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-warning/25 bg-warning/10 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-warning">Incele</p>
                    <p className="mt-2 text-2xl font-display font-semibold text-warning">
                      {activeItem.preview.transactions.filter((row) => itemInsights[activeItem.id]?.[row.id]?.level === 'review').length}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-destructive/20 bg-destructive/10 p-4">
                    <p className="text-xs uppercase tracking-[0.18em] text-destructive">Supheli</p>
                    <p className="mt-2 text-2xl font-display font-semibold text-destructive">
                      {activeItem.preview.transactions.filter((row) => itemInsights[activeItem.id]?.[row.id]?.level === 'suspicious').length}
                    </p>
                  </div>
                </div>

                {activeItem.preview.errors.length > 0 && (
                  <div className="mt-4 rounded-2xl border border-warning/25 bg-warning/10 p-4 text-sm text-muted-foreground">
                    <p className="inline-flex items-center gap-2 font-semibold text-foreground">
                      <AlertTriangle className="h-4 w-4 text-warning" />
                      Parser notlari
                    </p>
                    <div className="mt-3 space-y-2">
                      {activeItem.preview.errors.map((item, index) => (
                        <div key={`${item}-${index}`} className="rounded-2xl border border-border/60 bg-background/80 px-4 py-3">
                          {item}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {rowFilter !== 'corrections' && activeSuggestionGroups.length > 0 && (
                  <div className="mt-4 rounded-2xl border border-primary/20 bg-primary/10 p-4">
                    <p className="text-sm font-semibold text-foreground">Akilli kategori hamleleri</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Ayni merchant paterni icin onerilen kategoriyi tek tikla tum eslesen satirlara uygula.
                    </p>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                      {activeSuggestionGroups.map((group) => (
                        <div key={`${group.merchantKey}-${group.categoryId}`} className="rounded-2xl border border-border/70 bg-background/80 p-4">
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <p className="font-semibold text-foreground">{group.merchantKey}</p>
                              <p className="mt-1 text-sm text-muted-foreground">
                                {group.matchCount} satir icin {group.categoryLabel} oneriliyor
                              </p>
                            </div>
                            <Button
                              variant="outline"
                              onClick={() => applySuggestedCategory(activeItem.id, group.merchantKey, group.categoryId)}
                            >
                              Uygula
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Select All Row */}
                <div className="mt-4 flex items-center gap-3 px-1">
                  <button
                    type="button"
                    disabled={activeRows.length === 0}
                    onClick={toggleSelectAll}
                    className="flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
                    aria-label={allVisibleSelected ? 'Tumunu kaldir' : 'Tumunu sec'}
                  >
                    {allVisibleSelected ? (
                      <CheckSquare className="h-4.5 w-4.5 text-primary" />
                    ) : (
                      <Square className="h-4.5 w-4.5" />
                    )}
                    {allVisibleSelected ? 'Secimi kaldir' : `Tumunu sec (${activeRows.length})`}
                  </button>
                  {someVisibleSelected && (
                    <span className="text-xs text-muted-foreground">
                      {selectedCount} satir secili
                    </span>
                  )}
                </div>

                <div ref={rowEditorRef} className="mt-3 space-y-4">
                  {rowFilter === 'corrections' && activeRows.length === 0 && (
                    <p role="status" className="rounded-2xl border border-border/70 p-4 text-sm text-muted-foreground">
                      {copy.noCorrections}
                    </p>
                  )}
                  {activeRows.map((row) => (
                    <div
                      key={row.id}
                      onFocus={() => { if (rowFilter === 'corrections') setFocusedRowId(row.id) }}
                      onBlur={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget)) setFocusedRowId(null)
                      }}
                      className={`rounded-[24px] border p-4 transition-all ${selectedRowIds.has(row.id) ? 'border-primary/40 bg-primary/[0.04] ring-1 ring-primary/20' : 'border-border/70 bg-card/70'}`}>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <button
                            type="button"
                            onClick={() => toggleRowSelection(row.id)}
                            className="mt-1 flex-shrink-0 text-muted-foreground hover:text-primary transition-colors"
                            aria-label={selectedRowIds.has(row.id) ? 'Secimi kaldir' : 'Satiri sec'}
                          >
                            {selectedRowIds.has(row.id) ? (
                              <CheckSquare className="h-5 w-5 text-primary" />
                            ) : (
                              <Square className="h-5 w-5" />
                            )}
                          </button>
                          <div>
                            <h4
                              tabIndex={-1}
                              data-review-row-id={row.id}
                              className="rounded font-semibold text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                            >
                              {row.description.trim() || copy.unnamedTransaction}
                            </h4>
                            <p className="mt-1 text-sm text-muted-foreground">{statementDay(row.date) ? formatStatementDay.format(new Date(statementDay(row.date))) : '—'} · {row.type === 'expense' ? 'Gider' : 'Gelir'}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${
                              getReviewTone(itemInsights[activeItem.id]?.[row.id]?.level || 'safe')
                            }`}
                          >
                            {itemInsights[activeItem.id]?.[row.id]?.label || 'Guvenli'}
                          </span>
                          {(() => {
                            const conf = Number(row.confidence || 0)
                            const badge = getConfidenceBadge(conf)
                            if (row.notes === 'Matched your previous correction') {
                              return (
                                <span className="inline-flex rounded-full border px-3 py-1 text-xs font-semibold border-primary/25 bg-primary/10 text-primary">
                                  High · Browser-local memory
                                </span>
                              )
                            }
                            return (
                              <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${badge.tone}`}>
                                {badge.label} · %{Math.round(conf)}
                              </span>
                            )
                          })()}
                          {row.isPossibleDuplicate && (
                            <span className="inline-flex rounded-full border border-warning/50 bg-warning/10 px-3 py-1 text-xs font-semibold text-warning">
                              Olası Duplicate
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => removeRow(activeItem.id, row.id)}
                            className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground transition-colors hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Cikar
                          </button>
                        </div>
                      </div>

                      {itemInsights[activeItem.id]?.[row.id]?.reasons.length || row.notes === 'Matched your previous correction' ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {row.notes === 'Matched your previous correction' && (
                            <span className="inline-flex rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
                              Matched your previous correction
                            </span>
                          )}
                          {itemInsights[activeItem.id]?.[row.id]?.reasons.map((reason) => (
                            <span
                              key={`${row.id}-${reason}`}
                              className="inline-flex rounded-full border border-border/70 bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground"
                            >
                              {reason}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      {itemInsights[activeItem.id]?.[row.id]?.suggestedCategoryId &&
                        itemInsights[activeItem.id]?.[row.id]?.suggestedCategoryId !== row.categoryId && (
                          <div className="mt-3 rounded-2xl border border-primary/20 bg-primary/10 p-3 text-sm">
                            <p className="font-semibold text-foreground">
                              Oneri: {itemInsights[activeItem.id]?.[row.id]?.suggestedCategoryLabel}
                            </p>
                            <button
                              type="button"
                              className="mt-2 font-semibold text-primary transition-colors hover:text-primary/80"
                              onClick={() =>
                                handleRowChange(
                                  activeItem.id,
                                  row.id,
                                  'categoryId',
                                  itemInsights[activeItem.id]?.[row.id]?.suggestedCategoryId || row.categoryId,
                                )
                              }
                            >
                              Bu satira uygula
                            </button>
                          </div>
                        )}

                      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
                        <Input
                          label="Aciklama"
                          value={row.description}
                          onChange={(event) => handleRowChange(activeItem.id, row.id, 'description', event.target.value)}
                        />
                        <Input
                          label="Tarih"
                          type="date"
                          value={statementDay(row.date)}
                          error={statementDay(row.date) ? undefined : copy.dateRequired}
                          onChange={(event) => handleRowChange(activeItem.id, row.id, 'date', event.target.value)}
                        />
                        <Input
                          label="Tutar"
                          inputMode="decimal"
                          value={row.amountDraft?.text ?? String(row.amount)}
                          error={editedAmount(row) === null ? copy.amountRequired : undefined}
                          onChange={(event) => handleRowChange(activeItem.id, row.id, 'amount', event.target.value)}
                        />
                        <Select
                          label="Tip"
                          value={row.type}
                          onChange={(event) => handleRowChange(activeItem.id, row.id, 'type', event.target.value)}
                          options={[
                            { value: 'expense', label: 'Gider' },
                            { value: 'income', label: 'Gelir' },
                          ]}
                        />
                        <Select
                          label="Kategori"
                          value={needsCategory(row) ? '' : row.categoryId}
                          error={needsCategory(row) ? copy.categoryRequired : undefined}
                          onChange={(event) => handleRowChange(activeItem.id, row.id, 'categoryId', event.target.value)}
                        >
                          <option value="" disabled>{copy.chooseCategory}</option>
                          {statementCategoryOptions(row).map(({ value, label }) => (
                            <option key={value} value={value}>{label}</option>
                          ))}
                        </Select>
                      </div>
                    </div>
                  ))}
                </div>
              </fieldset>
            )
          ) : null}

          {batchAnalysis.highRiskRows.length > 0 && (
            <section aria-label={copy.priorityReview} className="rounded-[26px] border border-warning/25 bg-warning/10 p-5">
              <h3 className="text-sm font-semibold text-foreground">{copy.priorityReview}</h3>
              <ol className="mt-3 space-y-2">
                {batchAnalysis.highRiskRows.map(({ fileId, filename, row, insight }) => (
                  <li key={JSON.stringify([fileId, row.id])}>
                    <button
                      type="button"
                      onClick={() => {
                        changeView('all', fileId)
                        setFocusTarget({ fileId, rowId: row.id })
                      }}
                      className="flex w-full items-start justify-between gap-3 rounded-2xl border border-border/70 bg-background/80 px-4 py-3 text-left text-sm hover:border-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <span className="min-w-0 break-words">
                        <span className="block font-medium text-foreground">{row.description.trim() || copy.unnamedTransaction}</span>
                        <span className="mt-1 block text-xs text-muted-foreground">{filename}</span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        <span className={`rounded-full border px-2 py-1 text-xs font-semibold ${getReviewTone(insight.level)}`}>
                          {insight.label}
                        </span>
                        <span className="text-xs font-semibold text-primary">{copy.goToRow}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>

      {/* Floating Bulk Actions Toolbar */}
      {selectedCount > 0 && !retryWithSameEdits && (
        <div className="sticky bottom-4 z-20 mx-auto max-w-3xl animate-fade-in">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-card/95 dark:bg-card/80 backdrop-blur-xl p-4 shadow-[0_16px_40px_rgba(15,76,92,0.18)]">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
                <CheckSquare className="h-3.5 w-3.5" />
                {selectedCount} satir secili
              </span>
              <button
                type="button"
                onClick={() => setSelectedRowIds(new Set())}
                className="text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
              >
                Secimi temizle
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-background/80 px-2 py-1">
                <Tags className="h-4 w-4 text-muted-foreground" />
                <select
                  value={bulkCategory?.id ?? ''}
                  onChange={(e) => setBulkCategoryId(e.target.value)}
                  className="bg-transparent text-sm font-medium text-foreground outline-none min-w-[120px]"
                  aria-label="Toplu kategori sec"
                >
                  <option value="">Kategori sec...</option>
                  {bulkCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>{cat.emoji} {cat.label}</option>
                  ))}
                </select>
              </div>
              <Button
                variant="outline"
                onClick={applyCategoryToSelected}
                disabled={!bulkCategory}
                className="h-9 text-xs font-semibold"
              >
                Kategori uygula
              </Button>
              <Button
                variant="outline"
                onClick={removeSelectedRows}
                className="h-9 text-xs font-semibold text-destructive border-destructive/30 hover:bg-destructive/10"
              >
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                Secilenleri cikar
              </Button>
            </div>
          </div>
        </div>
      )}

      {(error || (showCorrectionAlert && correctionCount > 0)) && (
        <div role="alert" className="rounded-2xl border border-destructive/25 bg-destructive/10 p-4 text-sm font-medium text-destructive">
          {showCorrectionAlert && correctionCount > 0 ? copy.invalidRows : error}
        </div>
      )}

      {/* Footer CTA Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border/70 bg-background/60 p-5">
        <div role="status">
          <p className="text-sm font-semibold text-foreground">
            {saveSummary}
          </p>
          {hasCorrections && <p className="mt-1 text-xs text-muted-foreground">{copy.finishCorrections}</p>}
          {actionableItems.length > 0 && items.length > actionableItems.length && (
            <p className="mt-1 text-xs text-muted-foreground">{copy.skipped}</p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" onClick={onDiscard} className="font-semibold">
            <X className="mr-2 h-4 w-4" />
            {copy.cancel}
          </Button>
          <Button 
            onClick={handleConfirm} 
            loading={saving} 
            disabled={saving || actionableItems.length === 0}
            data-testid="pdf-import-confirm" 
            className="btn-premium font-semibold shadow-md"
          >
            <Save className="mr-2 h-4 w-4" />
            {hasCorrections ? copy.openCorrections : isRetry ? copy.retry : copy.confirm}
          </Button>
        </div>
      </div>
    </fieldset>
  )
}

function MetricCard({ label, value, tone }: { label: string; value: number; tone: 'default' | 'success' | 'warning' | 'danger' }) {
  const toneClasses = {
    default: 'border-border/70 bg-background/75 text-foreground',
    success: 'border-success/25 bg-success/10 text-success',
    warning: 'border-warning/25 bg-warning/10 text-warning',
    danger: 'border-destructive/20 bg-destructive/10 text-destructive',
  }

  return (
    <div className={`rounded-[24px] border p-4 ${toneClasses[tone]}`}>
      <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-display font-semibold">{value}</p>
    </div>
  )
}

