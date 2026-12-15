import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { bucharestToday, parseIso } from '@/lib/dates.ts'
import type { PropertySelection } from '@/lib/filters.ts'

const today = parseIso(bucharestToday())

interface SelectionState {
  selection: PropertySelection
  year: number
  month: number
  setSelection: (selection: PropertySelection) => void
  setMonth: (year: number, month: number) => void
}

export const useSelection = create<SelectionState>()(
  persist(
    (set) => ({
      selection: { mode: 'all' },
      year: today.year,
      month: today.month,
      setSelection: (selection) => set({ selection }),
      setMonth: (year, month) => set({ year, month }),
    }),
    { name: 'estate-os-selection' },
  ),
)
