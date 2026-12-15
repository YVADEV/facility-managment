export type PropertySelection = { mode: 'all' } | { mode: 'some'; ids: string[] }

export function matchesSelection(propertyId: string, selection: PropertySelection): boolean {
  if (selection.mode === 'all') return true
  if (selection.ids.length === 0) return true
  return selection.ids.includes(propertyId)
}

export function selectionKey(selection: PropertySelection): string {
  if (selection.mode === 'all' || selection.ids.length === 0) return 'all'
  return [...selection.ids].sort().join(',')
}

export function normalizeSelection(ids: string[], allIds: string[]): PropertySelection {
  const unique = [...new Set(ids)].filter((id) => allIds.includes(id))
  if (unique.length === 0 || unique.length === allIds.length) return { mode: 'all' }
  return { mode: 'some', ids: unique }
}
