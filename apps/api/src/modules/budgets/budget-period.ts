export function normalizeBudgetPeriod(period: string): 'weekly' | 'monthly' | 'yearly' {
  return period === 'weekly' || period === 'yearly' ? period : 'monthly';
}

export function getBudgetPeriods(now: Date) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const monday = now.getDate() - ((now.getDay() + 6) % 7);

  return {
    weekly: { gte: new Date(year, month, monday), lt: new Date(year, month, monday + 7) },
    monthly: { gte: new Date(year, month, 1), lt: new Date(year, month + 1, 1) },
    yearly: { gte: new Date(year, 0, 1), lt: new Date(year + 1, 0, 1) },
  };
}
