import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Locale, Theme } from '@/types/domain.ts'

interface PrefsState {
  locale: Locale
  theme: Theme
  sidebarCollapsed: boolean
  setLocale: (locale: Locale) => void
  setTheme: (theme: Theme) => void
  toggleSidebar: () => void
}

export const usePrefs = create<PrefsState>()(
  persist(
    (set) => ({
      locale: 'ro',
      theme: 'system',
      sidebarCollapsed: false,
      setLocale: (locale) => set({ locale }),
      setTheme: (theme) => set({ theme }),
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
    }),
    { name: 'estate-os-prefs' },
  ),
)
