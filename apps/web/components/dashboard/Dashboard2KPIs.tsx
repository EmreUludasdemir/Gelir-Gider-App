import { Percent, PieChart, Repeat, AlertTriangle, Calendar, type LucideIcon } from 'lucide-react'
import { usePreferences } from '@/lib/PreferencesContext'

interface Dashboard2KPIsProps {
  savingsRate: number | null
  budgetUsage: number | null
  recurringLoad: number | null
  hasBudgetData: boolean
  hasExpenses: boolean
  budgetsLoading: boolean
  subscriptionsLoading: boolean
  upcomingCount: number | null
  riskyCategoriesCount: number | null
}

interface KPICardProps {
  title: string
  value: string
  subtitle?: string
  icon: LucideIcon
  tone?: 'default' | 'success' | 'warning' | 'danger'
}

function KPICard({ title, value, subtitle, icon: Icon, tone = 'default' }: KPICardProps) {
  const tones = {
    default: 'text-primary bg-primary/10 border-primary/20',
    success: 'text-success bg-success/10 border-success/20',
    warning: 'text-warning bg-warning/10 border-warning/20',
    danger: 'text-destructive bg-destructive/10 border-destructive/20',
  }

  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-2xl border border-border/60 bg-card p-3 shadow-sm last:col-span-2 sm:p-4 sm:last:col-span-1">
      <div className="flex items-center gap-2">
        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${tones[tone]}`}>
          <Icon aria-hidden="true" className="h-4 w-4" />
        </div>
        <p className="text-sm font-semibold text-muted-foreground">{title}</p>
      </div>
      <div>
        <p className="font-display text-xl font-semibold tabular-nums text-foreground [overflow-wrap:anywhere]">{value}</p>
        {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}
      </div>
    </div>
  )
}

export function Dashboard2KPIs(props: Dashboard2KPIsProps) {
  const { language } = usePreferences()
  const { savingsRate, budgetUsage, recurringLoad, hasBudgetData, hasExpenses } = props
  const isTurkish = language === 'tr'
  const percent = new Intl.NumberFormat(isTurkish ? 'tr-TR' : 'en-US', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })

  const unavailable = isTurkish ? 'Hesaplanamadı' : 'Unavailable'
  const loading = isTurkish ? 'Yükleniyor…' : 'Loading…'
  const recurringRatioLoading = hasExpenses && props.subscriptionsLoading
  const savingsSubtitle = savingsRate === null
    ? (isTurkish ? 'Bu ay gelir kaydı yok' : 'No income this month')
    : (isTurkish ? 'Toplam gelirin payı' : 'Of total income')
  const savingsTone = savingsRate === null
    ? 'default'
    : savingsRate >= 0.2 ? 'success' : savingsRate < 0 ? 'danger' : 'default'
  const budgetTone = budgetUsage === null
    ? 'default'
    : budgetUsage > 1 ? 'danger' : budgetUsage > 0.8 ? 'warning' : 'success'
  const budgetSubtitle = hasBudgetData
    ? (isTurkish ? 'Aylık bütçe limiti yok' : 'No monthly budget limit')
    : (isTurkish ? 'Bütçe verisi yüklenemedi' : 'Budget data could not load')
  const recurringSubtitle = hasExpenses
    ? (isTurkish ? 'Abonelik verisi yüklenemedi' : 'Subscription data could not load')
    : (isTurkish ? 'Bu ay gider kaydı yok' : 'No expenses this month')

  return (
    <section aria-labelledby="dashboard-supporting-metrics">
      <h2 id="dashboard-supporting-metrics" className="mb-3 text-base font-semibold text-foreground">
        {isTurkish ? 'Diğer göstergeler' : 'Other indicators'}
      </h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-5">
        <KPICard
          title={isTurkish ? 'Tasarruf oranı' : 'Savings rate'}
          value={savingsRate === null ? unavailable : percent.format(savingsRate)}
          subtitle={savingsSubtitle}
          icon={Percent}
          tone={savingsTone}
        />

        <KPICard
          title={isTurkish ? 'Bütçe kullanımı' : 'Budget usage'}
          value={budgetUsage === null ? (props.budgetsLoading ? loading : unavailable) : percent.format(budgetUsage)}
          subtitle={budgetUsage !== null ? (isTurkish ? 'Aylık bütçeler' : 'Monthly budgets') : props.budgetsLoading ? undefined : budgetSubtitle}
          icon={PieChart}
          tone={budgetTone}
        />
        <KPICard
          title={isTurkish ? 'Düzenli gider payı' : 'Recurring costs'}
          value={recurringLoad === null ? (recurringRatioLoading ? loading : unavailable) : percent.format(recurringLoad)}
          subtitle={recurringLoad !== null ? (isTurkish ? 'Aylık giderlerin payı' : 'Of monthly expenses') : (recurringRatioLoading ? undefined : recurringSubtitle)}
          icon={Repeat}
          tone={recurringLoad !== null && recurringLoad > 0.5 ? 'warning' : 'default'}
        />
        <KPICard
          title={isTurkish ? 'Yaklaşan ödemeler' : 'Upcoming payments'}
          value={props.upcomingCount?.toString() ?? (props.subscriptionsLoading ? loading : '—')}
          icon={Calendar}
          tone="default"
        />
        <KPICard
          title={isTurkish ? 'Bütçe uyarıları' : 'Budget alerts'}
          value={props.riskyCategoriesCount?.toString() ?? (props.budgetsLoading ? loading : '—')}
          subtitle={props.riskyCategoriesCount === null ? undefined : (isTurkish ? '%70 ve üzeri kullanım veya limit aşımı' : 'At least 70% used or over limit')}
          icon={AlertTriangle}
          tone={props.riskyCategoriesCount === null ? 'default' : props.riskyCategoriesCount > 0 ? 'warning' : 'success'}
        />
      </div>
    </section>
  )
}
