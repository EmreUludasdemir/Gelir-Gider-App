'use client'

import Link from 'next/link'
import { Bell, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { getSmartNotifications, type SmartNotification } from '@/lib/api'
import { billDetailPath, billsPath } from '@/lib/bill-routes'
import type { Language } from '@/lib/types'

const actionLinks = new Map([
  ['/budgets', '/dashboard/budgets'],
  ['/goals', '/dashboard/goals'],
  ['/transactions', '/dashboard/transactions'],
  ['/dashboard', '/dashboard'],
])

function notificationHref({ actionUrl, data }: SmartNotification) {
  if (actionUrl === '/bills') {
    return billDetailPath(data?.billId) ?? billsPath
  }
  if (actionUrl && /^\/transactions\/[\w-]+$/.test(actionUrl)) {
    return '/dashboard/transactions'
  }
  return actionUrl ? actionLinks.get(actionUrl) : undefined
}

function NotificationFeed({ tr, close }: { tr: boolean; close: () => void }) {
  const [items, setItems] = useState<SmartNotification[]>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const timeout = window.setTimeout(() => controller.abort(), 15_000)
    getSmartNotifications(controller.signal)
      .then((notifications) => {
        if (active) setItems(notifications)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
      .finally(() => window.clearTimeout(timeout))
    return () => {
      active = false
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [attempt])

  if (failed) {
    return (
      <div className="p-4">
        <p role="alert" className="text-sm text-destructive">
          {tr ? 'Bildirimler yüklenemedi.' : 'Could not load notifications.'}
        </p>
        <button type="button" className="mt-2 min-h-11 rounded-lg border border-border px-3 text-sm"
          onClick={() => {
            setFailed(false)
            setAttempt((value) => value + 1)
          }}
        >
          {tr ? 'Tekrar dene' : 'Try again'}
        </button>
      </div>
    )
  }

  if (!items?.length) {
    return (
      <p role="status" className="p-4 text-sm text-muted-foreground">
        {!items
          ? tr ? 'Bildirimler yükleniyor…' : 'Loading notifications…'
          : tr ? 'Şu anda bildirim yok.' : 'No notifications right now.'}
      </p>
    )
  }

  return (
    <ul className="divide-y divide-border">
      {items.map((item) => {
        const href = notificationHref(item)
        return (
          <li key={item.id} className="flex gap-3 p-4">
            <span aria-hidden="true" className="shrink-0">{item.icon}</span>
            <div className="min-w-0 break-words">
              <h3 className="text-sm font-semibold">{item.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{item.message}</p>
              {href && (
                <Link href={href} onClick={close} className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-primary underline"
                  aria-label={`${tr ? 'İlgili sayfayı aç' : 'Open related page'} · ${item.title}`}
                >
                  {tr ? 'İlgili sayfayı aç' : 'Open related page'}
                </Link>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function NotificationBell({ language }: { language: Language }) {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const tr = language === 'tr'
  const title = tr ? 'Bildirimler' : 'Notifications'

  useEffect(() => {
    const element = dialog.current
    if (!open || !element) return
    element.showModal()
    return () => element.close()
  }, [open])

  const close = () => {
    dialog.current?.close()
    setOpen(false)
  }

  return (
    <>
      <button type="button" aria-label={title} title={title} aria-haspopup="dialog" onClick={() => setOpen(true)}
        className="flex min-h-11 min-w-11 items-center justify-center rounded-xl p-2.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
      </button>
      {open && (
        <dialog ref={dialog} aria-labelledby={titleId}
          className="m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl bg-card text-foreground shadow-2xl backdrop:bg-black/50"
          onCancel={(event) => {
            event.preventDefault()
            close()
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) close()
          }}
        >
          <div>
            <header className="sticky top-0 flex items-center justify-between gap-2 border-b border-border bg-card px-4 py-2">
              <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
              <button type="button" onClick={close} aria-label={tr ? 'Bildirimleri kapat' : 'Close notifications'}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-muted"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </header>
            <NotificationFeed tr={tr} close={close} />
          </div>
        </dialog>
      )}
    </>
  )
}
