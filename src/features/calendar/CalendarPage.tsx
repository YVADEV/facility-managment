import interactionPlugin from '@fullcalendar/interaction'
import listPlugin from '@fullcalendar/list'
import roLocale from '@fullcalendar/core/locales/ro'
import enLocale from '@fullcalendar/core/locales/en-gb'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import FullCalendar from '@fullcalendar/react'
import type { EventClickArg, EventContentArg } from '@fullcalendar/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useInvalidate, useRepository } from '@/app/repository.tsx'
import { ExpenseCategoryIcon, PropertySelector, StatusBadge } from '@/components/shared.tsx'
import { Button, Drawer } from '@/components/ui/primitives.tsx'
import { CALENDAR_FILTER_KEYS } from '@/lib/categories.ts'
import { bucharestToday, monthBounds } from '@/lib/dates.ts'
import { formatMoney } from '@/lib/format.ts'
import { useI18n } from '@/lib/i18n.ts'
import { expenseStatus, incomeStatus } from '@/lib/status.ts'
import { useDialogs } from '@/stores/dialogs.ts'
import { useSelection } from '@/stores/selection.ts'
import { propertyScope, useWorkspace, visibleProperties } from '@/features/workspace/useWorkspace.ts'
import type { Expense, Income } from '@/types/domain.ts'

type StatusFilter = 'all' | 'paid' | 'due' | 'overdue' | 'estimated'

interface CalendarItem {
  id: string
  date: string
  title: string
  propertyId: string
  propertyCode: string
  amountMinor?: number
  currency?: 'RON' | 'EUR'
  categoryKey: string
  color: string
  icon: string
  status: string
  partial: boolean
  estimated: boolean
  source: 'expense' | 'income' | 'maintenance' | 'lease'
  sourceId: string
  provider: string
}

export function CalendarPage() {
  const { t, locale } = useI18n()
  const selection = useSelection((state) => state.selection)
  const year = useSelection((state) => state.year)
  const month = useSelection((state) => state.month)
  const setMonth = useSelection((state) => state.setMonth)
  const query = useWorkspace()
  const repo = useRepository()
  const invalidate = useInvalidate()
  const openExpense = useDialogs((state) => state.openExpense)
  const [cursor, setCursor] = useState(`${year}-${String(month).padStart(2, '0')}-01`)
  const [selected, setSelected] = useState(bucharestToday())
  const [category, setCategory] = useState('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [view, setView] = useState<'dayGridMonth' | 'timeGridWeek' | 'listMonth'>('dayGridMonth')
  const [active, setActive] = useState<CalendarItem | null>(null)
  const [dayOpen, setDayOpen] = useState(false)
  const frameRef = useRef<HTMLDivElement>(null)
  const [frameHeight, setFrameHeight] = useState(0)
  const today = bucharestToday()
  const data = query.data
  const properties = visibleProperties(data, selection)
  const ids = useMemo(
    () => (data ? propertyScope(data.properties.filter((property) => !property.archivedAt), selection) ?? [] : []),
    [data, selection],
  )

  const items = useMemo(() => {
    if (!data || !ids) return []
    const rows: CalendarItem[] = []
    for (const expense of data.expenses) {
      if (!ids.includes(expense.propertyId)) continue
      const status = expenseStatus(expense, data.expensePayments, today)
      const categoryRow = data.categories.find((item) => item.id === expense.categoryId)
      const property = data.properties.find((item) => item.id === expense.propertyId)
      rows.push({
        id: `expense:${expense.id}`,
        date: expense.dueDate,
        title: categoryRow ? (locale === 'ro' ? categoryRow.nameRo : categoryRow.nameEn) : expense.title,
        propertyId: expense.propertyId,
        propertyCode: property?.code ?? '',
        amountMinor: expense.amountMinor,
        currency: expense.currency,
        categoryKey: categoryRow?.key ?? 'other',
        color: categoryRow?.color ?? '#98A2B3',
        icon: categoryRow?.icon ?? 'file',
        status: status.status,
        partial: status.partial,
        estimated: expense.statusOverride === 'estimated',
        source: 'expense',
        sourceId: expense.id,
        provider: expense.provider,
      })
    }
    for (const income of data.incomes) {
      if (income.type !== 'rent' || !ids.includes(income.propertyId)) continue
      const status = incomeStatus(income, data.incomePayments, today)
      const property = data.properties.find((item) => item.id === income.propertyId)
      rows.push({
        id: `income:${income.id}`,
        date: income.dueDate,
        title: t('incomeType.rent'),
        propertyId: income.propertyId,
        propertyCode: property?.code ?? '',
        amountMinor: income.amountMinor,
        currency: income.currency,
        categoryKey: 'rent',
        color: '#16A34A',
        icon: 'banknote',
        status: status.status,
        partial: status.partial,
        estimated: false,
        source: 'income',
        sourceId: income.id,
        provider: '',
      })
    }
    for (const ticket of data.tickets) {
      if (!ticket.scheduledDate || !ids.includes(ticket.propertyId) || ticket.status === 'cancelled') continue
      const property = data.properties.find((item) => item.id === ticket.propertyId)
      rows.push({
        id: `maintenance:${ticket.id}`,
        date: ticket.scheduledDate,
        title: ticket.title,
        propertyId: ticket.propertyId,
        propertyCode: property?.code ?? '',
        categoryKey: 'repairs',
        color: '#64748B',
        icon: 'hammer',
        status: ticket.status,
        partial: false,
        estimated: false,
        source: 'maintenance',
        sourceId: ticket.id,
        provider: '',
      })
    }
    return rows
  }, [data, ids, today, locale, t])

  const filtered = items.filter((item) => {
    if (category !== 'all' && item.categoryKey !== category) return false
    if (statusFilter === 'all') return true
    if (statusFilter === 'estimated') return item.estimated
    if (statusFilter === 'paid') return item.status === 'paid'
    if (statusFilter === 'overdue') return item.status === 'overdue'
    return item.status === 'due' || item.status === 'partial'
  })
  const fitCalendar = () => {
    const el = frameRef.current
    if (!el) return
    setFrameHeight(el.clientHeight)
    const scroller = el.querySelector('.fc-daygrid-body')?.closest('.fc-scroller')
    const rows = [...el.querySelectorAll<HTMLTableRowElement>('.fc-daygrid-body tr')]
    if (!scroller || rows.length === 0) return
    const rowHeight = Math.floor(scroller.clientHeight / rows.length)
    if (rowHeight < 48) return
    for (const row of rows) row.style.height = `${rowHeight}px`
  }
  useEffect(() => {
    const el = frameRef.current
    if (!el) return
    fitCalendar()
    const observer = new ResizeObserver(() => fitCalendar())
    observer.observe(el)
    return () => observer.disconnect()
  }, [view, filtered.length])
  const bounds = monthBounds(Number(cursor.slice(0, 4)), Number(cursor.slice(5, 7)))
  const monthItems = filtered.filter((item) => item.date >= bounds.from && item.date <= bounds.to && item.source === 'expense')
  const paidMinor = monthItems.filter((item) => item.status === 'paid').reduce((sum, item) => sum + (item.amountMinor ?? 0), 0)
  const openMinor = monthItems.filter((item) => item.status !== 'paid' && item.status !== 'cancelled').reduce((sum, item) => sum + (item.amountMinor ?? 0), 0)
  const nextDue = filtered.filter((item) => item.source === 'expense' && item.date >= today && item.status !== 'paid').sort((a, b) => a.date.localeCompare(b.date))[0]
  const dayItems = filtered.filter((item) => item.date === selected)
  const dayTotal = dayItems.reduce((sum, item) => sum + (item.currency === 'RON' ? item.amountMinor ?? 0 : 0), 0)

  async function markDay() {
    const bills = dayItems.filter((item) => item.source === 'expense' && item.status !== 'paid' && item.status !== 'cancelled')
    for (const bill of bills) await repo.markExpensePaid(bill.sourceId, today)
    toast.success(t('expense.paidToast'))
    await invalidate()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <header className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t('calendar.title')}</h1>
          <p className="text-sm text-subtle">{t('calendar.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => openExpense({ dueDate: selected })}>{t('calendar.addExpense')}</Button>
          <Button variant="secondary" onClick={() => useDialogs.getState().setScanOpen(true)}>{t('calendar.scan')}</Button>
        </div>
      </header>
      <section className="grid grid-cols-2 gap-2 xl:grid-cols-4">
        <Summary label={t('calendar.bills')} value={formatMoney(monthItems.reduce((sum, item) => sum + (item.amountMinor ?? 0), 0), 'RON', locale)} />
        <Summary label={t('calendar.paid')} value={formatMoney(paidMinor, 'RON', locale)} />
        <Summary label={t('calendar.remaining')} value={formatMoney(openMinor, 'RON', locale)} />
        <Summary label={t('calendar.nextDue')} value={nextDue?.date ?? t('calendar.none')} />
      </section>
      <div className="flex flex-wrap items-center gap-2">
        <PropertySelector properties={properties} />
        <select className="h-11 rounded-xl border border-line bg-surface px-3 text-sm" aria-label={t('calendar.categories')} value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="all">{t('calendar.categories')}</option>
          {CALENDAR_FILTER_KEYS.map((key) => <option key={key} value={key}>{data?.categories.find((item) => item.key === key)?.[locale === 'ro' ? 'nameRo' : 'nameEn'] ?? key}</option>)}
        </select>
        <select className="h-11 rounded-xl border border-line bg-surface px-3 text-sm" aria-label={t('common.status')} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}>
          {(['all', 'paid', 'due', 'overdue', 'estimated'] as const).map((item) => <option key={item} value={item}>{t(`filter.status.${item}`)}</option>)}
        </select>
        <div className="ml-auto flex gap-1">
          <Button variant={view === 'dayGridMonth' ? 'primary' : 'secondary'} onClick={() => setView('dayGridMonth')}>{t('calendar.month')}</Button>
          <Button variant={view === 'timeGridWeek' ? 'primary' : 'secondary'} onClick={() => setView('timeGridWeek')}>{t('calendar.week')}</Button>
          <Button variant={view === 'listMonth' ? 'primary' : 'secondary'} onClick={() => setView('listMonth')}>{t('calendar.list')}</Button>
        </div>
      </div>
      <div className="calendar-fill min-h-0 flex-1 overflow-hidden rounded-2xl border border-line bg-surface p-2 sm:p-3">
        <div ref={frameRef} className="h-full min-h-0">
          <FullCalendar
            plugins={[dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]}
            initialView={view}
            key={view}
            locale={locale === 'ro' ? roLocale : enLocale}
            firstDay={1}
            height={frameHeight > 0 ? frameHeight : 480}
            expandRows
            headerToolbar={{ left: 'prev,next today', center: 'title', right: '' }}
            buttonText={{ today: t('common.today') }}
            datesSet={(arg) => {
              const mid = arg.view.currentStart
              const iso = `${mid.getFullYear()}-${String(mid.getMonth() + 1).padStart(2, '0')}-01`
              setCursor(iso)
              setMonth(mid.getFullYear(), mid.getMonth() + 1)
              requestAnimationFrame(() => fitCalendar())
            }}
            dateClick={(arg) => {
              setSelected(arg.dateStr)
              if (!filtered.some((item) => item.date === arg.dateStr)) openExpense({ dueDate: arg.dateStr })
              else setDayOpen(true)
            }}
            eventClick={(arg: EventClickArg) => {
              const found = filtered.find((item) => item.id === arg.event.id)
              if (found) {
                setSelected(found.date)
                setDayOpen(false)
                setActive(found)
              }
            }}
            dayMaxEvents={2}
            moreLinkContent={(arg) => t('calendar.more', { count: arg.num })}
            events={filtered.map((item) => ({ id: item.id, title: item.title, start: item.date, allDay: true }))}
            eventContent={(arg: EventContentArg) => <EventChip item={filtered.find((row) => row.id === arg.event.id)} />}
          />
        </div>
      </div>
      <Drawer open={dayOpen} title={selected} onClose={() => setDayOpen(false)}>
        <p className="text-sm text-subtle">{t('calendar.billsOnDay', { count: dayItems.length })} · {formatMoney(dayTotal, 'RON', locale)}</p>
        <div className="mt-4 space-y-2">
          {dayItems.length === 0 ? <p className="text-sm text-subtle">{t('calendar.emptyDay')}</p> : dayItems.map((item) => (
            <button key={item.id} type="button" className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-surface-2" onClick={() => { setDayOpen(false); setActive(item) }}>
              <ExpenseCategoryIcon icon={item.icon} color={item.color} label={item.title} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{item.title}</span>
                <span className="block text-xs text-subtle">{item.propertyCode}{item.provider ? ` · ${item.provider}` : ''}</span>
              </span>
              {item.amountMinor != null && item.currency ? <span className="text-sm tabular-nums">{formatMoney(item.amountMinor, item.currency, locale)}</span> : null}
              <StatusBadge status={item.status} partial={item.partial} />
            </button>
          ))}
        </div>
        <Button className="mt-4 w-full" onClick={() => void markDay()} disabled={!dayItems.some((item) => item.source === 'expense' && item.status !== 'paid')}>{t('calendar.markPaid')}</Button>
        <p className="mt-2 text-xs text-faint">{t('calendar.markNote')}</p>
        <h3 className="mt-6 text-sm font-semibold">{t('calendar.upcoming')}</h3>
        <div className="mt-2 space-y-1">
          {filtered.filter((item) => item.date > selected && item.source === 'expense').slice(0, 5).map((item) => (
            <p key={item.id} className="text-xs text-subtle">{item.date} · {item.propertyCode} · {item.title}</p>
          ))}
        </div>
      </Drawer>
      <Drawer open={active != null} title={active?.title ?? ''} onClose={() => setActive(null)}>
        {active ? <EventDetails item={active} expense={data?.expenses.find((expense) => expense.id === active.sourceId)} income={data?.incomes.find((income) => income.id === active.sourceId)} onChanged={async () => { setActive(null); await invalidate() }} /> : null}
      </Drawer>
    </div>
  )
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2">
      <p className="text-xs text-subtle">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
    </div>
  )
}

function billType(item: CalendarItem, locale: 'ro' | 'en') {
  if (locale === 'ro' && item.categoryKey === 'electricity') return 'Curent'
  return item.title
}

function EventChip({ item }: { item: CalendarItem | undefined }) {
  const { locale } = useI18n()
  if (!item) return null
  const typeName = billType(item, locale)
  const amount = item.amountMinor != null && item.currency ? formatMoney(item.amountMinor, item.currency, locale) : null
  return (
    <span className="event-chip flex w-full min-w-0 items-center gap-2 text-[11px]">
      <ExpenseCategoryIcon icon={item.icon} color={item.color} label="" size="sm" />
      <span className="event-copy min-w-0 flex-1 truncate">
        <span className="font-medium" style={{ color: item.color }}>{typeName}</span>
        <span className="event-property text-subtle"> {item.propertyCode}</span>
      </span>
      {amount ? <span className="event-amount ml-auto shrink-0 font-medium tabular-nums text-ink">{amount}</span> : null}
    </span>
  )
}

function EventDetails({ item, expense, income, onChanged }: { item: CalendarItem; expense?: Expense; income?: Income; onChanged: () => Promise<void> }) {
  const { t, locale } = useI18n()
  const repo = useRepository()
  const openExpense = useDialogs((state) => state.openExpense)
  const [when, setWhen] = useState(item.date)
  async function pay() {
    if (item.source === 'expense') await repo.markExpensePaid(item.sourceId)
    if (item.source === 'income') await repo.markIncomeReceived(item.sourceId)
    toast.success(t('expense.paidToast'))
    await onChanged()
  }
  async function remove() {
    if (item.source === 'expense') await repo.deleteExpense(item.sourceId, 'one')
    if (item.source === 'income') await repo.deleteIncome(item.sourceId)
    await onChanged()
  }
  async function reschedule() {
    if (!expense) return
    await repo.saveExpense({
      id: expense.id,
      propertyId: expense.propertyId,
      categoryId: expense.categoryId,
      title: expense.title,
      amountMinor: expense.amountMinor,
      currency: expense.currency,
      dueDate: when,
      invoiceDate: expense.invoiceDate,
      provider: expense.provider,
      invoiceNumber: expense.invoiceNumber,
      description: expense.description,
      notes: expense.notes,
      responsibility: expense.responsibility,
      ownerShareBps: expense.ownerShareBps,
      estimated: expense.statusOverride === 'estimated',
      recurring: Boolean(expense.recurringRuleId),
      frequency: 'monthly',
      interval: 1,
      intervalUnit: 'month',
      scope: 'one',
      confirmDuplicate: true,
    })
    await onChanged()
  }
  return (
    <div className="space-y-3 text-sm">
      <p>{item.propertyCode}</p>
      <StatusBadge status={item.status} partial={item.partial} />
      {item.amountMinor != null && item.currency ? <p className="text-3xl font-semibold tabular-nums">{formatMoney(item.amountMinor, item.currency, locale)}</p> : null}
      <p className="text-subtle">{t('expense.due')}: {item.date}</p>
      {expense?.invoiceDate ? <p className="text-subtle">{t('expense.invoiceDate')}: {expense.invoiceDate}</p> : null}
      {item.provider ? <p className="text-subtle">{t('expense.provider')}: {item.provider}</p> : null}
      {expense?.invoiceNumber ? <p className="text-subtle">{t('expense.invoiceNumber')}: {expense.invoiceNumber}</p> : null}
      {expense?.notes ? <p>{expense.notes}</p> : null}
      {income?.notes ? <p>{income.notes}</p> : null}
      {expense?.recurringRuleId ? <p className="text-xs text-faint">{t('expense.recurring')}</p> : null}
      <div className="grid gap-2 pt-2">
        {item.source !== 'maintenance' && item.status !== 'paid' ? <Button onClick={() => void pay()}>{item.source === 'income' ? t('income.received') : t('expense.markPaid')}</Button> : null}
        {expense ? <Button variant="secondary" onClick={() => openExpense({ id: expense.id })}>{t('common.edit')}</Button> : null}
        {expense ? (
          <label className="grid gap-1">
            <span>{t('expense.reschedule')}</span>
            <input type="date" className="h-11 rounded-xl border border-line px-3" value={when} onChange={(event) => setWhen(event.target.value)} />
            <Button variant="secondary" onClick={() => void reschedule()}>{t('common.save')}</Button>
          </label>
        ) : null}
        {item.source !== 'maintenance' ? <Button variant="danger" onClick={() => void remove()}>{t('common.delete')}</Button> : null}
      </div>
    </div>
  )
}
