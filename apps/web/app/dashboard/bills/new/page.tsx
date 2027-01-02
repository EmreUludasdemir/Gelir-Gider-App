'use client'

import { useRouter } from 'next/navigation'
import { useRef } from 'react'
import { useSWRConfig } from 'swr'
import { createBill, type CreateBillInput } from '@/lib/api'
import { billDetailPath, billsPath, isBillRelatedCacheKey } from '@/lib/bill-routes'
import { BillForm } from '../BillForm'

export default function NewBillPage() {
  const router = useRouter()
  const { mutate } = useSWRConfig()
  const attemptKeys = useRef(new Map<string, string>())

  async function save(payload: CreateBillInput) {
    const signature = JSON.stringify(payload)
    const key = attemptKeys.current.get(signature) ?? crypto.randomUUID()
    attemptKeys.current.set(signature, key)
    const bill = await createBill(payload, key)
    void mutate(isBillRelatedCacheKey, undefined, { revalidate: true, throwOnError: false })
    router.replace(billDetailPath(bill.id) ?? billsPath)
  }

  return <BillForm backPath={billsPath} onSave={save} />
}
