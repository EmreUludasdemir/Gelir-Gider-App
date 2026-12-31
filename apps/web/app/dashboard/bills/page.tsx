'use client'

import Link from 'next/link'
import { useState } from 'react'
import useSWR from 'swr'
import { Button } from '@/components/ui/Button'
import { Select } from '@/components/ui/Select'
import { fetcher, type Bill } from '@/lib/api'
import { billDetailPath } from '@/lib/bill-routes'
import { usePreferences } from '@/lib/PreferencesContext'

interface BillPage {
  data: Bill[]
  meta: { page: number; totalPages: number }
}

export default function BillsPage() {
  const { language } = usePreferences()
  const tr = language === 'tr'
  const locale = tr ? 'tr-TR' : 'en-US'
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('all')
  const query = new URLSearchParams({ page: String(page) })
  if (filter !== 'all') query.set('isPaid', filter)

  const { data, error, isValidating, mutate } = useSWR<BillPage>(`/bills?${query}`, fetcher, {
    shouldRetryOnError: false,
  })
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' })

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
            {tr ? 'Faturalar' : 'Bills'}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {tr ? 'Tutarları, son ödeme tarihlerini ve ödeme durumlarını inceleyin.'
              : 'Review amounts, due dates, and payment status.'}
          </p>
          <Link href="/dashboard/bills/new"
            className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            {tr ? 'Fatura ekle' : 'Add bill'}
          </Link>
        </div>
        <div className="sm:w-52">
          <Select
            label={tr ? 'Ödeme durumu' : 'Payment status'}
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value)
              setPage(1)
            }}
          >
            <option value="all">{tr ? 'Tümü' : 'All'}</option>
            <option value="false">{tr ? 'Ödenmemiş' : 'Unpaid'}</option>
            <option value="true">{tr ? 'Ödendi' : 'Paid'}</option>
          </Select>
        </div>
      </header>

      <section aria-label={tr ? 'Fatura listesi' : 'Bill list'} className="rounded-2xl border border-border bg-card">
        {error ? (
          <div className="space-y-3 p-5">
            <p role="alert" className="text-sm text-destructive">
              {tr ? 'Faturalar yüklenemedi.' : 'Could not load bills.'}
            </p>
            <Button type="button" variant="outline" size="sm" className="min-h-11" loading={isValidating}
              onClick={() => void mutate().catch(() => undefined)}
            >
              {tr ? 'Tekrar dene' : 'Try again'}
            </Button>
          </div>
        ) : !data || data.data.length === 0 ? (
          <p role="status" className="p-5 text-sm text-muted-foreground">
            {data
              ? (tr ? 'Bu görünümde fatura yok.' : 'No bills in this view.')
              : (tr ? 'Faturalar yükleniyor…' : 'Loading bills…')}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {data.data.map((bill) => {
              const href = billDetailPath(bill.id)
              return (
                <li key={bill.id} className="flex flex-wrap items-start justify-between gap-x-5 gap-y-2 px-4 py-4 sm:px-5">
                  <div className="min-w-0 flex-1 basis-32 break-words">
                    <h2 className="font-semibold text-foreground">
                      {href ? <Link href={href} className="underline decoration-primary/50 underline-offset-4 hover:text-primary">
                        {bill.name}
                      </Link> : bill.name}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {tr ? 'Son ödeme' : 'Due'}{' '}
                      <time dateTime={bill.dueDate}>{dateFormat.format(new Date(bill.dueDate))}</time>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums text-foreground">
                      {new Intl.NumberFormat(locale, { style: 'currency', currency: bill.currency }).format(bill.amount)}
                    </p>
                    <p className={bill.isPaid ? 'text-sm text-success' : 'text-sm text-muted-foreground'}>
                      {bill.isPaid ? (tr ? 'Ödendi' : 'Paid') : (tr ? 'Ödenmemiş' : 'Unpaid')}
                    </p>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        {!error && data && (page > 1 || data.meta.totalPages > 1) && (
          <nav aria-label={tr ? 'Fatura sayfaları' : 'Bill pages'}
            className="flex flex-wrap items-center justify-between gap-2 border-t border-border p-3"
          >
            <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              {tr ? 'Önceki' : 'Previous'}
            </Button>
            <span className="text-sm tabular-nums text-muted-foreground">
              {data.meta.page} / {Math.max(data.meta.page, data.meta.totalPages)}
            </span>
            <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={page >= data.meta.totalPages}
              onClick={() => setPage(page + 1)}
            >
              {tr ? 'Sonraki' : 'Next'}
            </Button>
          </nav>
        )}
      </section>
    </div>
  )
}
