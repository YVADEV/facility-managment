import { useQuery } from '@tanstack/react-query'
import { monthBounds, shiftMonth } from '@/lib/dates.ts'
import { matchesSelection, type PropertySelection } from '@/lib/filters.ts'
import { useRepository } from '@/app/repository.tsx'
import { useSelection } from '@/stores/selection.ts'
import { useSession } from '@/stores/session.ts'
import type { Workspace } from '@/lib/data/types.ts'
import type { Property } from '@/types/domain.ts'

export function defaultRange(year: number, month: number): { from: string; to: string } {
  const start = shiftMonth(year, month, -11)
  const end = shiftMonth(year, month, 2)
  return { from: monthBounds(start.year, start.month).from, to: monthBounds(end.year, end.month).to }
}

export function useWorkspace(range?: { from: string; to: string }) {
  const repo = useRepository()
  const session = useSession((state) => state.session)
  const year = useSelection((state) => state.year)
  const month = useSelection((state) => state.month)
  const window = range ?? defaultRange(year, month)
  return useQuery({
    queryKey: ['workspace', session?.organizationId, session?.userId, window.from, window.to],
    enabled: Boolean(session),
    queryFn: () => repo.getWorkspace(window),
  })
}

export function visibleProperties(workspace: Workspace | undefined, selection: PropertySelection): Property[] {
  if (!workspace) return []
  return workspace.properties.filter((property) => !property.archivedAt && matchesSelection(property.id, selection))
}

export function propertyScope(properties: Property[], selection: PropertySelection): string[] | null {
  if (selection.mode === 'all' || selection.ids.length === 0) return properties.map((property) => property.id)
  return selection.ids.filter((id) => properties.some((property) => property.id === id))
}
