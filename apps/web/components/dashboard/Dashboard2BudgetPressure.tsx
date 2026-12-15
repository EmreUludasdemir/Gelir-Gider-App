import { Budget } from '@/lib/api'
import { formatCurrency } from '@/lib/utils'
import { AlertCircle, CheckCircle2, AlertTriangle } from 'lucide-react'
import { usePreferences } from '@/lib/PreferencesContext'
import { getBudgetPressure } from '@/lib/dashboard-budgets'

interface Dashboard2BudgetPressureProps {
  budgets: Budget[]
}

export function Dashboard2BudgetPressure({ budgets }: Dashboard2BudgetPressureProps) {
  const { language } = usePreferences()
  const isTurkish = language === 'tr'
  if (budgets.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {isTurkish ? 'Henüz bütçe oluşturulmadı.' : 'No budgets have been created yet.'}
      </p>
    )
  }

  const enrichedBudgets = budgets.map(budget => ({ ...budget, ...getBudgetPressure(budget) }))
  const safeCount = enrichedBudgets.filter(b => b.status === 'safe').length
  const watchCount = enrichedBudgets.filter(b => b.status === 'watch').length
  const overCount = enrichedBudgets.filter(b => b.status === 'over').length

  const topRisks = enrichedBudgets
    .filter(b => b.status !== 'safe')
    .sort((a, b) => {
      if (a.usage === null && b.usage === null) return b.spent - a.spent
      if (a.usage === null) return -1
      if (b.usage === null) return 1
      return b.usage - a.usage
    })
    .slice(0, 3)

  const percent = new Intl.NumberFormat(isTurkish ? 'tr-TR' : 'en-US', { style: 'percent' })
  const topRisk = topRisks[0]
  let recommendation = isTurkish ? 'Bütçe uyarısı yok.' : 'No budget alerts.'
  if (overCount > 0) {
    recommendation = isTurkish
      ? `${overCount} kategori bütçe limitini aştı.`
      : `${overCount} ${overCount === 1 ? 'category is' : 'categories are'} over budget.`
  } else if (topRisk && topRisk.usage !== null) {
    const usage = percent.format(topRisk.usage)
    recommendation = isTurkish
      ? `${topRisk.categoryLabel} bütçesinin ${usage} kadarı kullanıldı.`
      : `${topRisk.categoryLabel} has used ${usage} of its budget.`
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-muted-foreground">{recommendation}</p>

      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <div className="flex flex-col items-center justify-center rounded-2xl bg-success/10 p-2 sm:p-4 border border-success/20">
          <CheckCircle2 className="h-6 w-6 text-success mb-2" />
          <span className="text-2xl font-bold text-success">{safeCount}</span>
          <span className="text-center text-xs font-semibold text-success/80">{isTurkish ? 'Güvenli' : 'Safe'}</span>
        </div>
        <div className="flex flex-col items-center justify-center rounded-2xl bg-warning/10 p-2 sm:p-4 border border-warning/20">
          <AlertTriangle className="h-6 w-6 text-warning mb-2" />
          <span className="text-2xl font-bold text-warning">{watchCount}</span>
          <span className="text-center text-xs font-semibold text-warning/80">{isTurkish ? 'Takipte' : 'Watch'}</span>
        </div>
        <div className="flex flex-col items-center justify-center rounded-2xl bg-destructive/10 p-2 sm:p-4 border border-destructive/20">
          <AlertCircle className="h-6 w-6 text-destructive mb-2" />
          <span className="text-2xl font-bold text-destructive">{overCount}</span>
          <span className="text-center text-xs font-semibold text-destructive/80">{isTurkish ? 'Limit aşıldı' : 'Over limit'}</span>
        </div>
      </div>

      {topRisks.length > 0 && (
        <div className="space-y-3 pt-2">
          <h4 className="text-xs font-bold uppercase sm:tracking-wider text-muted-foreground">{isTurkish ? 'Bütçe uyarıları' : 'Budget alerts'}</h4>
          {topRisks.map(b => (
            <div key={b.id} className="flex items-center flex-wrap justify-between gap-2 rounded-xl border border-border/40 p-3">
              <div className="flex items-center gap-3 min-w-0 flex-1 pr-2">
                <span aria-hidden="true" className="text-2xl shrink-0">📊</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-foreground truncate">{b.categoryLabel}</p>
                  <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                    {formatCurrency(b.spent)} / {formatCurrency(b.limitAmount)}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-bold ${b.status === 'over' ? 'bg-destructive/10 text-destructive' : 'bg-warning/10 text-warning'}`}>
                  {b.usage === null ? (isTurkish ? 'Sıfır limit aşıldı' : 'Zero limit exceeded') : percent.format(b.usage)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
