import { useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { useInvalidate, useRepository } from '@/app/repository.tsx'
import { CurrencyDisplay, OccupancyBadge, StatusBadge } from '@/components/shared.tsx'
import { Button, Field, SelectInput, TextInput } from '@/components/ui/primitives.tsx'
import { bucharestToday } from '@/lib/dates.ts'
import { monthBounds } from '@/lib/dates.ts'
import { summarize } from '@/lib/finance.ts'
import { useI18n } from '@/lib/i18n.ts'
import { majorToMinor } from '@/lib/money.ts'
import { can } from '@/lib/permissions.ts'
import { expenseStatus, incomeStatus } from '@/lib/status.ts'
import { useSession } from '@/stores/session.ts'
import { useSelection } from '@/stores/selection.ts'
import { useWorkspace } from '@/features/workspace/useWorkspace.ts'
import type { UtilityType } from '@/types/domain.ts'

const TABS = ['overview', 'finances', 'utilities', 'tenant', 'maintenance', 'inventory', 'documents'] as const

export function PropertyDetailPage() {
  const { id = '' } = useParams()
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'overview'
  const query = useWorkspace()
  const data = query.data
  const property = data?.properties.find((item) => item.id === id)
  const session = useSession((state) => state.session)
  const repo = useRepository()
  const invalidate = useInvalidate()
  if (!data || !property || !session) return <p className="text-sm text-subtle">{t('common.loading')}</p>
  const image = data.images.find((item) => item.propertyId === property.id)
  const member = { role: session.role, propertyIds: session.propertyIds }
  const allowed = can(member, 'write_operations', property.id)

  return (
    <div>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        {image ? <img src={image.href} alt="" className="h-48 w-full object-cover" /> : null}
        <div className="flex flex-wrap items-start justify-between gap-3 p-5">
          <div>
            <h1 className="text-[30px] leading-[38px] font-semibold tracking-tight">{property.name}</h1>
            <p className="text-sm text-subtle">{property.addressLine}, {property.city}</p>
            <div className="mt-2"><OccupancyBadge status={property.occupancyStatus} /></div>
          </div>
          <div className="flex gap-2">
            {can(member, 'manage_properties', property.id) ? <Link className="inline-flex h-11 items-center rounded-xl border border-line px-4 text-sm" to={`/app/properties/${property.id}/edit`}>{t('property.edit')}</Link> : null}
            {can(member, 'manage_properties', property.id) ? <Button variant="secondary" onClick={() => void (property.archivedAt ? repo.restoreProperty(property.id) : repo.archiveProperty(property.id)).then(invalidate)}>{property.archivedAt ? t('properties.restore') : t('properties.archive')}</Button> : null}
          </div>
        </div>
      </div>
      <div className="mt-4 flex gap-2 overflow-x-auto" role="tablist">
        {TABS.map((item) => (
          <button key={item} type="button" role="tab" aria-selected={tab === item} className={`h-11 shrink-0 rounded-xl px-3 text-sm ${tab === item ? 'bg-primary-soft font-medium text-primary' : 'text-subtle'}`} onClick={() => setParams({ tab: item })}>
            {t(`property.${item === 'overview' ? 'overview' : item === 'finances' ? 'finances' : item === 'utilities' ? 'utilities' : item === 'tenant' ? 'tenant' : item === 'maintenance' ? 'maintenance' : item === 'inventory' ? 'inventory' : 'documents'}`)}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {tab === 'overview' ? <Overview /> : null}
        {tab === 'finances' ? <Finances propertyId={property.id} /> : null}
        {tab === 'utilities' ? <Utilities propertyId={property.id} enabled={allowed} /> : null}
        {tab === 'tenant' ? <TenantPanel propertyId={property.id} enabled={allowed} /> : null}
        {tab === 'maintenance' ? <MaintenancePanel propertyId={property.id} /> : null}
        {tab === 'inventory' ? <InventoryPanel propertyId={property.id} enabled={allowed} /> : null}
        {tab === 'documents' ? <DocumentsPanel propertyId={property.id} /> : null}
      </div>
    </div>
  )
}

function Overview() {
  const { id = '' } = useParams()
  const { t } = useI18n()
  const data = useWorkspace().data
  const year = useSelection((state) => state.year)
  const month = useSelection((state) => state.month)
  if (!data) return null
  const property = data.properties.find((item) => item.id === id)
  if (!property) return null
  const bounds = monthBounds(year, month)
  const report = summarize({
    expenses: data.expenses, expensePayments: data.expensePayments, incomes: data.incomes, incomePayments: data.incomePayments,
    rates: data.exchangeRates, from: bounds.from, to: bounds.to, propertyIds: [property.id], reporting: data.settings.reportingCurrency, today: bucharestToday(),
  })
  const lease = data.leases.find((item) => item.propertyId === property.id && item.status === 'active')
  const tenant = data.tenants.find((item) => item.id === lease?.tenantId)
  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Info label={t('dashboard.income')}><CurrencyDisplay amountMinor={report.incomeMinor} currency={report.currency} className="text-2xl font-semibold" /></Info>
      <Info label={t('dashboard.expenses')}><CurrencyDisplay amountMinor={report.expenseMinor} currency={report.currency} className="text-2xl font-semibold" /></Info>
      <Info label={t('dashboard.noi')}><CurrencyDisplay amountMinor={report.noiMinor} currency={report.currency} className="text-2xl font-semibold" /></Info>
      <div className="rounded-2xl border border-line bg-surface p-4 md:col-span-3">
        <h2 className="font-semibold">{t('property.tenant')}</h2>
        {tenant ? <p className="mt-2 text-sm">{tenant.fullName} · {tenant.phone} · {tenant.email}</p> : <p className="mt-2 text-sm text-subtle">{t('property.noTenant')}</p>}
      </div>
    </div>
  )
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return <div className="rounded-2xl border border-line bg-surface p-4"><p className="text-sm text-subtle">{label}</p><div className="mt-2">{children}</div></div>
}

function Finances({ propertyId }: { propertyId: string }) {
  const { t } = useI18n()
  const data = useWorkspace().data
  const today = bucharestToday()
  if (!data) return null
  const rows = [
    ...data.expenses.filter((item) => item.propertyId === propertyId).map((expense) => ({ id: expense.id, title: expense.title, date: expense.dueDate, amount: expense.amountMinor, currency: expense.currency, status: expenseStatus(expense, data.expensePayments, today).status })),
    ...data.incomes.filter((item) => item.propertyId === propertyId).map((income) => ({ id: income.id, title: income.title, date: income.dueDate, amount: income.amountMinor, currency: income.currency, status: incomeStatus(income, data.incomePayments, today).status })),
  ].sort((a, b) => b.date.localeCompare(a.date))
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      {rows.map((row) => (
        <div key={row.id} className="flex items-center justify-between gap-3 border-b border-divider px-4 py-3 last:border-0">
          <div><p className="text-sm font-medium">{row.title}</p><p className="text-xs text-subtle">{row.date}</p></div>
          <CurrencyDisplay amountMinor={row.amount} currency={row.currency} />
          <StatusBadge status={row.status} />
        </div>
      ))}
      {rows.length === 0 ? <p className="p-4 text-sm text-subtle">{t('finance.empty')}</p> : null}
    </div>
  )
}

function Utilities({ propertyId, enabled }: { propertyId: string; enabled: boolean }) {
  const { t } = useI18n()
  const data = useWorkspace().data
  const repo = useRepository()
  const invalidate = useInvalidate()
  const [type, setType] = useState<UtilityType>('gas')
  const [provider, setProvider] = useState('')
  if (!data) return null
  const accounts = data.utilityAccounts.filter((item) => item.propertyId === propertyId)
  return (
    <div className="grid gap-3">
      {accounts.map((account) => {
        const reading = data.meterReadings.filter((item) => item.utilityAccountId === account.id).sort((a, b) => b.readingDate.localeCompare(a.readingDate))[0]
        return (
          <article key={account.id} className="rounded-2xl border border-line bg-surface p-4">
            <h3 className="font-semibold">{account.type}</h3>
            <p className="text-sm text-subtle">{account.provider || '—'} · {account.customerNumber}</p>
            <p className="mt-2 text-sm">{t('expense.due')}: {account.nextDueDate}</p>
            <p className="text-sm">{t('resp.owner')}: {t(`resp.${account.paymentResponsibility}`)}</p>
            {reading ? <p className="text-sm">{reading.readingDate}: {reading.value} {reading.unit}</p> : null}
            <CurrencyDisplay className="mt-2 block text-xl font-semibold" amountMinor={account.estimatedMonthlyMinor} currency={account.currency} />
          </article>
        )
      })}
      {enabled ? (
        <form className="grid gap-3 rounded-2xl border border-line bg-surface p-4" onSubmit={(event) => {
          event.preventDefault()
          void repo.saveUtility({ propertyId, type, provider, customerNumber: '', contractNumber: '', billingFrequency: 'monthly', estimatedMonthlyMinor: 0, currency: 'RON', nextDueDate: bucharestToday(), paymentResponsibility: 'owner', ownerShareBps: 10000, active: true }).then(() => invalidate())
        }}>
          <Field label={t('expense.category')}>
            <SelectInput value={type} onChange={(event) => setType(event.target.value as UtilityType)}>
              {(['gas', 'electricity', 'water', 'internet', 'maintenance_fee', 'waste', 'other'] as const).map((item) => <option key={item} value={item}>{item}</option>)}
            </SelectInput>
          </Field>
          <Field label={t('expense.provider')}><TextInput value={provider} onChange={(event) => setProvider(event.target.value)} /></Field>
          <Button type="submit">{t('common.add')}</Button>
        </form>
      ) : null}
    </div>
  )
}

function TenantPanel({ propertyId, enabled }: { propertyId: string; enabled: boolean }) {
  const { t } = useI18n()
  const data = useWorkspace().data
  const repo = useRepository()
  const invalidate = useInvalidate()
  const lease = data?.leases.find((item) => item.propertyId === propertyId && item.status !== 'ended')
  const tenant = data?.tenants.find((item) => item.id === lease?.tenantId)
  const [form, setForm] = useState({ fullName: tenant?.fullName ?? '', phone: tenant?.phone ?? '', email: tenant?.email ?? '', startDate: lease?.startDate ?? bucharestToday(), endDate: lease?.endDate ?? '2027-12-31', rent: lease ? String(lease.monthlyRentMinor / 100) : '', dueDay: String(lease?.paymentDueDay ?? 5) })
  if (!data) return null
  return (
    <form className="grid max-w-xl gap-3 rounded-2xl border border-line bg-surface p-4" onSubmit={(event) => {
      event.preventDefault()
      if (!enabled) return
      void repo.saveTenantLease({
        tenantId: tenant?.id, leaseId: lease?.id, propertyId, fullName: form.fullName, phone: form.phone, email: form.email, notes: '',
        startDate: form.startDate, endDate: form.endDate, monthlyRentMinor: majorToMinor(form.rent) ?? 0, currency: 'RON', depositMinor: majorToMinor(form.rent) ?? 0, paymentDueDay: Number(form.dueDay),
      }).then(() => { toast.success(t('properties.saved')); return invalidate() })
    }}>
      <Field label={t('auth.firstName')}><TextInput value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} disabled={!enabled} /></Field>
      <Field label={t('common.phone')}><TextInput value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} disabled={!enabled} /></Field>
      <Field label={t('auth.email')}><TextInput value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} disabled={!enabled} /></Field>
      <Field label={t('expense.due')}><TextInput type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} disabled={!enabled} /></Field>
      <Field label={t('expense.due')}><TextInput type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} disabled={!enabled} /></Field>
      <Field label={t('properties.rent')}><TextInput value={form.rent} onChange={(event) => setForm({ ...form, rent: event.target.value })} disabled={!enabled} /></Field>
      {enabled ? <Button type="submit">{t('common.save')}</Button> : null}
    </form>
  )
}

function MaintenancePanel({ propertyId }: { propertyId: string }) {
  const data = useWorkspace().data
  const tickets = data?.tickets.filter((item) => item.propertyId === propertyId) ?? []
  return (
    <div className="grid gap-2">
      {tickets.map((ticket) => <div key={ticket.id} className="rounded-2xl border border-line bg-surface p-4"><p className="font-medium">{ticket.title}</p><p className="text-sm text-subtle">{ticket.status} · {ticket.priority}</p></div>)}
    </div>
  )
}

function InventoryPanel({ propertyId, enabled }: { propertyId: string; enabled: boolean }) {
  const { t } = useI18n()
  const data = useWorkspace().data
  const repo = useRepository()
  const invalidate = useInvalidate()
  const [name, setName] = useState('')
  const items = data?.inventory.filter((item) => item.propertyId === propertyId) ?? []
  return (
    <div className="grid gap-3">
      {items.map((item) => <div key={item.id} className="rounded-2xl border border-line bg-surface p-4"><p className="font-medium">{item.name}</p><p className="text-sm text-subtle">{item.category} · {item.condition}{item.warrantyExpires ? ` · ${item.warrantyExpires}` : ''}</p></div>)}
      {enabled ? <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void repo.saveInventory({ propertyId, name, category: 'appliance', serialNumber: '', purchaseDate: null, purchasePriceMinor: null, currency: 'RON', warrantyExpires: null, condition: 'good', notes: '' }).then(() => { setName(''); return invalidate() }) }}><TextInput value={name} onChange={(event) => setName(event.target.value)} placeholder={t('income.title')} /><Button type="submit">{t('common.add')}</Button></form> : null}
    </div>
  )
}

function DocumentsPanel({ propertyId }: { propertyId: string }) {
  const docs = useWorkspace().data?.documents.filter((item) => item.propertyId === propertyId && !item.archivedAt) ?? []
  return <div className="grid gap-2">{docs.map((doc) => <a key={doc.id} className="rounded-2xl border border-line bg-surface p-4 text-sm" href={doc.href} target="_blank" rel="noreferrer">{doc.name}</a>)}</div>
}
