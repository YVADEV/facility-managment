import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useI18n } from '@/lib/i18n.ts'
import { cn } from '@/lib/cn.ts'

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  type = 'button',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'md' | 'sm' | 'icon' }) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
        size === 'md' && 'h-11 px-4 text-sm',
        size === 'sm' && 'h-11 px-3 text-sm',
        size === 'icon' && 'h-11 w-11',
        variant === 'primary' && 'bg-primary text-white hover:bg-primary-hover active:bg-primary-active',
        variant === 'secondary' && 'border border-line bg-surface text-ink hover:bg-surface-2',
        variant === 'ghost' && 'text-subtle hover:bg-surface-2 hover:text-ink',
        variant === 'danger' && 'bg-danger text-white hover:opacity-90',
        className,
      )}
      {...props}
    />
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium text-ink">{label}</span>
      {children}
      {error ? <span className="text-xs text-danger">{error}</span> : hint ? <span className="text-xs text-faint">{hint}</span> : null}
    </label>
  )
}

export const controlClass =
  'h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink outline-none transition-colors duration-150 placeholder:text-faint focus:border-primary'

export function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(controlClass, props.className)} />
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cn(controlClass, 'h-auto min-h-24 py-3', props.className)} />
}

export function SelectInput(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cn(controlClass, props.className)} />
}

export function Dialog({
  open,
  title,
  description,
  onClose,
  children,
  wide,
}: {
  open: boolean
  title: string
  description?: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  const { t } = useI18n()
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])
  if (!open) return null
  return (
    <dialog
      ref={ref}
      className={cn('modal', wide && 'wide')}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="flex max-h-[inherit] flex-col">
        <div className="flex items-start justify-between gap-4 px-6 pt-6">
          <div>
            <h2 id={titleId} className="text-xl leading-7 font-semibold tracking-tight">{title}</h2>
            {description ? <p className="mt-1 text-sm text-subtle">{description}</p> : null}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('common.close')}>×</Button>
        </div>
        <div className="overflow-y-auto px-6 pt-4 pb-6">{children}</div>
      </div>
    </dialog>
  )
}

export function Drawer({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useI18n()
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])
  if (!open) return null
  return (
    <dialog ref={ref} className="drawer" aria-labelledby={titleId} onClose={onClose} onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="flex h-full max-h-[inherit] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <h2 id={titleId} className="text-lg leading-6 font-semibold">{title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('common.close')}>×</Button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </dialog>
  )
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-11 w-full items-center justify-between gap-4 rounded-xl text-left"
    >
      <span className="text-sm text-ink">{label}</span>
      <span className={cn('relative h-7 w-12 rounded-full transition-colors duration-150', checked ? 'bg-primary' : 'bg-line')}>
        <span className={cn('absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white transition-transform duration-150', checked && 'translate-x-5')} />
      </span>
    </button>
  )
}
