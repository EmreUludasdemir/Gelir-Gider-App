'use client'

import Link from 'next/link'
import { useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { Button } from '@/components/ui/Button'
import { ApiError, fetcher, markBillAsPaid, type Bill } from '@/lib/api'
import { billDetailPath, billsPath, isBillRelatedCacheKey } from '@/lib/bill-routes'
import { usePreferences } from '@/lib/PreferencesContext'

export default function BillDetailPage({ params }: { params: { billId: string } }) {
  return <BillDetail key={params.billId} billId={params.billId} />
}

function BillDetail({ billId }: { billId: string }) {
  const { language } = usePreferences()
  const tr = language === 'tr'
  const locale = tr ? 'tr-TR' : 'en-US'
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [saved, setSaved] = useState(false)
  const { mutate: mutateRelated } = useSWRConfig()
  const detailPath = billDetailPath(billId)
  const { data: bill, error, isValidating, mutate } = useSWR<Bill, ApiError>(
    detailPath ? `/bills/${billId}` : null,
    fetcher,
    { shouldRetryOnError: false },
  )
  const missing = !detailPath || error?.status === 404

  async function confirmPaymentStatus() {
    if (!bill || bill.isPaid || saving) return
    setSaving(true)
    setSaveError(false)
    try {
      await mutate(() => markBillAsPaid(billId), { revalidate: false })
      setConfirming(false)
      setSaved(true)
    } catch {
      setSaveError(true)
      return
    } finally {
      setSaving(false)
    }

    // Clear cached views even when they are not mounted, so returning to the list fetches fresh data.
    void mutateRelated(isBillRelatedCacheKey, undefined, { revalidate: true, throwOnError: false })
  }

  return (
    <div className="space-y-5">
      <Link href={billsPath} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">
        {tr ? 'Faturalara dön' : 'Back to bills'}
      </Link>

      <h1 className="break-words font-display text-3xl font-semibold tracking-tight text-foreground">
        {!error && bill ? bill.name : (tr ? 'Fatura ayrıntıları' : 'Bill details')}
      </h1>
      {!error && bill && detailPath && (
        <Link href={`${detailPath}/edit`} className="inline-flex min-h-11 items-center font-medium text-primary underline">
          {tr ? 'Faturayı düzenle' : 'Edit bill'}
        </Link>
      )}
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
        {!error && bill && !bill.isPaid && (
          <div className="mt-5 space-y-3 border-t border-border pt-4">
            <Button type="button" variant="outline" size="sm" className="min-h-11"
              aria-expanded={confirming} disabled={saving}
              onClick={() => {
                setConfirming(!confirming)
                setSaveError(false)
              }}
            >
              {confirming
                ? (tr ? 'Vazgeç' : 'Cancel')
                : (tr ? 'Ödendi olarak işaretle' : 'Mark as paid')}
            </Button>
            {confirming && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {tr ? 'Daha önce yaptığınız ödemeyi kaydedin. Bu işlem para transferi başlatmaz.'
                    : 'Record a payment you already made. This action does not transfer money.'}
                </p>
                {saveError && (
                  <p role="alert" className="text-sm text-destructive">
                    {tr ? 'Ödeme durumu kaydedilemedi. Tekrar deneyin.'
                      : 'Could not save the payment status. Try again.'}
                  </p>
                )}
                <Button type="button" size="sm" className="min-h-11" loading={saving}
                  onClick={() => void confirmPaymentStatus()}
                >
                  {saving ? (tr ? 'Kaydediliyor…' : 'Saving…') : (tr ? 'Ödemeyi kaydet' : 'Record payment')}
                </Button>
              </div>
            )}
          </div>
        )}
        {!error && bill && <p role="status" className={saved ? 'mt-4 text-sm font-medium text-success' : 'sr-only'}>
          {saved && (tr ? 'Fatura ödendi olarak işaretlendi.' : 'Bill marked as paid.')}
        </p>}
      </section>
    </div>
  )
}
