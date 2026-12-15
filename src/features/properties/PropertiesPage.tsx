import { LayoutGrid, List, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { monthBounds } from '@/lib/dates.ts'
import { bucharestToday } from '@/lib/dates.ts'
import { summarize } from '@/lib/finance.ts'
import { useI18n } from '@/lib/i18n.ts'
import { useSelection } from '@/stores/selection.ts'
import { CurrencyDisplay, EmptyState, ErrorState, LoadingSkeleton, OccupancyBadge, PageHeader, SearchInput } from '@/components/shared.tsx'
import { Button, SelectInput } from '@/components/ui/primitives.tsx'
import { useWorkspace, visibleProperties } from '@/features/workspace/useWorkspace.ts'
import type { OccupancyStatus } from '@/types/domain.ts'

export function PropertiesPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const selection = useSelection((state) => state.selection)
  const year = useSelection((state) => state.year)
  const month = useSelection((state) => state.month)
  const query = useWorkspace()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<OccupancyStatus | 'all'>('all')
  const [archived, setArchived] = useState(false)
  const [mode, setMode] = useState<'grid' | 'list'>('grid')
  const [sort, setSort] = useState<'name' | 'income' | 'expense'>('name')
  const today = bucharestToday()

  const cards = useMemo(() => {
    const data = query.data
    if (!data) return []
    const bounds = monthBounds(year, month)
    return data.properties
      .filter((property) => (archived ? property.archivedAt : !property.archivedAt))
      .filter((property) => visibleProperties({ ...data, properties: data.properties.filter((item) => !item.archivedAt || archived) }, selection).some((item) => item.id === property.id) || selection.mode === 'all')
      .filter((property) => status === 'all' || property.occupancyStatus === status)
      .filter((property) => `${property.name} ${property.addressLine} ${property.code}`.toLowerCase().includes(search.toLowerCase()))
      .map((property) => {
        const report = summarize({
          expenses: data.expenses,
          expensePayments: data.expensePayments,
          incomes: data.incomes,
          incomePayments: data.incomePayments,
          rates: data.exchangeRates,
          from: bounds.from,
          to: bounds.to,
          propertyIds: [property.id],
          reporting: data.settings.reportingCurrency,
          today,
        })
        return { property, report, image: data.images.find((image) => image.propertyId === property.id) }
      })
      .sort((a, b) => {
        if (sort === 'income') return b.report.incomeMinor - a.report.incomeMinor
        if (sort === 'expense') return b.report.expenseMinor - a.report.expenseMinor
        return a.property.name.localeCompare(b.property.name)
      })
  }, [query.data, selection, search, status, archived, sort, year, month, today])

  if (query.isLoading) return <LoadingSkeleton />
  if (query.isError) return <ErrorState onRetry={() => void query.refetch()} />

  return (
    <div>
      <PageHeader title={t('properties.title')} subtitle={t('properties.subtitle')} actions={
        <>
          <div className="w-56"><SearchInput value={search} onChange={setSearch} placeholder={t('properties.search')} /></div>
          <SelectInput className="w-40" value={status} onChange={(event) => setStatus(event.target.value as OccupancyStatus | 'all')} aria-label={t('common.status')}>
            <option value="all">{t('common.all')}</option>
            {(['rented', 'vacant', 'renovation', 'personal', 'unavailable'] as const).map((item) => <option key={item} value={item}>{t(`occupancy.${item}`)}</option>)}
          </SelectInput>
          <SelectInput className="w-40" value={sort} onChange={(event) => setSort(event.target.value as 'name' | 'income' | 'expense')}>
            <option value="name">{t('properties.sortName')}</option>
            <option value="income">{t('properties.sortIncome')}</option>
            <option value="expense">{t('properties.sortExpense')}</option>
          </SelectInput>
          <Button variant="secondary" onClick={() => setArchived((value) => !value)}>{archived ? t('properties.active') : t('properties.archived')}</Button>
          <Button variant="secondary" size="icon" aria-label={t('properties.grid')} onClick={() => setMode('grid')}><LayoutGrid size={16} /></Button>
          <Button variant="secondary" size="icon" aria-label={t('properties.list')} onClick={() => setMode('list')}><List size={16} /></Button>
          <Button onClick={() => navigate('/app/properties/new')}><Plus size={16} />{t('properties.new')}</Button>
        </>
      } />
      {cards.length === 0 ? <EmptyState title={t('properties.empty')} /> : (
        <div className={mode === 'grid' ? 'grid gap-4 md:grid-cols-2 xl:grid-cols-3' : 'grid gap-3'}>
          {cards.map(({ property, report, image }) => (
            <button key={property.id} type="button" className="overflow-hidden rounded-2xl border border-line bg-surface text-left" onClick={() => navigate(`/app/properties/${property.id}`)}>
              {mode === 'grid' ? <img src={image?.href} alt="" className="h-40 w-full object-cover" /> : null}
              <div className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold">{property.name}</h2>
                    <p className="text-xs text-subtle">{property.addressLine}</p>
                  </div>
                  <OccupancyBadge status={property.occupancyStatus} />
                </div>
                <p className="text-xs text-subtle">{t('properties.area', { area: property.areaSqm })} · {t('properties.rooms', { count: property.rooms })}</p>
                <div className="flex justify-between text-sm">
                  <span className="text-subtle">{t('properties.rent')}</span>
                  <CurrencyDisplay amountMinor={property.monthlyRentMinor} currency={property.rentCurrency} />
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-subtle">{t('properties.expensesMonth')}</span>
                  <CurrencyDisplay amountMinor={report.expenseMinor} currency={report.currency} />
                </div>
                <div className="flex justify-between text-sm font-medium">
                  <span>{t('properties.net')}</span>
                  <CurrencyDisplay amountMinor={report.noiMinor} currency={report.currency} />
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
