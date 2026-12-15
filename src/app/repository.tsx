import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { isSupabaseConfigured } from '@/lib/supabase/client.ts'
import { openDemoRepository } from '@/lib/demo/repository.ts'
import { createSupabaseRepository } from '@/lib/supabase/repository.ts'
import type { EstateRepository } from '@/lib/data/types.ts'
import { usePrefs } from '@/stores/prefs.ts'
import { useSession } from '@/stores/session.ts'
import { Button } from '@/components/ui/primitives.tsx'
import { AppError } from '@/lib/errors.ts'

const RepoContext = createContext<EstateRepository | null>(null)
const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 10_000, retry: 1, refetchOnWindowFocus: false } },
})

export function useRepository(): EstateRepository {
  const repo = useContext(RepoContext)
  if (!repo) throw new Error('Repository missing')
  return repo
}

export function useInvalidate() {
  const queryClient = useQueryClient()
  return async () => {
    await queryClient.invalidateQueries({ queryKey: ['workspace'] })
  }
}

function ThemeSync() {
  const theme = usePrefs((state) => state.theme)
  const locale = usePrefs((state) => state.locale)
  useEffect(() => {
    const root = document.documentElement
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      root.classList.toggle('dark', dark)
      root.lang = locale
      const meta = document.querySelector('meta[name="theme-color"]')
      meta?.setAttribute('content', dark ? '#0B1018' : '#F5F7FA')
    }
    apply()
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme, locale])
  return null
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [repo, setRepo] = useState<EstateRepository | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ready = useSession((state) => state.ready)

  useEffect(() => {
    let cancelled = false
    const open = isSupabaseConfigured() ? createSupabaseRepository() : openDemoRepository()
    open
      .then(async (next) => {
        if (cancelled) return
        setRepo(next)
        const token = useSession.getState().token
        const session = await next.restore(token)
        if (!cancelled) useSession.getState().setReady(session)
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof AppError ? reason.message : 'Nu am putut deschide aplicația.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <QueryClientProvider client={client}>
      <ThemeSync />
      <Toaster position="top-center" richColors closeButton />
      {error ? (
        <div className="grid min-h-dvh place-items-center bg-canvas px-6">
          <div className="max-w-md rounded-2xl border border-line bg-surface p-6">
            <h1 className="text-xl font-semibold">Estate OS</h1>
            <p className="mt-2 text-sm text-subtle">{error}</p>
            <Button className="mt-4" onClick={() => window.location.reload()}>Reîncarcă</Button>
          </div>
        </div>
      ) : !repo || !ready ? (
        <div className="grid min-h-dvh place-items-center bg-canvas text-sm text-subtle">Se încarcă</div>
      ) : (
        <RepoContext.Provider value={repo}>{children}</RepoContext.Provider>
      )}
    </QueryClientProvider>
  )
}
