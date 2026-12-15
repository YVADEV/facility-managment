import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { useInvalidate, useRepository } from '@/app/repository.tsx'
import { ErrorState, LoadingSkeleton, PageHeader, PropertySelector } from '@/components/shared.tsx'
import { Button, Dialog, Field, SelectInput, TextArea, TextInput } from '@/components/ui/primitives.tsx'
import { useI18n } from '@/lib/i18n.ts'
import { majorToMinor } from '@/lib/money.ts'
import { bucharestToday } from '@/lib/dates.ts'
import { useSelection } from '@/stores/selection.ts'
import { useWorkspace, visibleProperties } from '@/features/workspace/useWorkspace.ts'
import type { MaintenanceStatus, Priority } from '@/types/domain.ts'

const STATUSES: MaintenanceStatus[] = ['new', 'scheduled', 'in_progress', 'completed', 'cancelled']

export function MaintenancePage() {
  const { t } = useI18n()
  const [params] = useSearchParams()
  const selection = useSelection((state) => state.selection)
  const query = useWorkspace()
  const repo = useRepository()
  const invalidate = useInvalidate()
  const [mode, setMode] = useState<'list' | 'kanban'>('list')
  const [open, setOpen] = useState(params.get('new') === '1')
  const [completeId, setCompleteId] = useState<string | null>(null)
  const [form, setForm] = useState({ propertyId: '', title: '', category: 'Instalații', description: '', priority: 'normal' as Priority, scheduledDate: '', estimated: '' })
  const [finalCost, setFinalCost] = useState('')
  const [createExpense, setCreateExpense] = useState(true)
  const [capex, setCapex] = useState(false)
  const data = query.data
  if (query.isLoading) return <LoadingSkeleton />
  if (query.isError || !data) return <ErrorState onRetry={() => void query.refetch()} />
  const properties = visibleProperties(data, selection)
  const ids = new Set(properties.map((property) => property.id))
  const tickets = data.tickets.filter((ticket) => ids.has(ticket.propertyId))
  const focus = params.get('ticket')

  async function create() {
    await repo.saveTicket({
      propertyId: form.propertyId || properties[0]?.id || '',
      title: form.title,
      category: form.category,
      description: form.description,
      priority: form.priority,
      status: form.scheduledDate ? 'scheduled' : 'new',
      contractorId: null,
      scheduledDate: form.scheduledDate || null,
      estimatedCostMinor: majorToMinor(form.estimated),
      currency: 'RON',
    })
    setOpen(false)
    await invalidate()
  }

  async function complete() {
    if (!completeId) return
    try {
      await repo.completeTicket(completeId, { finalCostMinor: majorToMinor(finalCost) ?? 0, createExpense, capex, paidAt: bucharestToday() })
      toast.success(t('maintenance.complete'))
      setCompleteId(null)
      await invalidate()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('error.title'))
    }
  }

  return (
    <div>
      <PageHeader title={t('maintenance.title')} subtitle={t('maintenance.subtitle')} actions={
        <>
          <PropertySelector properties={data.properties} />
          <Button variant={mode === 'list' ? 'primary' : 'secondary'} onClick={() => setMode('list')}>{t('maintenance.list')}</Button>
          <Button variant={mode === 'kanban' ? 'primary' : 'secondary'} onClick={() => setMode('kanban')}>{t('maintenance.kanban')}</Button>
          <Button onClick={() => setOpen(true)}>{t('maintenance.new')}</Button>
        </>
      } />
      {mode === 'list' ? (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          {tickets.length === 0 ? <p className="p-4 text-sm text-subtle">{t('maintenance.empty')}</p> : tickets.map((ticket) => (
            <div key={ticket.id} className={`flex flex-wrap items-center gap-3 border-b border-divider px-4 py-3 last:border-0 ${focus === ticket.id ? 'bg-primary-soft' : ''}`}>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{ticket.title}</p>
                <p className="text-xs text-subtle">{data.properties.find((property) => property.id === ticket.propertyId)?.code} · {t(`ticket.${ticket.status}`)} · {t(`priority.${ticket.priority}`)}</p>
              </div>
              {ticket.status !== 'completed' && ticket.status !== 'cancelled' ? <Button variant="secondary" onClick={() => { setCompleteId(ticket.id); setFinalCost(ticket.estimatedCostMinor ? String(ticket.estimatedCostMinor / 100) : '') }}>{t('maintenance.complete')}</Button> : null}
              {ticket.linkedExpenseId ? <span className="text-xs text-subtle">{t('maintenance.linked')}</span> : null}
            </div>
          ))}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
          {STATUSES.map((status) => (
            <div key={status} className="rounded-2xl border border-line bg-surface-2 p-3">
              <h2 className="mb-2 text-sm font-semibold">{t(`ticket.${status}`)}</h2>
              {tickets.filter((ticket) => ticket.status === status).map((ticket) => (
                <button key={ticket.id} type="button" className="mb-2 w-full rounded-xl bg-surface p-3 text-left text-sm" onClick={() => void repo.saveTicket({ id: ticket.id, propertyId: ticket.propertyId, title: ticket.title, category: ticket.category, description: ticket.description, priority: ticket.priority, status: nextStatus(status), contractorId: ticket.contractorId, scheduledDate: ticket.scheduledDate, estimatedCostMinor: ticket.estimatedCostMinor, currency: ticket.currency }).then(invalidate)}>
                  {ticket.title}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
      <Dialog open={open} title={t('maintenance.new')} onClose={() => setOpen(false)}>
        <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void create() }}>
          <Field label={t('common.property')}>
            <SelectInput value={form.propertyId} onChange={(event) => setForm({ ...form, propertyId: event.target.value })}>
              {properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
            </SelectInput>
          </Field>
          <Field label={t('income.title')}><TextInput value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></Field>
          <Field label={t('maintenance.priority')}>
            <SelectInput value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value as Priority })}>
              {(['low', 'normal', 'high', 'urgent'] as const).map((item) => <option key={item} value={item}>{t(`priority.${item}`)}</option>)}
            </SelectInput>
          </Field>
          <Field label={t('maintenance.schedule')}><TextInput type="date" value={form.scheduledDate} onChange={(event) => setForm({ ...form, scheduledDate: event.target.value })} /></Field>
          <Field label={t('maintenance.estimate')}><TextInput value={form.estimated} onChange={(event) => setForm({ ...form, estimated: event.target.value })} /></Field>
          <Field label={t('expense.description')}><TextArea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></Field>
          <Button type="submit">{t('common.save')}</Button>
        </form>
      </Dialog>
      <Dialog open={completeId != null} title={t('maintenance.complete')} onClose={() => setCompleteId(null)}>
        <div className="grid gap-3">
          <Field label={t('maintenance.final')}><TextInput value={finalCost} onChange={(event) => setFinalCost(event.target.value)} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={createExpense} onChange={(event) => setCreateExpense(event.target.checked)} />{t('maintenance.createExpense')}</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={capex} onChange={(event) => setCapex(event.target.checked)} />{t('maintenance.capex')}</label>
          {data.tickets.find((ticket) => ticket.id === completeId)?.linkedExpenseId ? <p className="text-sm text-subtle">{t('maintenance.linked')}</p> : null}
          <Button onClick={() => void complete()}>{t('common.confirm')}</Button>
        </div>
      </Dialog>
    </div>
  )
}

function nextStatus(status: MaintenanceStatus): MaintenanceStatus {
  if (status === 'new') return 'scheduled'
  if (status === 'scheduled') return 'in_progress'
  if (status === 'in_progress') return 'completed'
  return status
}
