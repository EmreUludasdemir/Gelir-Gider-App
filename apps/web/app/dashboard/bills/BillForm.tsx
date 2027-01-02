'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import type { Bill, BillChanges, CreateBillInput, Currency, BillFrequency } from '@/lib/api'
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

type BillFormProps = { backPath: string } & (
  | { bill?: undefined; onSave: (input: CreateBillInput) => Promise<void> }
  | { bill: Bill; onSave: (input: BillChanges) => Promise<void> }
)

export function BillForm(props: BillFormProps) {
  const { language, currency: preferredCurrency } = usePreferences()
  const tr = language === 'tr'
  // Keep defaults and PATCH comparisons tied to the same snapshot during SWR revalidation.
  const [initial] = useState(props.bill)
  const initialDate = initial?.dueDate.slice(0, 10)
  const title = initial ? (tr ? 'Faturayı düzenle' : 'Edit bill') : (tr ? 'Yeni fatura' : 'New bill')
  const categoryOptions: { value: string; label: string }[] = categories.map(({ id, label }) => ({ value: id, label }))
  const frequencyOptions: { value: string; label: string }[] = frequencies.map(
    ({ value, ...labels }) => ({ value, label: labels[language] }),
  )
  if (initial && !categoryOptions.some(({ value }) => value === initial.categoryId)) {
    categoryOptions.unshift({ value: initial.categoryId ?? '', label: initial.categoryLabel || (tr ? 'Kategorisiz' : 'Uncategorized') })
  }
  if (initial && !frequencyOptions.some(({ value }) => value === initial.frequency)) {
    frequencyOptions.unshift({ value: initial.frequency ?? '', label: tr ? 'Mevcut tekrar sıklığı' : 'Current schedule' })
  }
  const saveError = initial
    ? (tr ? 'Değişiklikler kaydedilemedi. Tekrar deneyin.' : 'Could not save changes. Try again.')
    : (tr ? 'Fatura kaydı doğrulanamadı. Tekrar denemeden önce fatura listesini kontrol edin.'
      : 'Could not confirm the save. Check the bills list before trying again.')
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
    const unchangedAmount = initial && rawAmount === String(initial.amount)
    const validAmount = /^\d+(?:[.,]\d{1,2})?$/.test(rawAmount) && Number.isFinite(amount)
    if (!validAmount && !unchangedAmount) {
      setError('amount')
      return
    }
    if (!dueDate) {
      setError('fields')
      return
    }

    setError(undefined)
    setSaving(true)
    try {
      if (props.bill && initial) {
        const changes: BillChanges = {}
        if (name !== initial.name.trim()) changes.name = name
        if (amount !== Number(initial.amount)) changes.amount = amount
        if (dueDate !== initialDate) changes.dueDate = dueDate
        if (frequency && frequency !== initial.frequency) changes.frequency = frequency
        if (category && category.id !== initial.categoryId) {
          changes.categoryId = category.id
          changes.categoryLabel = category.label
        }
        await props.onSave(changes)
      } else if (!props.bill && currency && frequency && category) {
        await props.onSave({
          name, amount, dueDate, currency, frequency,
          categoryId: category.id, categoryLabel: category.label,
        })
      } else {
        setError('fields')
        setSaving(false)
      }
    } catch {
      setError('save')
      setSaving(false)
    }
  }

  return (
    <div className="max-w-2xl space-y-5">
      <Link href={props.backPath} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">
        {initial ? (tr ? 'Fatura ayrıntılarına dön' : 'Back to bill details') : (tr ? 'Faturalara dön' : 'Back to bills')}
      </Link>
      <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
        {title}
      </h1>
      <form onSubmit={submit} aria-label={title}
        className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
      >
        {(error === 'save' || error === 'fields') && (
          <p role="alert" className="text-sm text-destructive">
            {error === 'save'
              ? saveError
              : (tr ? 'Tüm zorunlu alanları doldurun.' : 'Complete all required fields.')}
          </p>
        )}
        <fieldset disabled={saving} className="grid min-w-0 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input name="name" label={tr ? 'Fatura adı' : 'Bill name'} maxLength={100} defaultValue={initial?.name} required
              error={error === 'name' ? (tr ? 'Fatura adını girin.' : 'Enter a bill name.') : undefined}
            />
          </div>
          <Input name="amount" inputMode="decimal" label={tr ? 'Tutar' : 'Amount'} defaultValue={initial?.amount} required
            error={error === 'amount'
              ? (tr ? 'Sıfır veya daha büyük, en fazla iki ondalıklı bir tutar girin.'
                : 'Enter zero or a positive amount with up to two decimal places.')
              : undefined}
          />
          {initial ? (
            <Input label={tr ? 'Para birimi' : 'Currency'} value={initial.currency} readOnly />
          ) : (
            <Select name="currency" label={tr ? 'Para birimi' : 'Currency'} defaultValue={preferredCurrency} required
              options={currencies.map((value) => ({ value, label: value }))}
            />
          )}
          <Input name="dueDate" type="date" label={tr ? 'Son ödeme tarihi' : 'Due date'}
            defaultValue={initialDate} required
          />
          <Select name="frequency" label={tr ? 'Tekrar sıklığı' : 'Repeat'}
            defaultValue={initial ? initial.frequency ?? '' : 'once'} required={!initial} options={frequencyOptions}
          />
          <div className="sm:col-span-2">
            <Select name="categoryId" label={tr ? 'Kategori' : 'Category'}
              defaultValue={initial ? initial.categoryId ?? '' : 'utilities'} required={!initial} options={categoryOptions}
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
