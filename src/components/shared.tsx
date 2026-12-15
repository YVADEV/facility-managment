import { Building, Banknote, Droplets, FileText, Flame, Hammer, Landmark, Shield, Trash, Wifi, Zap } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { cn } from '@/lib/cn.ts'
import { formatMoney, formatPercent } from '@/lib/format.ts'
import { useI18n } from '@/lib/i18n.ts'
import { normalizeSelection, type PropertySelection } from '@/lib/filters.ts'
import { useSelection } from '@/stores/selection.ts'
import type { Currency, ExpenseStatus, OccupancyStatus, Property } from '@/types/domain.ts'
import { Button, TextInput } from '@/components/ui/primitives.tsx'

const ICONS: Record<string, ComponentType<{ size?: number }>> = {
  flame: Flame,
  zap: Zap,
  droplets: Droplets,
  wifi: Wifi,
  building: Building,
  trash: Trash,
  hammer: Hammer,
  shield: Shield,
  landmark: Landmark,
  banknote: Banknote,
  file: FileText,
}

export function CurrencyDisplay({ amountMinor, currency, className }: { amountMinor: number | null; currency: Currency; className?: string }) {
  const { locale } = useI18n()
  return <span className={cn('tabular-nums', className)}>{amountMinor == null ? '—' : formatMoney(amountMinor, currency, locale)}</span>
}

export function StatusBadge({ status, partial }: { status: ExpenseStatus | string; partial?: boolean }) {
  const { t } = useI18n()
  const key = `status.${status}` as 'status.paid'
  const known = ['estimated', 'due', 'partial', 'paid', 'overdue', 'cancelled'].includes(status)
  const label = known ? t(key) : status
  const tone =
    status === 'paid' ? 'bg-success-soft text-success'
    : status === 'overdue' ? 'bg-danger-soft text-danger'
    : status === 'estimated' ? 'bg-warning-soft text-warning'
    : 'bg-surface-2 text-subtle'
  return (
    <span className="inline-flex items-center gap-1">
      <span className={cn('inline-flex h-6 items-center rounded-full px-2 text-xs font-medium', tone)}>{label}</span>
      {partial && status !== 'partial' ? <span className="text-xs text-subtle">{t('status.partial')}</span> : null}
    </span>
  )
}

export function ExpenseCategoryIcon({ icon, color, label, size = 'md' }: { icon: string; color: string; label: string; size?: 'sm' | 'md' }) {
  const Icon = ICONS[icon] ?? FileText
  return (
    <span className={cn('grid shrink-0 place-items-center', size === 'sm' ? 'h-5 w-5 rounded-md' : 'h-9 w-9 rounded-lg')} style={{ backgroundColor: `${color}22`, color }} title={label || undefined}>
      <Icon size={size === 'sm' ? 12 : 16} />
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  )
}

export function OccupancyBadge({ status }: { status: OccupancyStatus }) {
  const { t } = useI18n()
  return <span className="inline-flex h-6 items-center rounded-full bg-surface-2 px-2 text-xs font-medium text-subtle">{t(`occupancy.${status}`)}</span>
}

export function FinancialCard({
  label,
  value,
  comparison,
  onClick,
  icon,
}: {
  label: string
  value: string
  comparison?: number | null
  onClick?: () => void
  icon: ReactNode
}) {
  const { locale, t } = useI18n()
  const text = comparison == null ? null : formatPercent(comparison, locale)
  return (
    <button type="button" onClick={onClick} className="rounded-2xl border border-line bg-surface p-5 text-left transition-colors duration-150 hover:border-primary/40">
      <span className="flex items-center gap-2 text-sm text-subtle">
        <span className="grid h-8 w-8 place-items-center rounded-lg bg-primary-soft text-primary">{icon}</span>
        {label}
      </span>
      <span className="mt-4 block text-[32px] leading-10 font-semibold tracking-tight tabular-nums">{value}</span>
      {text ? <span className="mt-2 block text-xs text-subtle">{text} {t('dashboard.vsPrevious')}</span> : <span className="mt-2 block text-xs text-faint">—</span>}
    </button>
  )
}

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-surface px-6 py-10 text-center">
      <h3 className="text-base font-medium">{title}</h3>
      {body ? <p className="mt-1 text-sm text-subtle">{body}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function ErrorState({ onRetry }: { onRetry?: () => void }) {
  const { t } = useI18n()
  return (
    <div className="rounded-2xl border border-line bg-surface px-6 py-10 text-center" role="alert">
      <h3 className="text-base font-medium">{t('error.title')}</h3>
      {onRetry ? <Button className="mt-4" onClick={onRetry}>{t('common.retry')}</Button> : null}
    </div>
  )
}

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="grid gap-3" aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="h-20 animate-pulse rounded-2xl bg-surface-2" />
      ))}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions, context }: { title: string; subtitle?: string; actions?: ReactNode; context?: string }) {
  return (
    <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <h1 className="text-[30px] leading-[38px] font-semibold tracking-tight">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-subtle">{subtitle}</p> : null}
        {context ? <p className="mt-2 text-xs font-medium text-primary">{context}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}

export function SearchInput({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  const [local, setLocal] = useState(value)
  useEffect(() => setLocal(value), [value])
  useEffect(() => {
    const timer = window.setTimeout(() => onChange(local), 200)
    return () => window.clearTimeout(timer)
  }, [local, onChange])
  return <TextInput value={local} onChange={(event) => setLocal(event.target.value)} placeholder={placeholder} aria-label={placeholder} />
}

export function PropertySelector({ properties }: { properties: Property[] }) {
  const { t } = useI18n()
  const selection = useSelection((state) => state.selection)
  const setSelection = useSelection((state) => state.setSelection)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const active = properties.filter((property) => !property.archivedAt)
  const label = selection.mode === 'all' || selection.ids.length === 0
    ? t('selector.all')
    : selection.ids.length === 1
      ? active.find((property) => property.id === selection.ids[0])?.name ?? t('selector.some', { count: 1 })
      : t('selector.some', { count: selection.ids.length })
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return active
    return active.filter((property) => `${property.name} ${property.addressLine} ${property.code}`.toLowerCase().includes(needle))
  }, [active, query])

  function toggle(id: string) {
    const current = selection.mode === 'all' ? active.map((property) => property.id) : selection.ids
    const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    setSelection(normalizeSelection(next, active.map((property) => property.id)))
  }

  return (
    <div className="relative">
      <Button variant="secondary" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-haspopup="listbox">
        {label}
      </Button>
      {open ? (
        <div className="absolute right-0 z-30 mt-2 w-[min(360px,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-3 shadow-sm" role="listbox">
          <TextInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('selector.search')} aria-label={t('selector.search')} />
          <button type="button" className="mt-2 flex h-11 w-full items-center rounded-xl px-2 text-left text-sm font-medium text-primary" onClick={() => { setSelection({ mode: 'all' }); setOpen(false) }}>
            {t('selector.all')}
          </button>
          <div className="max-h-80 overflow-auto">
            {filtered.length === 0 ? <p className="px-2 py-4 text-sm text-subtle">{t('selector.empty')}</p> : filtered.map((property) => {
              const checked = selection.mode === 'all' || selection.ids.includes(property.id)
              return (
                <div key={property.id} className="flex min-h-11 items-center gap-3 rounded-xl px-2 hover:bg-surface-2">
                  <input type="checkbox" checked={checked} aria-label={property.name} onChange={() => toggle(property.id)} />
                  <button type="button" className="min-h-11 flex-1 py-2 text-left" onClick={() => { setSelection({ mode: 'some', ids: [property.id] }); setOpen(false) }}>
                    <span className="block text-sm font-medium">{property.name}</span>
                    <span className="block text-xs text-subtle">{property.addressLine}</span>
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function selectionLabel(selection: PropertySelection, properties: Property[], allLabel: string, someLabel: (count: number) => string): string {
  if (selection.mode === 'all' || selection.ids.length === 0) return allLabel
  if (selection.ids.length === 1) return properties.find((property) => property.id === selection.ids[0])?.name ?? someLabel(1)
  return someLabel(selection.ids.length)
}

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  body: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onClose: () => void
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 px-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-md rounded-3xl border border-line bg-surface p-6">
        <h2 className="text-xl font-semibold">{title}</h2>
        <p className="mt-2 text-sm text-subtle">{body}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{cancelLabel}</Button>
          <Button variant="danger" onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      </div>
    </div>
  )
}
