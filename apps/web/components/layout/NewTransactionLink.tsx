'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Plus } from 'lucide-react'
import { usePreferences } from '@/lib/PreferencesContext'
import { useTranslation } from '@/lib/translations'
import { NEW_TRANSACTION_HREF, TRANSACTIONS_PATH } from '@/lib/transaction-entry'

export function NewTransactionLink({ floating = false }: { floating?: boolean }) {
  const pathname = usePathname()
  const { language } = usePreferences()
  const { t } = useTranslation(language)

  // The transactions page already has an in-page form toggle.
  if (floating && pathname === TRANSACTIONS_PATH) return null

  return (
    <Link
      href={NEW_TRANSACTION_HREF}
      className={floating
        ? 'fab focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 md:hidden'
        : 'hidden items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 md:inline-flex'}
    >
      <Plus aria-hidden="true" className={floating ? 'h-6 w-6' : 'h-4 w-4'} />
      <span className={floating ? 'sr-only' : undefined}>{t('add_transaction')}</span>
    </Link>
  )
}
