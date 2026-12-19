import type { Budget } from './api'

type BudgetAmount = Pick<Budget, 'limitAmount' | 'spent'>

export function getBudgetUsage({ limitAmount, spent = 0 }: BudgetAmount) {
  return limitAmount > 0 ? spent / limitAmount : null
}

export function getBudgetPressure(budget: BudgetAmount) {
  const spent = budget.spent ?? 0
  const usage = getBudgetUsage(budget)
  const status = spent > budget.limitAmount ? 'over' : usage !== null && usage >= 0.7 ? 'watch' : 'safe'

  return { spent, usage, status } as const
}

export const BUDGET_PERIODS = ['weekly', 'monthly', 'yearly'] as const

export function getBudgetPeriod(period: string) {
  return period === 'weekly' || period === 'yearly' ? period : 'monthly'
}

export function summarizeBudgetPeriods(budgets: Budget[]) {
  const totals = {
    weekly: { limitAmount: 0, spent: 0, count: 0, overCount: 0 },
    monthly: { limitAmount: 0, spent: 0, count: 0, overCount: 0 },
    yearly: { limitAmount: 0, spent: 0, count: 0, overCount: 0 },
  }

  for (const budget of budgets) {
    const period = totals[getBudgetPeriod(budget.period)]
    const spent = budget.spent ?? 0
    period.limitAmount += budget.limitAmount
    period.spent += spent
    period.count++
    if (spent > budget.limitAmount) period.overCount++
  }

  return totals
}
