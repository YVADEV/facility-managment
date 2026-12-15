import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { SessionInfo } from '@/lib/data/types.ts'

interface SessionState {
  token: string | null
  session: SessionInfo | null
  ready: boolean
  setReady: (session: SessionInfo | null) => void
  setSession: (session: SessionInfo | null) => void
}

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      token: null,
      session: null,
      ready: false,
      setReady: (session) => set({ session, token: session?.token ?? null, ready: true }),
      setSession: (session) => set({ session, token: session?.token ?? null, ready: true }),
    }),
    {
      name: 'estate-os-session',
      partialize: (state) => ({ token: state.token }),
    },
  ),
)
