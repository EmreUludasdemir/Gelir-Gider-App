import { Percent, PieChart, Repeat, AlertTriangle, Calendar, type LucideIcon } from 'lucide-react'
import { usePreferences } from '@/lib/PreferencesContext'

interface Dashboard2KPIsProps {
  savingsRate: number
  budgetUsage: number
  recurringLoad: number
  upcomingCount: number
  riskyCategoriesCount: number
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
  const isTurkish = language === 'tr'
  const percent = new Intl.NumberFormat(isTurkish ? 'tr-TR' : 'en-US', {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })

  return (
    <section aria-labelledby="dashboard-supporting-metrics">
      <h2 id="dashboard-supporting-metrics" className="mb-3 text-base font-semibold text-foreground">
        {isTurkish ? 'Diğer göstergeler' : 'Other indicators'}
      </h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-5">
        <KPICard
          title={isTurkish ? 'Tasarruf oranı' : 'Savings rate'}
          value={percent.format(props.savingsRate)}
          subtitle={isTurkish ? 'Toplam gelirin payı' : 'Of total income'}
          icon={Percent}
          tone={props.savingsRate >= 0.2 ? 'success' : props.savingsRate > 0 ? 'default' : 'danger'}
        />

        <KPICard
          title={isTurkish ? 'Bütçe kullanımı' : 'Budget usage'}
          value={percent.format(props.budgetUsage)}
          icon={PieChart}
          tone={props.budgetUsage > 1 ? 'danger' : props.budgetUsage > 0.8 ? 'warning' : 'success'}
        />
        <KPICard
          title={isTurkish ? 'Düzenli gider payı' : 'Recurring costs'}
          value={percent.format(props.recurringLoad)}
          subtitle={isTurkish ? 'Aylık giderlerin payı' : 'Of monthly expenses'}
          icon={Repeat}
          tone={props.recurringLoad > 0.5 ? 'warning' : 'default'}
        />
        <KPICard
          title={isTurkish ? 'Yaklaşan ödemeler' : 'Upcoming payments'}
          value={props.upcomingCount.toString()}
          icon={Calendar}
          tone="default"
        />
        <KPICard
          title={isTurkish ? 'Bütçe uyarıları' : 'Budget alerts'}
          value={props.riskyCategoriesCount.toString()}
          subtitle={isTurkish ? 'Kullanım %70 ve üzeri' : 'Usage of 70% or more'}
          icon={AlertTriangle}
          tone={props.riskyCategoriesCount > 0 ? 'warning' : 'success'}
        />
      </div>
    </section>
  )
}
