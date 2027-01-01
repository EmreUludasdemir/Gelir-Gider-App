'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, useState, type FormEvent } from 'react'
import { useSWRConfig } from 'swr'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { createBill, type Currency, type BillFrequency } from '@/lib/api'
import { billDetailPath, billsPath, isBillRelatedCacheKey } from '@/lib/bill-routes'
import { getExpenseCategories } from '@/lib/categories'
import { usePreferences } from '@/lib/PreferencesContext'

const currencies: Currency[] = ['TRY', 'USD', 'EUR']
const categories = getExpenseCategories()
const frequencies = [
  { value: 'once', tr: 'Bir kez', en: 'Once' },
  { value: 'weekly', tr: 'Haftalık', en: 'Weekly' },
  { value: 'monthly', tr: 'Aylık', en: 'Monthly' },
  { value: 'yearly', tr: 'Yıllık', en: 'Yearly' },
] satisfies { value: BillFrequency; tr: string; en: string }[]

export default function NewBillPage() {
  const { language, currency: preferredCurrency } = usePreferences()
  const tr = language === 'tr'
  const router = useRouter()
  const { mutate } = useSWRConfig()
  const attemptKeys = useRef(new Map<string, string>())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<'name' | 'amount' | 'fields' | 'save'>()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return

    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    const rawAmount = String(form.get('amount') ?? '').trim()
    const amount = Number(rawAmount.replace(',', '.'))
    const dueDate = String(form.get('dueDate') ?? '')
    const currency = currencies.find((value) => value === form.get('currency'))
    const frequency = frequencies.find(({ value }) => value === form.get('frequency'))?.value
    const category = categories.find(({ id }) => id === form.get('categoryId'))

    if (!name) {
      setError('name')
      return
    }
    if (!/^\d+(?:[.,]\d{1,2})?$/.test(rawAmount) || !Number.isFinite(amount)) {
      setError('amount')
      return
    }
    if (!dueDate || !currency || !frequency || !category) {
      setError('fields')
      return
    }

    setError(undefined)
    setSaving(true)
    let bill
    try {
      const payload = { name, amount, dueDate, currency, frequency,
        categoryId: category.id, categoryLabel: category.label }
      const signature = JSON.stringify(payload)
      const key = attemptKeys.current.get(signature) ?? crypto.randomUUID()
      attemptKeys.current.set(signature, key)
      bill = await createBill(payload, key)
    } catch {
      setError('save')
      setSaving(false)
      return
    }

    void mutate(isBillRelatedCacheKey, undefined, { revalidate: true, throwOnError: false })
    router.replace(billDetailPath(bill.id) ?? billsPath)
  }

  return (
    <div className="max-w-2xl space-y-5">
      <Link href={billsPath} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">
        {tr ? 'Faturalara dön' : 'Back to bills'}
      </Link>
      <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
        {tr ? 'Yeni fatura' : 'New bill'}
      </h1>
      <form onSubmit={submit} aria-label={tr ? 'Yeni fatura' : 'New bill'}
        className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
      >
        {(error === 'save' || error === 'fields') && (
          <p role="alert" className="text-sm text-destructive">
            {error === 'save'
              ? (tr ? 'Fatura kaydı doğrulanamadı. Tekrar denemeden önce fatura listesini kontrol edin.'
                : 'Could not confirm the save. Check the bills list before trying again.')
              : (tr ? 'Tüm zorunlu alanları doldurun.' : 'Complete all required fields.')}
          </p>
        )}
        <fieldset disabled={saving} className="grid min-w-0 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input name="name" label={tr ? 'Fatura adı' : 'Bill name'} maxLength={100} required
              error={error === 'name' ? (tr ? 'Fatura adını girin.' : 'Enter a bill name.') : undefined}
            />
          </div>
          <Input name="amount" inputMode="decimal" label={tr ? 'Tutar' : 'Amount'} required
            error={error === 'amount'
              ? (tr ? 'Sıfır veya daha büyük, en fazla iki ondalıklı bir tutar girin.'
                : 'Enter zero or a positive amount with up to two decimal places.')
              : undefined}
          />
          <Select name="currency" label={tr ? 'Para birimi' : 'Currency'} defaultValue={preferredCurrency} required
            options={currencies.map((value) => ({ value, label: value }))}
          />
          <Input name="dueDate" type="date" label={tr ? 'Son ödeme tarihi' : 'Due date'} required />
          <Select name="frequency" label={tr ? 'Tekrar sıklığı' : 'Repeat'} defaultValue="once" required
            options={frequencies.map(({ value, ...labels }) => ({ value, label: labels[language] }))}
          />
          <div className="sm:col-span-2">
            <Select name="categoryId" label={tr ? 'Kategori' : 'Category'} defaultValue="utilities" required
              options={categories.map(({ id, label }) => ({ value: id, label }))}
            />
          </div>
        </fieldset>
        <Button type="submit" loading={saving} className="min-h-11">
          {saving ? (tr ? 'Kaydediliyor…' : 'Saving…') : (tr ? 'Faturayı kaydet' : 'Save bill')}
        </Button>
      </form>
    </div>
  )
}
