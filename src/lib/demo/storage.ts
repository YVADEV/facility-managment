import type { Database } from '@/types/domain.ts'

export const DEMO_STORAGE_KEY = 'estate-os-demo-v1'

export type LoadedDatabase = Database | null | 'corrupt'

export function loadDatabase(): LoadedDatabase {
  if (typeof localStorage === 'undefined') return null
  const raw = localStorage.getItem(DEMO_STORAGE_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Database
    if (!parsed || parsed.schemaVersion !== 1 || !Array.isArray(parsed.properties)) return 'corrupt'
    return parsed
  } catch {
    return 'corrupt'
  }
}

export function saveDatabase(db: Database): void {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(db))
}

export function clearDatabase(): void {
  if (typeof localStorage === 'undefined') return
  localStorage.removeItem(DEMO_STORAGE_KEY)
}
