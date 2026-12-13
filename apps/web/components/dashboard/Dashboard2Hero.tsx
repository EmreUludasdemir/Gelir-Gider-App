import { ArrowDown, ArrowUp } from 'lucide-react'
import type { DashboardSummary } from '@/lib/api'
import { usePreferences } from '@/lib/PreferencesContext'

interface Dashboard2HeroProps {
  summary: DashboardSummary
  budgetUsage: number | null
  overbudgetCount: number
}

export function Dashboard2Hero({ summary, budgetUsage, overbudgetCount }: Dashboard2HeroProps) {
  const { language } = usePreferences()
  const isTurkish = language === 'tr'
  const { balance, income, expense } = summary.totals
  const currency = new Intl.NumberFormat(isTurkish ? 'tr-TR' : 'en-US', {
    style: 'currency',
    currency: 'TRY',
  })
  const isCritical = overbudgetCount > 2 || (budgetUsage !== null && budgetUsage > 1)
  const isWarning = income < expense || overbudgetCount > 0
  const statusTone = isCritical ? 'text-destructive' : isWarning ? 'text-warning' : 'text-success'
  const statusText = overbudgetCount > 0
    ? isTurkish
      ? `${overbudgetCount} kategori bütçe sınırını aştı.`
      : `${overbudgetCount} budget categories are over their limits.`
    : income < expense
      ? isTurkish ? 'Bu ay giderler geliri aştı.' : 'Spending exceeded income this month.'
      : isTurkish ? 'Bu ay gelir gideri karşılıyor.' : 'Income covers spending this month.'

  return (
    <section
      aria-labelledby="dashboard-monthly-summary"
      className="rounded-[28px] border border-border/70 bg-gradient-to-br from-card via-card to-primary/10 p-4 shadow-sm sm:p-6 lg:p-8"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="dashboard-monthly-summary" className="text-base font-semibold text-foreground">
          {isTurkish ? 'Aylık özet' : 'Monthly overview'}
        </h2>
        <p className="text-sm text-muted-foreground">{summary.period.month} {summary.period.year}</p>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-2 min-[360px]:gap-3 md:grid-cols-[1.4fr_1fr_1fr] md:items-stretch">
        <div className="col-span-2 min-w-0 px-1 pb-2 md:col-span-1 md:self-center md:pb-0">
          <dt className="text-sm font-medium text-muted-foreground">{isTurkish ? 'Net bakiye' : 'Net balance'}</dt>
          <dd className="mt-1 font-display text-3xl font-bold leading-tight tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-4xl lg:text-5xl">
            {currency.format(balance)}
          </dd>
        </div>
        <div className="min-w-0 rounded-2xl border border-success/20 bg-success/5 p-2.5 sm:p-4">
          <dt className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <ArrowUp aria-hidden="true" className="h-4 w-4 shrink-0 text-success" />
            {isTurkish ? 'Gelir' : 'Income'}
          </dt>
          <dd className="mt-2 text-base font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-xl">
            {currency.format(income)}
          </dd>
        </div>
        <div className="min-w-0 rounded-2xl border border-destructive/20 bg-destructive/5 p-2.5 sm:p-4">
          <dt className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <ArrowDown aria-hidden="true" className="h-4 w-4 shrink-0 text-destructive" />
            {isTurkish ? 'Gider' : 'Expenses'}
          </dt>
          <dd className="mt-2 text-base font-semibold tabular-nums [overflow-wrap:anywhere] sm:text-xl">
            {currency.format(expense)}
          </dd>
        </div>
      </dl>

      <p className={`mt-4 text-sm font-medium ${statusTone}`}>{statusText}</p>
    </section>
  )
}
