export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () =>
    Math.floor(Math.random() * 16).toString(16),
  )
}

export function stableId(n: number): string {
  return `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
}

export function nowIso(): string {
  return new Date().toISOString()
}
