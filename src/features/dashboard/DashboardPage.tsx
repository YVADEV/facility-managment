import { Banknote, Building, ChevronLeft, ChevronRight, Plus, TrendingUp, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { attentionItems } from '@/lib/attention.ts'
import { bucharestToday, monthBounds, shiftMonth } from '@/lib/dates.ts'
import { expenseStatus } from '@/lib/status.ts'
import { occupancy, percentChange, seriesEnding, summarize } from '@/lib/finance.ts'
import { formatMoney, formatMonth } from '@/lib/format.ts'
import { useI18n } from '@/lib/i18n.ts'
import { useDialogs } from '@/stores/dialogs.ts'
import { useSelection } from '@/stores/selection.ts'
import { useSession } from '@/stores/session.ts'
import { CurrencyDisplay, EmptyState, ErrorState, ExpenseCategoryIcon, FinancialCard, LoadingSkeleton, OccupancyBadge, PageHeader, PropertySelector } from '@/components/shared.tsx'
import { Button } from '@/components/ui/primitives.tsx'
import { propertyScope, useWorkspace, visibleProperties } from '@/features/workspace/useWorkspace.ts'

export function DashboardPage() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const session = useSession((state) => state.session)
  const selection = useSelection((state) => state.selection)
  const year = useSelection((state) => state.year)
  const month = useSelection((state) => state.month)
  const setMonth = useSelection((state) => state.setMonth)
  const query = useWorkspace()
  const [span, setSpan] = useState<1 | 3 | 6 | 12>(6)
  const [menu, setMenu] = useState(false)
  const openExpense = useDialogs((state) => state.openExpense)
  const today = bucharestToday()

  const view = useMemo(() => {
    const data = query.data
    if (!data || !session) return null
    const properties = visibleProperties(data, selection)
    const ids = propertyScope(data.properties.filter((property) => !property.archivedAt), selection)
    const bounds = monthBounds(year, month)
    const previous = shiftMonth(year, month, -1)
    const previousBounds = monthBounds(previous.year, previous.month)
    const input = {
      expenses: data.expenses,
      expensePayments: data.expensePayments,
      incomes: data.incomes,
      incomePayments: data.incomePayments,
      rates: data.exchangeRates,
      propertyIds: ids,
      reporting: data.settings.reportingCurrency,
      today,
    }
    const current = summarize({ ...input, from: bounds.from, to: bounds.to })
    const prev = summarize({ ...input, from: previousBounds.from, to: previousBounds.to })
    const occupied = occupancy(data.properties, data.leases, bounds.from, bounds.to, ids)
    const upcoming = data.expenses
      .filter((expense) => ids?.includes(expense.propertyId))
      .map((expense) => ({ expense, status: expenseStatus(expense, data.expensePayments, today) }))
      .filter((item) => item.expense.dueDate >= today && item.status.remainingMinor > 0 && item.status.status !== 'cancelled')
      .sort((a, b) => a.expense.dueDate.localeCompare(b.expense.dueDate))
      .slice(0, 5)
    const chart = seriesEnding(input, year, month, span).map((point) => ({
      label: formatMonth(point.year, point.month, locale).split(' ')[0] ?? '',
      income: point.incomeMinor == null ? 0 : point.incomeMinor / 100,
      expense: point.expenseMinor == null ? 0 : point.expenseMinor / 100,
    }))
    const alerts = attentionItems({
      today,
      properties,
      expenses: data.expenses,
      expensePayments: data.expensePayments,
      incomes: data.incomes,
      incomePayments: data.incomePayments,
      leases: data.leases,
      tickets: data.tickets,
      documents: data.documents,
      inventory: data.inventory,
    }).filter((item) => item.propertyId == null || properties.some((property) => property.id === item.propertyId))
    return { properties, current, prev, occupied, upcoming, chart, alerts, currency: data.settings.reportingCurrency, categories: data.categories, images: data.images }
  }, [query.data, selection, year, month, span, today, locale, session])

  if (query.isLoading) return <LoadingSkeleton rows={4} />
  if (query.isError || !view) return <ErrorState onRetry={() => void query.refetch()} />

  return (
    <div>
      <PageHeader
        title={t('dashboard.welcome', { name: session?.firstName ?? '' })}
        subtitle={t('dashboard.subtitle')}
        context={selection.mode === 'all' ? t('selector.all') : undefined}
        actions={
          <>
            <PropertySelector properties={query.data?.properties ?? []} />
            <div className="flex h-11 items-center rounded-xl border border-line bg-surface">
              <Button variant="ghost" size="icon" aria-label={t('common.back')} onClick={() => { const next = shiftMonth(year, month, -1); setMonth(next.year, next.month) }}><ChevronLeft size={18} /></Button>
              <span className="min-w-32 text-center text-sm font-medium capitalize">{formatMonth(year, month, locale)}</span>
              <Button variant="ghost" size="icon" aria-label={t('common.next')} onClick={() => { const next = shiftMonth(year, month, 1); setMonth(next.year, next.month) }}><ChevronRight size={18} /></Button>
            </div>
            <div className="relative">
              <Button onClick={() => setMenu((value) => !value)}><Plus size={16} />{t('dashboard.add')}</Button>
              {menu ? (
                <div className="absolute right-0 z-20 mt-2 w-56 rounded-2xl border border-line bg-surface p-1 shadow-sm" role="menu">
                  <MenuButton label={t('dashboard.addExpense')} onClick={() => { setMenu(false); openExpense() }} />
                  <MenuButton label={t('dashboard.addIncome')} onClick={() => { setMenu(false); useDialogs.getState().setIncomeOpen(true) }} />
                  <MenuButton label={t('dashboard.addProperty')} onClick={() => { setMenu(false); navigate('/app/properties/new') }} />
                  <MenuButton label={t('dashboard.addTicket')} onClick={() => { setMenu(false); navigate('/app/maintenance?new=1') }} />
                  <MenuButton label={t('dashboard.addDocument')} onClick={() => { setMenu(false); navigate('/app/documents?upload=1') }} />
                </div>
              ) : null}
            </div>
          </>
        }
      />
      {view.current.missingRate ? <p className="mb-4 rounded-xl bg-warning-soft px-3 py-2 text-sm">{t('dashboard.missingRate')}</p> : null}
      {view.current.includesEstimates ? <p className="mb-4 text-xs text-subtle">{t('dashboard.estimates')}</p> : null}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <FinancialCard icon={<TrendingUp size={16} />} label={t('dashboard.income')} value={formatMoney(view.current.incomeMinor, view.currency, locale)} comparison={percentChange(view.current.incomeMinor, view.prev.incomeMinor)} onClick={() => navigate('/app/finances?tab=income')} />
        <FinancialCard icon={<Wallet size={16} />} label={t('dashboard.expenses')} value={formatMoney(view.current.expenseMinor, view.currency, locale)} comparison={percentChange(view.current.expenseMinor, view.prev.expenseMinor)} onClick={() => navigate('/app/finances?tab=expenses')} />
        <FinancialCard icon={<Banknote size={16} />} label={t('dashboard.noi')} value={formatMoney(view.current.noiMinor, view.currency, locale)} comparison={percentChange(view.current.noiMinor, view.prev.noiMinor)} onClick={() => navigate('/app/finances')} />
        <FinancialCard icon={<Building size={16} />} label={t('dashboard.occupied')} value={`${view.occupied.rented} / ${view.occupied.total}`} onClick={() => navigate('/app/properties')} />
      </section>
      <section className="mt-6 grid gap-4 xl:grid-cols-5">
        <div className="rounded-2xl border border-line bg-surface p-5 xl:col-span-2">
          <h2 className="text-base font-semibold">{t('dashboard.upcoming')}</h2>
          <div className="mt-4 space-y-2">
            {view.upcoming.length === 0 ? <p className="text-sm text-subtle">{t('dashboard.noUpcoming')}</p> : view.upcoming.map(({ expense, status }) => {
              const category = view.categories.find((item) => item.id === expense.categoryId)
              const property = view.properties.find((item) => item.id === expense.propertyId)
              return (
                <button key={expense.id} type="button" className="flex w-full items-center gap-3 rounded-xl px-1 py-2 text-left hover:bg-surface-2" onClick={() => openExpense({ id: expense.id })}>
                  <ExpenseCategoryIcon icon={category?.icon ?? 'file'} color={category?.color ?? '#98A2B3'} label={category?.nameRo ?? expense.title} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{expense.title}</span>
                    <span className="block text-xs text-subtle">{property?.code} · {expense.dueDate}</span>
                  </span>
                  <span className="text-right">
                    <CurrencyDisplay amountMinor={status.remainingMinor} currency={expense.currency} className="text-sm font-medium" />
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5 xl:col-span-3">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{t('dashboard.performance')}</h2>
            <div className="flex gap-1" role="tablist">
              {([1, 3, 6, 12] as const).map((value) => (
                <button key={value} type="button" role="tab" aria-selected={span === value} className={`h-9 rounded-lg px-3 text-xs font-medium ${span === value ? 'bg-primary-soft text-primary' : 'text-subtle'}`} onClick={() => setSpan(value)}>{t(value === 1 ? 'chart.1' : value === 3 ? 'chart.3' : value === 6 ? 'chart.6' : 'chart.12')}</button>
              ))}
            </div>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={view.chart}>
                <XAxis dataKey="label" tick={{ fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis hide />
                <Tooltip formatter={(value) => formatMoney(Math.round(Number(value) * 100), view.currency, locale)} />
                <Bar dataKey="income" name={t('chart.income')} fill="var(--primary)" radius={[6, 6, 0, 0]} />
                <Bar dataKey="expense" name={t('chart.expense')} fill="#98A2B3" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>
      <section className="mt-8">
        <h2 className="mb-3 text-xl font-semibold">{t('dashboard.properties')}</h2>
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          {view.properties.map((property) => {
            const image = view.images.find((item) => item.propertyId === property.id)
            const unpaid = query.data?.expenses.filter((expense) => expense.propertyId === property.id && expenseStatus(expense, query.data?.expensePayments ?? [], today).status === 'overdue').length ?? 0
            return (
              <button key={property.id} type="button" className="flex w-full items-center gap-4 border-b border-divider px-4 py-3 text-left last:border-0 hover:bg-surface-2" onClick={() => navigate(`/app/properties/${property.id}`)}>
                <img src={image?.href} alt="" className="h-12 w-16 rounded-lg object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{property.name}</span>
                  <span className="block truncate text-xs text-subtle">{property.addressLine}</span>
                </span>
                <OccupancyBadge status={property.occupancyStatus} />
                <CurrencyDisplay amountMinor={property.monthlyRentMinor} currency={property.rentCurrency} className="hidden text-sm font-medium sm:block" />
                {unpaid ? <span className="rounded-full bg-danger-soft px-2 py-1 text-xs text-danger">{unpaid}</span> : null}
              </button>
            )
          })}
        </div>
      </section>
      <section className="mt-8">
        <h2 className="mb-3 text-xl font-semibold">{t('dashboard.attention')}</h2>
        {view.alerts.length === 0 ? <EmptyState title={t('dashboard.noAttention')} /> : (
          <div className="grid gap-2">
            {view.alerts.slice(0, 6).map((item) => (
              <button key={item.id} type="button" className="flex items-center justify-between rounded-2xl border border-line bg-surface px-4 py-3 text-left" onClick={() => navigate(item.href)}>
                <span className="text-sm font-medium">{t(`attention.${item.kind}`, { count: item.count })}</span>
                <span className="text-xs text-subtle">{item.count}</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

function MenuButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" role="menuitem" className="flex h-11 w-full items-center rounded-xl px-3 text-left text-sm hover:bg-surface-2" onClick={onClick}>{label}</button>
}
