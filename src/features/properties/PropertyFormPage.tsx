import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { useInvalidate, useRepository } from '@/app/repository.tsx'
import { Button, Field, SelectInput, TextArea, TextInput } from '@/components/ui/primitives.tsx'
import { PageHeader } from '@/components/shared.tsx'
import { isAppError } from '@/lib/errors.ts'
import { useI18n } from '@/lib/i18n.ts'
import { majorToMinor } from '@/lib/money.ts'
import { useWorkspace } from '@/features/workspace/useWorkspace.ts'
import type { Currency, OccupancyStatus, UtilityType } from '@/types/domain.ts'

const STEPS = ['properties.stepGeneral', 'properties.stepFinance', 'properties.stepUtilities', 'properties.stepPhotos'] as const
const UTILITY_TYPES: UtilityType[] = ['gas', 'electricity', 'water', 'internet', 'maintenance_fee', 'waste']

export function PropertyFormPage() {
  const { id } = useParams()
  const { t } = useI18n()
  const navigate = useNavigate()
  const repo = useRepository()
  const invalidate = useInvalidate()
  const workspace = useWorkspace()
  const existing = workspace.data?.properties.find((property) => property.id === id)
  const [step, setStep] = useState(0)
  const [form, setForm] = useState({
    name: existing?.name ?? '',
    addressLine: existing?.addressLine ?? '',
    city: existing?.city ?? 'Cluj-Napoca',
    postalCode: existing?.postalCode ?? '',
    country: existing?.country ?? 'România',
    areaSqm: existing?.areaSqm?.toString() ?? '',
    rooms: existing?.rooms?.toString() ?? '',
    floor: existing?.floor?.toString() ?? '',
    occupancyStatus: existing?.occupancyStatus ?? 'vacant' as OccupancyStatus,
    notes: existing?.notes ?? '',
    rent: existing ? (existing.monthlyRentMinor / 100).toString() : '',
    rentCurrency: existing?.rentCurrency ?? 'RON' as Currency,
    value: existing?.estimatedValueMinor ? (existing.estimatedValueMinor / 100).toString() : '',
    valueCurrency: existing?.valueCurrency ?? 'RON' as Currency,
    dueDay: '5',
  })
  const [utilities, setUtilities] = useState<UtilityType[]>([])
  const [photos, setPhotos] = useState<File[]>([])
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    if (!existing || hydrated) return
    setForm({
      name: existing.name,
      addressLine: existing.addressLine,
      city: existing.city,
      postalCode: existing.postalCode,
      country: existing.country,
      areaSqm: String(existing.areaSqm),
      rooms: String(existing.rooms),
      floor: existing.floor == null ? '' : String(existing.floor),
      occupancyStatus: existing.occupancyStatus,
      notes: existing.notes,
      rent: (existing.monthlyRentMinor / 100).toString(),
      rentCurrency: existing.rentCurrency,
      value: existing.estimatedValueMinor == null ? '' : (existing.estimatedValueMinor / 100).toString(),
      valueCurrency: existing.valueCurrency ?? 'RON',
      dueDay: '5',
    })
    setHydrated(true)
  }, [existing, hydrated])

  async function save() {
    const rent = majorToMinor(form.rent || '0') ?? 0
    const value = form.value ? majorToMinor(form.value) : null
    try {
      const property = await repo.saveProperty(existing?.id ?? null, {
        name: form.name,
        addressLine: form.addressLine,
        city: form.city,
        postalCode: form.postalCode,
        country: form.country,
        areaSqm: Number(form.areaSqm || 0),
        rooms: Number(form.rooms || 0),
        floor: form.floor === '' ? null : Number(form.floor),
        occupancyStatus: form.occupancyStatus,
        monthlyRentMinor: rent,
        rentCurrency: form.rentCurrency,
        estimatedValueMinor: value,
        valueCurrency: value == null ? null : form.valueCurrency,
        notes: form.notes,
      })
      for (const type of utilities) {
        await repo.saveUtility({
          propertyId: property.id,
          type,
          provider: '',
          customerNumber: '',
          contractNumber: '',
          billingFrequency: 'monthly',
          estimatedMonthlyMinor: 0,
          currency: 'RON',
          nextDueDate: new Date().toISOString().slice(0, 10),
          paymentResponsibility: 'owner',
          ownerShareBps: 10000,
          active: true,
        })
      }
      for (const file of photos) {
        const bytes = new Uint8Array(await file.arrayBuffer())
        await repo.addPropertyImage(property.id, { name: file.name, mimeType: file.type || 'image/jpeg', bytes })
      }
      toast.success(t('properties.saved'))
      await invalidate()
      navigate(`/app/properties/${property.id}`)
    } catch (error) {
      toast.error(isAppError(error) ? error.message : t('error.title'))
    }
  }

  return (
    <div>
      <PageHeader title={existing ? t('property.edit') : t('properties.new')} subtitle={t(STEPS[step] ?? 'properties.stepGeneral')} />
      <ol className="mb-6 flex flex-wrap gap-2 text-sm">
        {STEPS.map((label, index) => <li key={label} className={index === step ? 'font-medium text-primary' : 'text-subtle'}>{index + 1}. {t(label)}</li>)}
      </ol>
      <div className="max-w-2xl rounded-2xl border border-line bg-surface p-6">
        {step === 0 ? (
          <div className="grid gap-3">
            <Field label={t('properties.name')}><TextInput value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></Field>
            <Field label={t('properties.address')}><TextInput value={form.addressLine} onChange={(event) => setForm((current) => ({ ...current, addressLine: event.target.value }))} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('properties.city')}><TextInput value={form.city} onChange={(event) => setForm((current) => ({ ...current, city: event.target.value }))} /></Field>
              <Field label={t('properties.postal')}><TextInput value={form.postalCode} onChange={(event) => setForm((current) => ({ ...current, postalCode: event.target.value }))} /></Field>
            </div>
            <Field label={t('properties.country')}><TextInput value={form.country} onChange={(event) => setForm((current) => ({ ...current, country: event.target.value }))} /></Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={t('properties.surface')}><TextInput inputMode="decimal" value={form.areaSqm} onChange={(event) => setForm((current) => ({ ...current, areaSqm: event.target.value }))} /></Field>
              <Field label={t('properties.roomCount')}><TextInput inputMode="numeric" value={form.rooms} onChange={(event) => setForm((current) => ({ ...current, rooms: event.target.value }))} /></Field>
              <Field label={t('properties.floor')}><TextInput inputMode="numeric" value={form.floor} onChange={(event) => setForm((current) => ({ ...current, floor: event.target.value }))} /></Field>
            </div>
            <Field label={t('common.status')}>
              <SelectInput value={form.occupancyStatus} onChange={(event) => setForm((current) => ({ ...current, occupancyStatus: event.target.value as OccupancyStatus }))}>
                {(['rented', 'vacant', 'renovation', 'personal', 'unavailable'] as const).map((item) => <option key={item} value={item}>{t(`occupancy.${item}`)}</option>)}
              </SelectInput>
            </Field>
            <Field label={t('common.notes')}><TextArea value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} /></Field>
          </div>
        ) : null}
        {step === 1 ? (
          <div className="grid gap-3">
            <p className="text-sm text-subtle">{t('properties.skip')}</p>
            <Field label={t('properties.rent')}><TextInput value={form.rent} onChange={(event) => setForm((current) => ({ ...current, rent: event.target.value }))} /></Field>
            <Field label={t('common.currency')}>
              <SelectInput value={form.rentCurrency} onChange={(event) => setForm((current) => ({ ...current, rentCurrency: event.target.value as Currency }))}><option>RON</option><option>EUR</option></SelectInput>
            </Field>
            <Field label={t('properties.value')}><TextInput value={form.value} onChange={(event) => setForm((current) => ({ ...current, value: event.target.value }))} /></Field>
            <Field label={t('properties.dueDay')}><TextInput inputMode="numeric" value={form.dueDay} onChange={(event) => setForm((current) => ({ ...current, dueDay: event.target.value }))} /></Field>
          </div>
        ) : null}
        {step === 2 ? (
          <div className="grid gap-2">
            <p className="text-sm text-subtle">{t('properties.skip')}</p>
            {UTILITY_TYPES.map((type) => (
              <label key={type} className="flex h-11 items-center gap-3 text-sm">
                <input type="checkbox" checked={utilities.includes(type)} onChange={() => setUtilities((current) => current.includes(type) ? current.filter((item) => item !== type) : [...current, type])} />
                {type}
              </label>
            ))}
          </div>
        ) : null}
        {step === 3 ? (
          <div className="grid gap-3">
            <p className="text-sm text-subtle">{t('properties.skip')}</p>
            <input type="file" accept="image/*" multiple aria-label={t('properties.stepPhotos')} onChange={(event) => setPhotos([...(event.target.files ?? [])])} />
            {photos.length ? <p className="text-sm text-subtle">{photos.map((file) => file.name).join(', ')}</p> : null}
          </div>
        ) : null}
        <div className="mt-6 flex justify-between">
          <Button variant="secondary" onClick={() => setStep((value) => Math.max(0, value - 1))} disabled={step === 0}>{t('common.back')}</Button>
          {step < 3 ? <Button onClick={() => setStep((value) => value + 1)} disabled={step === 0 && (!form.name.trim() || !form.addressLine.trim() || !form.city.trim())}>{t('common.next')}</Button> : <Button onClick={() => void save()}>{t('properties.create')}</Button>}
        </div>
        {step > 0 && step < 3 ? <Button className="mt-3" variant="ghost" onClick={() => void save()}>{t('common.save')}</Button> : null}
      </div>
    </div>
  )
}
