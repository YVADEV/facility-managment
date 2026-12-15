import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { useRepository } from '@/app/repository.tsx'
import { Button, Field, TextInput } from '@/components/ui/primitives.tsx'
import { isAppError } from '@/lib/errors.ts'
import { useI18n } from '@/lib/i18n.ts'
import { DEMO_EMAIL, DEMO_PASSWORD } from '@/lib/demo/seed.ts'
import { useSession } from '@/stores/session.ts'

function Frame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-canvas px-4 py-10">
      <div className="w-full max-w-md rounded-3xl border border-line bg-surface p-8">
        <div className="mb-6 flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary font-semibold text-white">E</span>
          <span className="text-lg font-semibold">Estate OS</span>
        </div>
        <h1 className="text-[30px] leading-[38px] font-semibold tracking-tight">{title}</h1>
        <div className="mt-6">{children}</div>
      </div>
    </div>
  )
}

export function LoginPage() {
  const { t } = useI18n()
  const repo = useRepository()
  const navigate = useNavigate()
  const session = useSession((state) => state.session)
  const [email, setEmail] = useState(repo.mode === 'demo' ? DEMO_EMAIL : '')
  const [password, setPassword] = useState(repo.mode === 'demo' ? DEMO_PASSWORD : '')
  const [error, setError] = useState('')
  if (session) return <Navigate to="/app" replace />
  async function submit(event: FormEvent) {
    event.preventDefault()
    setError('')
    try {
      const next = await repo.signIn(email, password)
      useSession.getState().setSession(next)
      navigate('/app')
    } catch (reason) {
      setError(isAppError(reason) ? reason.message : t('auth.invalid'))
    }
  }
  return (
    <Frame title={t('auth.login')}>
      <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
        <Field label={t('auth.email')}><TextInput type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></Field>
        <Field label={t('auth.password')}><TextInput type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></Field>
        {error ? <p className="text-sm text-danger" role="alert">{error}</p> : null}
        <Button type="submit">{t('auth.login')}</Button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        <Link className="text-primary" to="/forgot-password">{t('auth.forgot')}</Link>
        <Link className="text-primary" to="/register">{t('auth.register')}</Link>
      </div>
      {repo.mode === 'demo' ? (
        <div className="mt-6 rounded-2xl bg-primary-soft p-4 text-sm">
          <p className="font-medium text-primary">{t('auth.demoHint')}</p>
          <p className="mt-1 text-subtle">{t('auth.demoBody')}</p>
          <p className="mt-2 font-medium">{DEMO_EMAIL}</p>
          <p>{DEMO_PASSWORD}</p>
        </div>
      ) : null}
    </Frame>
  )
}

export function RegisterPage() {
  const { t } = useI18n()
  const repo = useRepository()
  const navigate = useNavigate()
  const session = useSession((state) => state.session)
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', organizationName: '' })
  if (session) return <Navigate to="/app" replace />
  async function submit(event: FormEvent) {
    event.preventDefault()
    try {
      const next = await repo.signUp(form)
      useSession.getState().setSession(next)
      navigate('/app')
    } catch (reason) {
      toast.error(isAppError(reason) ? reason.message : t('error.title'))
    }
  }
  return (
    <Frame title={t('auth.register')}>
      <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
        <Field label={t('auth.firstName')}><TextInput value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} required /></Field>
        <Field label={t('auth.lastName')}><TextInput value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} /></Field>
        <Field label={t('auth.email')}><TextInput type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required /></Field>
        <Field label={t('auth.password')}><TextInput type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required /></Field>
        <Field label={t('auth.organization')}><TextInput value={form.organizationName} onChange={(event) => setForm({ ...form, organizationName: event.target.value })} required /></Field>
        <Button type="submit">{t('auth.register')}</Button>
      </form>
      <Link className="mt-4 inline-block text-sm text-primary" to="/login">{t('auth.hasAccount')}</Link>
    </Frame>
  )
}

export function ForgotPasswordPage() {
  const { t } = useI18n()
  const repo = useRepository()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    const result = await repo.requestPasswordReset(email)
    if (result.status === 'unknown') {
      toast.error(t('auth.resetMissing'))
      return
    }
    if (result.status === 'demo' && result.token) {
      navigate(`/reset-password?email=${encodeURIComponent(email)}&token=${encodeURIComponent(result.token)}`)
      return
    }
    toast.success(t('auth.resetDone'))
  }
  return (
    <Frame title={t('auth.forgot')}>
      <p className="mb-4 text-sm text-subtle">{t('auth.resetBody')}</p>
      <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
        <Field label={t('auth.email')}><TextInput type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></Field>
        <Button type="submit">{t('common.next')}</Button>
      </form>
    </Frame>
  )
}

export function ResetPasswordPage() {
  const { t } = useI18n()
  const repo = useRepository()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [password, setPassword] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    try {
      await repo.resetPassword({ email: params.get('email') ?? '', token: params.get('token') ?? '', password })
      toast.success(t('auth.resetDone'))
      navigate('/login')
    } catch (reason) {
      toast.error(isAppError(reason) ? reason.message : t('error.title'))
    }
  }
  return (
    <Frame title={t('auth.resetTitle')}>
      <form className="grid gap-3" onSubmit={(event) => void submit(event)}>
        <Field label={t('auth.newPassword')}><TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} required /></Field>
        <Button type="submit">{t('common.save')}</Button>
      </form>
    </Frame>
  )
}
