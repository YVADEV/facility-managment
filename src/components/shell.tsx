import { Bell, Building, CalendarDays, Folder, House, LogOut, Menu, Settings, Wallet, Wrench } from 'lucide-react'
import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { motion, useReducedMotion } from 'framer-motion'
import { useRepository } from '@/app/repository.tsx'
import { cn } from '@/lib/cn.ts'
import { useI18n } from '@/lib/i18n.ts'
import { usePrefs } from '@/stores/prefs.ts'
import { useSession } from '@/stores/session.ts'
import { Button } from '@/components/ui/primitives.tsx'
import { GlobalDialogs } from '@/features/dialogs/GlobalDialogs.tsx'
import { useWorkspace } from '@/features/workspace/useWorkspace.ts'

const primary = [
  { to: '/app', key: 'nav.home', icon: House, end: true },
  { to: '/app/properties', key: 'nav.properties', icon: Building, end: false },
  { to: '/app/calendar', key: 'nav.calendar', icon: CalendarDays, end: false },
  { to: '/app/finances', key: 'nav.finances', icon: Wallet, end: false },
  { to: '/app/maintenance', key: 'nav.maintenance', icon: Wrench, end: false },
  { to: '/app/documents', key: 'nav.documents', icon: Folder, end: false },
] as const

export function AppShell() {
  const { t } = useI18n()
  const collapsed = usePrefs((state) => state.sidebarCollapsed)
  const toggle = usePrefs((state) => state.toggleSidebar)
  const session = useSession((state) => state.session)
  const repo = useRepository()
  const navigate = useNavigate()
  const reduce = useReducedMotion()
  const calendar = useLocation().pathname.startsWith('/app/calendar')
  const mainClass = calendar
    ? 'flex min-h-0 w-full flex-1 flex-col px-3 py-3 md:px-5'
    : 'mx-auto w-full max-w-[1440px] px-4 py-6 md:px-8'
  const [more, setMore] = useState(false)
  const [notes, setNotes] = useState(false)
  const notifications = useWorkspace()
  const unread = notifications.data?.notifications.filter((item) => !item.readAt).length ?? 0

  async function logout() {
    await repo.signOut()
    useSession.getState().setSession(null)
    navigate('/login')
  }

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <aside className={cn('fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface lg:flex', collapsed ? 'w-[76px]' : 'w-[232px]')}>
        <div className="flex h-16 items-center gap-2 px-4">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-sm font-semibold text-white">E</span>
          {collapsed ? null : <span className="font-semibold tracking-tight">{t('app.name')}</span>}
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3" aria-label="Principal">
          {primary.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} title={t(item.key)} className={({ isActive }) => cn('flex h-11 items-center gap-3 rounded-xl px-3 text-sm', isActive ? 'bg-primary-soft font-medium text-primary' : 'text-subtle hover:bg-surface-2')}>
              <item.icon size={18} />
              {collapsed ? null : t(item.key)}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-2 px-3 pb-4">
          {repo.mode === 'demo' && !collapsed ? <p className="rounded-xl bg-primary-soft px-3 py-2 text-xs font-medium text-primary">{t('app.demo')}</p> : null}
          <button type="button" className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-subtle hover:bg-surface-2" onClick={() => setNotes(true)}>
            <Bell size={18} />
            {collapsed ? null : <span className="flex-1 text-left">{t('notif.title')}</span>}
            {unread ? <span className="rounded-full bg-danger px-1.5 text-xs text-white">{unread}</span> : null}
          </button>
          <NavLink to="/app/settings" className={({ isActive }) => cn('flex h-11 items-center gap-3 rounded-xl px-3 text-sm', isActive ? 'bg-primary-soft font-medium text-primary' : 'text-subtle hover:bg-surface-2')}>
            <Settings size={18} />
            {collapsed ? null : t('nav.settings')}
          </NavLink>
          <button type="button" className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-surface-2" onClick={() => toggle()}>
            <span className="grid h-8 w-8 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary">{session?.firstName.slice(0, 1)}</span>
            {collapsed ? null : <span className="min-w-0"><span className="block truncate font-medium">{session?.firstName} {session?.lastName}</span><span className="block truncate text-xs text-subtle">{session?.email}</span></span>}
          </button>
          <button type="button" className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-subtle hover:bg-surface-2" onClick={() => void logout()}>
            <LogOut size={18} />
            {collapsed ? null : t('nav.logout')}
          </button>
        </div>
      </aside>
      <div className={cn(calendar ? 'flex h-dvh flex-col overflow-hidden pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0' : 'pb-24 lg:pb-0', collapsed ? 'lg:pl-[76px]' : 'lg:pl-[232px]')}>
        {reduce ? (
          <main className={mainClass}>
            <Outlet />
          </main>
        ) : (
          <motion.main className={mainClass} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>
            <Outlet />
          </motion.main>
        )}
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Mobil">
        <div className="grid grid-cols-5">
          {primary.slice(0, 4).map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn('flex h-16 flex-col items-center justify-center gap-1 text-[11px]', isActive ? 'font-medium text-primary' : 'text-subtle')}>
              <item.icon size={18} />
              {t(item.key)}
            </NavLink>
          ))}
          <button type="button" className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] text-subtle" onClick={() => setMore(true)}>
            <Menu size={18} />
            {t('nav.more')}
          </button>
        </div>
      </nav>
      {more ? (
        <div className="fixed inset-0 z-50 bg-ink/40 lg:hidden" onClick={() => setMore(false)}>
          <div className="absolute inset-x-0 bottom-0 rounded-t-3xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]" onClick={(event) => event.stopPropagation()}>
            {[primary[4], primary[5]].map((item) => (
              <NavLink key={item.to} to={item.to} onClick={() => setMore(false)} className="flex h-11 items-center gap-3 rounded-xl px-3 text-sm">{<item.icon size={18} />}{t(item.key)}</NavLink>
            ))}
            <NavLink to="/app/settings" onClick={() => setMore(false)} className="flex h-11 items-center gap-3 rounded-xl px-3 text-sm"><Settings size={18} />{t('nav.settings')}</NavLink>
          </div>
        </div>
      ) : null}
      {notes ? (
        <div className="fixed inset-0 z-50 bg-ink/40" onClick={() => setNotes(false)}>
          <div className="absolute top-4 right-4 w-[min(420px,calc(100%-2rem))] rounded-3xl border border-line bg-surface p-4" onClick={(event) => event.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">{t('notif.title')}</h2>
              <Button variant="ghost" onClick={() => void repo.markAllNotificationsRead().then(() => notifications.refetch())}>{t('notif.read')}</Button>
            </div>
            <div className="max-h-96 space-y-2 overflow-auto">
              {(notifications.data?.notifications ?? []).length === 0 ? <p className="text-sm text-subtle">{t('notif.empty')}</p> : notifications.data?.notifications.slice(0, 20).map((item) => (
                <button key={item.id} type="button" className={cn('block w-full rounded-xl px-3 py-2 text-left', item.readAt ? 'text-subtle' : 'bg-primary-soft')} onClick={() => { void repo.markNotificationRead(item.id); navigate(item.href); setNotes(false) }}>
                  <span className="block text-sm font-medium">{item.title}</span>
                  <span className="block text-xs">{item.body}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : null}
      <GlobalDialogs />
    </div>
  )
}
