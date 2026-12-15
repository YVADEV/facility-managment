import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { CurrencyDisplay, ErrorState, LoadingSkeleton, PageHeader, PropertySelector, StatusBadge } from '@/components/shared.tsx'
import { Button, SelectInput, TextInput } from '@/components/ui/primitives.tsx'
import { monthBounds } from '@/lib/dates.ts'
import { exportCsv, exportExcel, exportPdf } from '@/lib/export.ts'
import { annualRentalYield, costMetrics, expenseCategoryTotals, occupancy, periodMonthCount, propertyProfitability, summarize } from '@/lib/finance.ts'
import { formatMoney, formatPercent } from '@/lib/format.ts'
import { useI18n } from '@/lib/i18n.ts'
import { expenseStatus, incomeStatus } from '@/lib/status.ts'
import { bucharestToday } from '@/lib/dates.ts'
import { useDialogs } from '@/stores/dialogs.ts'
import { useSelection } from '@/stores/selection.ts'
import { propertyScope, useWorkspace, visibleProperties } from '@/features/workspace/useWorkspace.ts'

export function FinancesPage() {
  const { t, locale } = useI18n()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'overview'
  const selection = useSelection((state) => state.selection)
  const year = useSelection((state) => state.year)
  const month = useSelection((state) => state.month)
  const query = useWorkspace()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(0)
  const data = query.data
  const today = bucharestToday()
  const bounds = monthBounds(year, month)
  const properties = visibleProperties(data, selection)
  const ids = data ? propertyScope(data.properties.filter((property) => !property.archivedAt), selection) : null

  const report = useMemo(() => {
    if (!data || !ids) return null
    return summarize({
      expenses: data.expenses, expensePayments: data.expensePayments, incomes: data.incomes, incomePayments: data.incomePayments,
      rates: data.exchangeRates, from: bounds.from, to: bounds.to, propertyIds: ids, reporting: data.settings.reportingCurrency, today,
    })
  }, [data, ids, bounds.from, bounds.to, today])

  if (query.isLoading) return <LoadingSkeleton />
  if (query.isError || !data || !report || !ids) return <ErrorState onRetry={() => void query.refetch()} />

  const rows = [
    ...data.expenses.filter((expense) => ids.includes(expense.propertyId) && expense.dueDate >= bounds.from && expense.dueDate <= bounds.to).map((expense) => {
      const resolved = expenseStatus(expense, data.expensePayments, today)
      return { id: expense.id, kind: 'expense' as const, title: expense.title, propertyId: expense.propertyId, date: expense.dueDate, amountMinor: -resolved.remainingMinor || -expense.amountMinor, currency: expense.currency, status: resolved.status, categoryId: expense.categoryId }
    }),
    ...data.incomes.filter((income) => ids.includes(income.propertyId) && income.dueDate >= bounds.from && income.dueDate <= bounds.to).map((income) => {
      const resolved = incomeStatus(income, data.incomePayments, today)
      return { id: income.id, kind: 'income' as const, title: income.title, propertyId: income.propertyId, date: income.dueDate, amountMinor: income.amountMinor, currency: income.currency, status: resolved.status, categoryId: '' }
    }),
  ].filter((row) => (tab === 'income' ? row.kind === 'income' : tab === 'expenses' ? row.kind === 'expense' : true))
    .filter((row) => status === 'all' || row.status === status)
    .filter((row) => row.title.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => b.date.localeCompare(a.date))

  const pageRows = rows.slice(page * 20, page * 20 + 20)
  const categories = expenseCategoryTotals({
    expenses: data.expenses, expensePayments: data.expensePayments, incomes: data.incomes, incomePayments: data.incomePayments,
    rates: data.exchangeRates, from: bounds.from, to: bounds.to, propertyIds: ids, reporting: report.currency, today,
  })
  const profit = propertyProfitability({
    expenses: data.expenses, expensePayments: data.expensePayments, incomes: data.incomes, incomePayments: data.incomePayments,
    rates: data.exchangeRates, from: bounds.from, to: bounds.to, propertyIds: ids, reporting: report.currency, today,
  }, properties)
  const yieldRatio = annualRentalYield(report.noiMinor, periodMonthCount(bounds.from, bounds.to), properties, data.exchangeRates, report.currency, bounds.to)
  const costs = costMetrics(report.expenseMinor, properties)
  const occupied = occupancy(data.properties, data.leases, bounds.from, bounds.to, ids)

  function table() {
    return [['Data', 'Titlu', 'Sumă', 'Monedă', 'Stare'], ...rows.map((row) => [row.date, row.title, (row.amountMinor / 100).toFixed(2), row.currency, row.status])]
  }

  return (
    <div>
      <PageHeader title={t('finance.title')} actions={<><PropertySelector properties={data.properties} /><TextInput className="w-48" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('finance.search')} aria-label={t('finance.search')} /></>} />
      <div className="mb-4 flex gap-2" role="tablist">
        {[['overview', 'finance.overview'], ['income', 'finance.incomeTab'], ['expenses', 'finance.expenseTab'], ['reports', 'finance.reports']].map(([id, key]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`h-11 rounded-xl px-3 text-sm ${tab === id ? 'bg-primary-soft font-medium text-primary' : 'text-subtle'}`} onClick={() => setParams({ tab: id ?? 'overview' })}>{t(key as 'finance.overview')}</button>
        ))}
      </div>
      <p className="mb-4 text-sm text-subtle">{t('finance.note')}</p>
      {report.missingRate ? <p className="mb-4 rounded-xl bg-warning-soft px-3 py-2 text-sm">{t('dashboard.missingRate')}</p> : null}
      <section className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Metric label={t('dashboard.income')} value={formatMoney(report.incomeMinor, report.currency, locale)} />
        <Metric label={t('dashboard.expenses')} value={formatMoney(report.expenseMinor, report.currency, locale)} />
        <Metric label={t('dashboard.noi')} value={formatMoney(report.noiMinor, report.currency, locale)} />
        <Metric label={t('finance.outstandingIncome')} value={formatMoney(report.outstandingIncomeMinor, report.currency, locale)} />
        <Metric label={t('finance.outstandingExpense')} value={formatMoney(report.outstandingExpenseMinor, report.currency, locale)} />
      </section>
      {tab === 'reports' ? (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-surface p-4">
            <h2 className="font-semibold">{t('finance.categories')}</h2>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={categories} dataKey="amountMinor" nameKey="categoryId" innerRadius={50} outerRadius={80}>
                    {categories.map((item) => <Cell key={item.categoryId} fill={data.categories.find((category) => category.id === item.categoryId)?.color ?? '#98A2B3'} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-4 text-sm">
            <h2 className="font-semibold">{t('finance.profit')}</h2>
            {profit.map((item) => <p key={item.propertyId} className="mt-2 flex justify-between"><span>{data.properties.find((property) => property.id === item.propertyId)?.code}</span><CurrencyDisplay amountMinor={item.noiMinor} currency={report.currency} /></p>)}
            <p className="mt-4">{t('finance.yield')}: {yieldRatio == null ? '—' : formatPercent(yieldRatio, locale)}</p>
            <p>{t('finance.occupancy')}: {occupied.total ? formatPercent(occupied.rented / occupied.total, locale) : '—'}</p>
            <p>{t('finance.perProperty')}: {costs.perPropertyMinor == null ? '—' : formatMoney(costs.perPropertyMinor, report.currency, locale)}</p>
            <p>{t('finance.perSqm')}: {costs.perSqmMinor == null ? '—' : formatMoney(costs.perSqmMinor, report.currency, locale)}</p>
            <p>{t('finance.cash')}: {formatMoney(report.cashFlowAfterFinancingMinor, report.currency, locale)}</p>
            <div className="mt-4 flex gap-2">
              <Button variant="secondary" onClick={() => exportCsv('estate-os.csv', table())}>{t('finance.csv')}</Button>
              <Button variant="secondary" onClick={() => exportExcel('estate-os.xls', table())}>{t('finance.excel')}</Button>
              <Button variant="secondary" onClick={() => exportPdf('estate-os.pdf', t('finance.title'), table())}>{t('finance.pdf')}</Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-6 overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="flex gap-2 border-b border-line p-3">
            <SelectInput className="w-40" value={status} onChange={(event) => setStatus(event.target.value)} aria-label={t('common.status')}>
              <option value="all">{t('common.all')}</option>
              {(['paid', 'due', 'partial', 'overdue', 'estimated'] as const).map((item) => <option key={item} value={item}>{t(`status.${item}`)}</option>)}
            </SelectInput>
            <Button variant="secondary" onClick={() => useDialogs.getState().openExpense()}>{t('dashboard.addExpense')}</Button>
          </div>
          {pageRows.length === 0 ? <p className="p-4 text-sm text-subtle">{t('finance.empty')}</p> : pageRows.map((row) => (
            <button key={`${row.kind}-${row.id}`} type="button" className="flex w-full items-center gap-3 border-b border-divider px-4 py-3 text-left last:border-0" onClick={() => row.kind === 'expense' ? useDialogs.getState().openExpense({ id: row.id }) : undefined}>
              <span className="w-24 text-xs text-subtle">{row.date}</span>
              <span className="min-w-0 flex-1 text-sm">{row.title}</span>
              <span className="text-xs text-subtle">{data.properties.find((property) => property.id === row.propertyId)?.code}</span>
              <span className={row.kind === 'income' ? 'text-sm font-medium text-success tabular-nums' : 'text-sm tabular-nums'}>{formatMoney(row.amountMinor, row.currency, locale)}</span>
              <StatusBadge status={row.status} />
            </button>
          ))}
          <div className="flex justify-between p-3 text-sm">
            <Button variant="ghost" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>{t('common.back')}</Button>
            <Button variant="ghost" disabled={(page + 1) * 20 >= rows.length} onClick={() => setPage((value) => value + 1)}>{t('common.next')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-2xl border border-line bg-surface p-4"><p className="text-xs text-subtle">{label}</p><p className="mt-2 text-xl font-semibold tabular-nums">{value}</p></div>
}
