import { useId, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { usePreferences } from '@/lib/PreferencesContext'
import { useTranslation } from '@/lib/translations'

interface DashboardDataSectionProps {
  kind: 'budget' | 'subscriptions'
  failed: boolean
  validating: boolean
  onRetry: () => void
  children: ReactNode
}

export function DashboardDataSection({ kind, failed, validating, onRetry, children }: DashboardDataSectionProps) {
  const headingId = useId()
  const { language } = usePreferences()
  const { t } = useTranslation(language)
  const isTurkish = language === 'tr'
  const isBudget = kind === 'budget'
  const title = isBudget
    ? (isTurkish ? 'Bütçe durumu' : 'Budget pressure')
    : (isTurkish ? 'Abonelikler' : 'Subscriptions')
  const errorMessage = isBudget
    ? (isTurkish ? 'Bütçe durumu yüklenemedi.' : 'Budget status could not be loaded.')
    : (isTurkish ? 'Abonelik özeti yüklenemedi.' : 'Subscription summary could not be loaded.')
  const hasData = children !== null

  return (
    <section aria-labelledby={headingId} className="flex min-w-0 flex-col gap-4 rounded-3xl border border-border/60 bg-card p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-lg font-bold text-foreground">{title}</h2>
        {hasData && (
          <Link
            href={isBudget ? '/dashboard/budgets' : '/dashboard/subscriptions'}
            className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            {isTurkish ? 'Yönet' : 'Manage'}
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        )}
      </div>
      {failed && (
        <div className="space-y-2 rounded-xl border border-destructive/20 bg-destructive/5 p-3">
          <p role="alert" className="text-sm text-destructive">
            {errorMessage}
            {hasData && (isTurkish ? ' Son alınan veriler gösteriliyor.' : ' Showing the last loaded data.')}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-disabled={validating}
            onClick={() => { if (!validating) onRetry() }}
            className="aria-disabled:cursor-wait aria-disabled:opacity-60"
          >
            {t('retry')}
          </Button>
        </div>
      )}
      <div role="status" className={validating && (failed || !hasData) ? 'text-sm text-muted-foreground' : 'sr-only'}>
        {validating && (failed || !hasData) && (isTurkish ? 'Veriler yükleniyor…' : 'Loading data…')}
      </div>
      {children}
    </section>
  )
}
