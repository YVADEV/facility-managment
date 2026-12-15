import { useState } from 'react'
import { toast } from 'sonner'
import { useInvalidate, useRepository } from '@/app/repository.tsx'
import { PageHeader } from '@/components/shared.tsx'
import { Button, Field, SelectInput, TextInput } from '@/components/ui/primitives.tsx'
import { useI18n } from '@/lib/i18n.ts'
import { parseRateToE6 } from '@/lib/money.ts'
import { bucharestToday } from '@/lib/dates.ts'
import { exportCsv } from '@/lib/export.ts'
import { usePrefs } from '@/stores/prefs.ts'
import { useSession } from '@/stores/session.ts'
import { useWorkspace } from '@/features/workspace/useWorkspace.ts'
import type { Locale, Role, Theme } from '@/types/domain.ts'

export function SettingsPage() {
  const { t, locale } = useI18n()
  const data = useWorkspace().data
  const repo = useRepository()
  const invalidate = useInvalidate()
  const session = useSession((state) => state.session)
  const setLocale = usePrefs((state) => state.setLocale)
  const setTheme = usePrefs((state) => state.setTheme)
  const theme = usePrefs((state) => state.theme)
  const [section, setSection] = useState('profile')
  const [profile, setProfile] = useState({ firstName: session?.firstName ?? '', lastName: session?.lastName ?? '', phone: '' })
  const [org, setOrg] = useState(session?.organizationName ?? '')
  const [rate, setRate] = useState('4.9700')
  const [invite, setInvite] = useState({ email: '', firstName: '', lastName: '', role: 'viewer' as Role })
  const [tempPassword, setTempPassword] = useState<string | null>(null)
  const [passwords, setPasswords] = useState({ current: '', next: '' })
  if (!data || !session) return null
  const sections = [
    ['profile', 'settings.profile'],
    ['organization', 'settings.organization'],
    ['currency', 'settings.currency'],
    ['notifications', 'settings.notifications'],
    ['categories', 'settings.categories'],
    ['users', 'settings.users'],
    ['appearance', 'settings.appearance'],
    ['export', 'settings.export'],
    ['security', 'settings.security'],
  ] as const

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_minmax(0,1fr)]">
      <PageHeader title={t('settings.title')} />
      <nav className="lg:col-start-1 lg:row-start-2" aria-label={t('settings.title')}>
        {sections.map(([id, key]) => (
          <button key={id} type="button" className={`flex h-11 w-full items-center rounded-xl px-3 text-left text-sm ${section === id ? 'bg-primary-soft font-medium text-primary' : 'text-subtle'}`} onClick={() => setSection(id)}>{t(key)}</button>
        ))}
      </nav>
      <div className="rounded-2xl border border-line bg-surface p-5 lg:col-start-2 lg:row-start-2">
        {section === 'profile' ? (
          <form className="grid max-w-md gap-3" onSubmit={(event) => { event.preventDefault(); void repo.updateProfile(profile).then(() => { toast.success(t('settings.saved')); return invalidate() }) }}>
            <Field label={t('auth.firstName')}><TextInput value={profile.firstName} onChange={(event) => setProfile({ ...profile, firstName: event.target.value })} /></Field>
            <Field label={t('auth.lastName')}><TextInput value={profile.lastName} onChange={(event) => setProfile({ ...profile, lastName: event.target.value })} /></Field>
            <Field label={t('common.phone')}><TextInput value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} /></Field>
            <Button type="submit">{t('common.save')}</Button>
          </form>
        ) : null}
        {section === 'organization' && session.role === 'owner' ? (
          <form className="grid max-w-md gap-3" onSubmit={(event) => { event.preventDefault(); void repo.updateOrganization(org).then(invalidate) }}>
            <Field label={t('auth.organization')}><TextInput value={org} onChange={(event) => setOrg(event.target.value)} /></Field>
            <Button type="submit">{t('common.save')}</Button>
          </form>
        ) : null}
        {section === 'currency' ? (
          <form className="grid max-w-md gap-3" onSubmit={(event) => {
            event.preventDefault()
            const rateE6 = parseRateToE6(rate)
            void repo.updateSettings({ reportingCurrency: data.settings.reportingCurrency, locale }).then(async () => {
              if (rateE6 && session.role === 'owner') await repo.saveExchangeRate(bucharestToday(), rateE6)
              toast.success(t('settings.saved'))
              await invalidate()
            })
          }}>
            <Field label={t('settings.reporting')}>
              <SelectInput value={data.settings.reportingCurrency} onChange={(event) => void repo.updateSettings({ reportingCurrency: event.target.value as 'RON' | 'EUR' }).then(invalidate)}>
                <option>RON</option><option>EUR</option>
              </SelectInput>
            </Field>
            <Field label={t('settings.language')}>
              <SelectInput value={locale} onChange={(event) => { const next = event.target.value as Locale; setLocale(next); void repo.updateSettings({ locale: next }) }}>
                <option value="ro">Română</option>
                <option value="en">English</option>
              </SelectInput>
            </Field>
            <Field label={t('settings.rate')}><TextInput value={rate} onChange={(event) => setRate(event.target.value)} /></Field>
            <p className="text-xs text-faint">Europe/Bucharest · ro-RO</p>
            <Button type="submit">{t('common.save')}</Button>
          </form>
        ) : null}
        {section === 'notifications' ? (
          <div className="grid gap-3">
            <p className="text-sm text-subtle">{t('settings.emailOff')}</p>
            {data.notificationPreferences.map((pref) => (
              <label key={pref.id} className="flex h-11 items-center justify-between text-sm">
                <span>{pref.type}</span>
                <input type="checkbox" checked={pref.enabled} onChange={(event) => void repo.updateNotificationPreference(pref.type, { enabled: event.target.checked }).then(invalidate)} />
              </label>
            ))}
          </div>
        ) : null}
        {section === 'categories' ? (
          <div className="grid gap-2">
            {data.categories.map((category) => <p key={category.id} className="text-sm">{locale === 'ro' ? category.nameRo : category.nameEn}</p>)}
          </div>
        ) : null}
        {section === 'users' && session.role === 'owner' ? (
          <div className="grid gap-4">
            {data.members.map((member) => <p key={member.id} className="text-sm">{data.profiles.find((profile) => profile.id === member.userId)?.email} · {t(`role.${member.role}`)}</p>)}
            <form className="grid max-w-md gap-3" onSubmit={(event) => {
              event.preventDefault()
              void repo.inviteMember({ ...invite, propertyIds: data.properties.map((property) => property.id) }).then((result) => {
                setTempPassword(result.temporaryPassword)
                return invalidate()
              })
            }}>
              <Field label={t('auth.email')}><TextInput value={invite.email} onChange={(event) => setInvite({ ...invite, email: event.target.value })} required /></Field>
              <Field label={t('auth.firstName')}><TextInput value={invite.firstName} onChange={(event) => setInvite({ ...invite, firstName: event.target.value })} /></Field>
              <Field label={t('role.viewer')}>
                <SelectInput value={invite.role} onChange={(event) => setInvite({ ...invite, role: event.target.value as Role })}>
                  <option value="manager">{t('role.manager')}</option>
                  <option value="viewer">{t('role.viewer')}</option>
                </SelectInput>
              </Field>
              <Button type="submit">{t('settings.invite')}</Button>
            </form>
            {tempPassword ? <p className="rounded-xl bg-warning-soft p-3 text-sm">{tempPassword}</p> : null}
          </div>
        ) : null}
        {section === 'appearance' ? (
          <div className="flex gap-2">
            {(['light', 'dark', 'system'] as Theme[]).map((item) => <Button key={item} variant={theme === item ? 'primary' : 'secondary'} onClick={() => { setTheme(item); void repo.updateSettings({ theme: item }) }}>{t(`settings.${item}`)}</Button>)}
          </div>
        ) : null}
        {section === 'export' ? (
          <Button onClick={() => exportCsv('estate-os-tranzactii.csv', [['id', 'title', 'amount'], ...data.expenses.map((expense) => [expense.id, expense.title, String(expense.amountMinor / 100)])])}>{t('finance.csv')}</Button>
        ) : null}
        {section === 'security' ? (
          <form className="grid max-w-md gap-3" onSubmit={(event) => { event.preventDefault(); void repo.changePassword(passwords.current, passwords.next).then(() => toast.success(t('settings.saved'))) }}>
            <Field label={t('auth.currentPassword')}><TextInput type="password" value={passwords.current} onChange={(event) => setPasswords({ ...passwords, current: event.target.value })} /></Field>
            <Field label={t('auth.newPassword')}><TextInput type="password" value={passwords.next} onChange={(event) => setPasswords({ ...passwords, next: event.target.value })} /></Field>
            <Button type="submit">{t('settings.password')}</Button>
            {repo.mode === 'demo' ? <Button type="button" variant="danger" onClick={() => void repo.resetDemo().then(() => window.location.assign('/login'))}>{t('settings.resetDemo')}</Button> : null}
            {repo.mode === 'demo' ? <p className="text-xs text-subtle">{t('settings.resetWarn')}</p> : null}
          </form>
        ) : null}
      </div>
    </div>
  )
}
