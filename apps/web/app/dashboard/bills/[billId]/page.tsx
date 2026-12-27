'use client'

import Link from 'next/link'
import useSWR from 'swr'
import { Button } from '@/components/ui/Button'
import { ApiError, fetcher, type Bill } from '@/lib/api'
import { billDetailPath, billsPath } from '@/lib/bill-routes'
import { usePreferences } from '@/lib/PreferencesContext'

export default function BillDetailPage({ params }: { params: { billId: string } }) {
  const { language } = usePreferences()
  const tr = language === 'tr'
  const locale = tr ? 'tr-TR' : 'en-US'
  const { billId } = params
  const validId = !!billDetailPath(billId)
  const { data: bill, error, isValidating, mutate } = useSWR<Bill, ApiError>(
    validId ? `/bills/${billId}` : null,
    fetcher,
    { shouldRetryOnError: false },
  )
  const missing = !validId || error?.status === 404

  return (
    <div className="space-y-5">
      <Link href={billsPath} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">
        {tr ? 'Faturalara dön' : 'Back to bills'}
      </Link>

      <h1 className="break-words font-display text-3xl font-semibold tracking-tight text-foreground">
        {!error && bill ? bill.name : (tr ? 'Fatura ayrıntıları' : 'Bill details')}
      </h1>
      <section aria-label={tr ? 'Fatura bilgileri' : 'Bill information'}
        className="rounded-2xl border border-border bg-card p-5"
      >
        {missing ? (
          <p role="alert" className="text-sm text-muted-foreground">
            {tr ? 'Fatura bulunamadı.' : 'Bill not found.'}
          </p>
        ) : error ? (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-destructive">
              {tr ? 'Fatura yüklenemedi.' : 'Could not load the bill.'}
            </p>
            <Button type="button" variant="outline" size="sm" className="min-h-11" loading={isValidating}
              onClick={() => void mutate().catch(() => undefined)}
            >
              {tr ? 'Tekrar dene' : 'Try again'}
            </Button>
          </div>
        ) : !bill ? (
          <p role="status" className="text-sm text-muted-foreground">
            {tr ? 'Fatura yükleniyor…' : 'Loading bill…'}
          </p>
        ) : (
          <dl className="grid gap-5 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-muted-foreground">{tr ? 'Tutar' : 'Amount'}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {new Intl.NumberFormat(locale, { style: 'currency', currency: bill.currency }).format(bill.amount)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">{tr ? 'Son ödeme' : 'Due date'}</dt>
              <dd className="mt-1 font-semibold text-foreground">
                <time dateTime={bill.dueDate}>
                  {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(bill.dueDate))}
                </time>
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">{tr ? 'Ödeme durumu' : 'Payment status'}</dt>
              <dd className="mt-1 font-semibold text-foreground">
                {bill.isPaid ? (tr ? 'Ödendi' : 'Paid') : (tr ? 'Ödenmemiş' : 'Unpaid')}
              </dd>
            </div>
            {bill.categoryLabel && (
              <div>
                <dt className="text-sm text-muted-foreground">{tr ? 'Kategori' : 'Category'}</dt>
                <dd className="mt-1 break-words text-foreground">{bill.categoryLabel}</dd>
              </div>
            )}
            {bill.notes && (
              <div className="sm:col-span-2">
                <dt className="text-sm text-muted-foreground">{tr ? 'Not' : 'Note'}</dt>
                <dd className="mt-1 whitespace-pre-wrap break-words text-foreground">{bill.notes}</dd>
              </div>
            )}
          </dl>
        )}
      </section>
    </div>
  )
}
