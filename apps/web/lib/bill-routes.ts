export const billsPath = '/dashboard/bills'

export function billDetailPath(id: unknown): string | undefined {
  // The API reserves these routes for aggregates rather than bill records.
  if (typeof id !== 'string' || !/^[\w-]+$/.test(id) || id === 'upcoming' || id === 'statistics') {
    return undefined
  }

  return `${billsPath}/${id}`
}
