'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR, { useSWRConfig } from 'swr'
import { Button } from '@/components/ui/Button'
import { ApiError, fetcher, updateBill, type Bill, type BillChanges } from '@/lib/api'
import { billDetailPath, billsPath, isBillRelatedCacheKey } from '@/lib/bill-routes'
import { usePreferences } from '@/lib/PreferencesContext'
import { BillForm } from '../../BillForm'

export default function EditBillPage({ params }: { params: { billId: string } }) {
  const { billId } = params
  const router = useRouter()
  const { language } = usePreferences()
  const tr = language === 'tr'
  const detailPath = billDetailPath(billId)
  const { mutate: mutateRelated } = useSWRConfig()
  const { data: bill, error, isValidating, mutate } = useSWR<Bill, ApiError>(
    detailPath ? `/bills/${billId}` : null,
    fetcher,
    { shouldRetryOnError: false },
  )
  const missing = !detailPath || error?.status === 404

  if (detailPath && bill && !missing) {
    async function save(changes: BillChanges) {
      if (Object.keys(changes).length) {
        await mutate(() => updateBill(billId, changes), { revalidate: false })
        void mutateRelated(isBillRelatedCacheKey, undefined, { revalidate: true, throwOnError: false })
      }
      router.replace(detailPath ?? billsPath)
    }

    return <BillForm key={billId} bill={bill} backPath={detailPath} onSave={save} />
  }

  return (
    <div className="max-w-2xl space-y-5">
      <Link href={detailPath ?? billsPath} className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline">
        {detailPath
          ? (tr ? 'Fatura ayrıntılarına dön' : 'Back to bill details')
          : (tr ? 'Faturalara dön' : 'Back to bills')}
      </Link>
      <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground">
        {tr ? 'Faturayı düzenle' : 'Edit bill'}
      </h1>
      {missing ? (
        <p role="alert" className="text-sm text-muted-foreground">{tr ? 'Fatura bulunamadı.' : 'Bill not found.'}</p>
      ) : error ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">{tr ? 'Fatura yüklenemedi.' : 'Could not load the bill.'}</p>
          <Button type="button" variant="outline" size="sm" className="min-h-11" loading={isValidating}
            onClick={() => void mutate().catch(() => undefined)}
          >
            {tr ? 'Tekrar dene' : 'Try again'}
          </Button>
        </div>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">{tr ? 'Fatura yükleniyor…' : 'Loading bill…'}</p>
      )}
    </div>
  )
}
