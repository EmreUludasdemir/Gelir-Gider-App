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
