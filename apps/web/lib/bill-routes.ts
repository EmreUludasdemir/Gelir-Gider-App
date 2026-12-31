export const billsPath = '/dashboard/bills'

export function billDetailPath(id: unknown): string | undefined {
  // Reserve the API aggregate paths and the web creation route.
  if (typeof id !== 'string' || !/^[\w-]+$/.test(id) || id === 'upcoming' || id === 'statistics' || id === 'new') {
    return undefined
  }

  return `${billsPath}/${id}`
}

export function isBillRelatedCacheKey(key: unknown): boolean {
  return typeof key === 'string' && (
    key.startsWith('/bills?') || key.startsWith('/bills/upcoming?') ||
    key.startsWith('/transactions/cash-flow?') || key === '/analytics/action-feed'
  )
}
