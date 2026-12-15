import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { useInvalidate, useRepository } from '@/app/repository.tsx'
import { Button, Dialog, Field, SelectInput, Switch, TextArea, TextInput } from '@/components/ui/primitives.tsx'
import { isAppError } from '@/lib/errors.ts'
import { useI18n } from '@/lib/i18n.ts'
import { majorToMinor } from '@/lib/money.ts'
import { bucharestToday } from '@/lib/dates.ts'
import { findDuplicateInvoice } from '@/lib/duplicates.ts'
import { emptyExtraction, scanInvoice, type ExtractedInvoice } from '@/lib/scan.ts'
import { useDialogs } from '@/stores/dialogs.ts'
import { useSelection } from '@/stores/selection.ts'
import { useSession } from '@/stores/session.ts'
import { useWorkspace } from '@/features/workspace/useWorkspace.ts'
import type { ExpenseInput } from '@/lib/data/types.ts'

const expenseSchema = z.object({
  propertyId: z.string().min(1),
  categoryId: z.string().min(1),
  amount: z.string().min(1),
  currency: z.enum(['RON', 'EUR']),
  dueDate: z.string().min(1),
  provider: z.string(),
  invoiceNumber: z.string(),
  invoiceDate: z.string(),
  description: z.string(),
  notes: z.string(),
  responsibility: z.enum(['owner', 'tenant', 'reimbursable', 'split']),
  recurring: z.boolean(),
  frequency: z.enum(['weekly', 'monthly', 'quarterly', 'semiannual', 'yearly', 'custom']),
  estimated: z.boolean(),
  scope: z.enum(['one', 'future', 'series']),
})

type ExpenseForm = z.infer<typeof expenseSchema>

const incomeSchema = z.object({
  propertyId: z.string().min(1),
  type: z.enum(['rent', 'reimbursement', 'other', 'deposit']),
  title: z.string().min(1),
  amount: z.string().min(1),
  currency: z.enum(['RON', 'EUR']),
  dueDate: z.string().min(1),
  notes: z.string(),
  recurring: z.boolean(),
  frequency: z.enum(['weekly', 'monthly', 'quarterly', 'semiannual', 'yearly', 'custom']),
})

type IncomeForm = z.infer<typeof incomeSchema>

function showError(error: unknown, fallback: string) {
  toast.error(isAppError(error) ? error.message : fallback)
}

export function GlobalDialogs() {
  const expense = useDialogs((state) => state.expense)
  const incomeOpen = useDialogs((state) => state.incomeOpen)
  const scanOpen = useDialogs((state) => state.scanOpen)
  return (
    <>
      <ExpenseDialog open={expense != null} draft={expense} />
      <IncomeDialog open={incomeOpen} />
      <ScanDialog open={scanOpen} />
    </>
  )
}

function ExpenseDialog({ open, draft }: { open: boolean; draft: { id?: string; propertyId?: string; dueDate?: string } | null }) {
  const { t, locale } = useI18n()
  const repo = useRepository()
  const invalidate = useInvalidate()
  const workspace = useWorkspace()
  const selection = useSelection((state) => state.selection)
  const close = useDialogs((state) => state.closeExpense)
  const [more, setMore] = useState(false)
  const [duplicate, setDuplicate] = useState(false)
  const properties = (workspace.data?.properties ?? []).filter((property) => !property.archivedAt)
  const categories = (workspace.data?.categories ?? []).filter((category) => category.key !== 'rent')
  const existing = workspace.data?.expenses.find((expense) => expense.id === draft?.id)
  const single = selection.mode === 'some' ? selection.ids[0] : properties[0]?.id
  const defaultCategoryId = categories[0]?.id ?? ''
  const form = useForm<ExpenseForm>({
    resolver: zodResolver(expenseSchema),
    defaultValues: emptyExpense(single, defaultCategoryId, draft?.dueDate),
  })

  useEffect(() => {
    if (!open) return
    setDuplicate(false)
    setMore(Boolean(existing))
    if (existing) {
      form.reset({
        propertyId: existing.propertyId,
        categoryId: existing.categoryId,
        amount: (existing.amountMinor / 100).toFixed(2),
        currency: existing.currency,
        dueDate: existing.dueDate,
        provider: existing.provider,
        invoiceNumber: existing.invoiceNumber,
        invoiceDate: existing.invoiceDate ?? '',
        description: existing.description,
        notes: existing.notes,
        responsibility: existing.responsibility,
        recurring: Boolean(existing.recurringRuleId),
        frequency: 'monthly',
        estimated: existing.statusOverride === 'estimated',
        scope: 'one',
      })
    } else {
      form.reset(emptyExpense(draft?.propertyId ?? single, defaultCategoryId, draft?.dueDate))
    }
  }, [open, existing, draft, single, defaultCategoryId, form])

  async function submit(values: ExpenseForm, confirmDuplicate = false) {
    const amountMinor = majorToMinor(values.amount)
    if (amountMinor == null || amountMinor <= 0) {
      form.setError('amount', { message: locale === 'ro' ? 'Sumă invalidă' : 'Invalid amount' })
      return
    }
    const category = categories.find((item) => item.id === values.categoryId)
    const input: ExpenseInput = {
      id: draft?.id,
      propertyId: values.propertyId,
      categoryId: values.categoryId,
      title: category ? (locale === 'ro' ? category.nameRo : category.nameEn) : '',
      amountMinor,
      currency: values.currency,
      dueDate: values.dueDate,
      invoiceDate: values.invoiceDate || null,
      provider: values.provider,
      invoiceNumber: values.invoiceNumber,
      description: values.description,
      notes: values.notes,
      responsibility: values.responsibility,
      ownerShareBps: values.responsibility === 'split' ? 5000 : 10000,
      classification: category?.classification,
      estimated: values.estimated,
      recurring: values.recurring,
      frequency: values.frequency,
      interval: 1,
      intervalUnit: values.frequency === 'weekly' ? 'week' : 'month',
      scope: values.scope,
      confirmDuplicate,
    }
    try {
      await repo.saveExpense(input)
      toast.success(t('expense.saved'))
      close()
      await invalidate()
    } catch (error) {
      if (isAppError(error) && error.code === 'duplicate_invoice') {
        setDuplicate(true)
        return
      }
      showError(error, t('error.title'))
    }
  }

  return (
    <Dialog open={open} title={draft?.id ? t('expense.edit') : t('expense.new')} onClose={close}>
      <form className="grid gap-3" onSubmit={form.handleSubmit((values) => submit(values))}>
        <Field label={t('common.property')}>
          <SelectInput {...form.register('propertyId')}>
            <option value="">{t('common.property')}</option>
            {properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
          </SelectInput>
        </Field>
        <Field label={t('expense.category')}>
          <SelectInput {...form.register('categoryId')}>
            {categories.map((category) => <option key={category.id} value={category.id}>{locale === 'ro' ? category.nameRo : category.nameEn}</option>)}
          </SelectInput>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('common.amount')} error={form.formState.errors.amount?.message}>
            <TextInput inputMode="decimal" {...form.register('amount')} />
          </Field>
          <Field label={t('common.currency')}>
            <SelectInput {...form.register('currency')}>
              <option value="RON">RON</option>
              <option value="EUR">EUR</option>
            </SelectInput>
          </Field>
        </div>
        <Field label={t('expense.due')}>
          <TextInput type="date" {...form.register('dueDate')} />
        </Field>
        <Switch checked={form.watch('recurring')} onChange={(value) => form.setValue('recurring', value)} label={t('expense.recurring')} />
        {form.watch('recurring') ? (
          <Field label={t('expense.frequency')}>
            <SelectInput {...form.register('frequency')}>
              {(['weekly', 'monthly', 'quarterly', 'semiannual', 'yearly', 'custom'] as const).map((frequency) => <option key={frequency} value={frequency}>{t(`freq.${frequency}`)}</option>)}
            </SelectInput>
          </Field>
        ) : null}
        {existing?.recurringRuleId ? (
          <Field label={t('expense.scopeOne')}>
            <SelectInput {...form.register('scope')}>
              <option value="one">{t('expense.scopeOne')}</option>
              <option value="future">{t('expense.scopeFuture')}</option>
              <option value="series">{t('expense.scopeSeries')}</option>
            </SelectInput>
          </Field>
        ) : null}
        <button type="button" className="text-left text-sm font-medium text-primary" onClick={() => setMore((value) => !value)}>{t('expense.more')}</button>
        {more ? (
          <div className="grid gap-3">
            <Field label={t('expense.provider')}><TextInput {...form.register('provider')} /></Field>
            <Field label={t('expense.invoiceNumber')}><TextInput {...form.register('invoiceNumber')} /></Field>
            <Field label={t('expense.invoiceDate')}><TextInput type="date" {...form.register('invoiceDate')} /></Field>
            <Field label={t('expense.description')}><TextArea {...form.register('description')} /></Field>
            <Field label={t('common.notes')}><TextArea {...form.register('notes')} /></Field>
            <Field label={t('expense.responsibility')}>
              <SelectInput {...form.register('responsibility')}>
                {(['owner', 'tenant', 'reimbursable', 'split'] as const).map((item) => <option key={item} value={item}>{t(`resp.${item}`)}</option>)}
              </SelectInput>
            </Field>
            <Switch checked={form.watch('estimated')} onChange={(value) => form.setValue('estimated', value)} label={t('expense.estimated')} />
          </div>
        ) : null}
        {duplicate ? <p className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-ink">{t('expense.duplicateWarn')}</p> : null}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          {existing ? <Button type="button" variant="secondary" onClick={() => { void repo.markExpensePaid(existing.id).then(async () => { toast.success(t('expense.paidToast')); close(); await invalidate() }) }}>{t('expense.markPaid')}</Button> : null}
          {duplicate ? <Button type="button" variant="secondary" onClick={form.handleSubmit((values) => submit(values, true))}>{t('common.confirm')}</Button> : null}
          <Button type="submit">{t('common.save')}</Button>
        </div>
      </form>
    </Dialog>
  )
}

function emptyExpense(propertyId?: string, categoryId?: string, dueDate?: string): ExpenseForm {
  return {
    propertyId: propertyId ?? '',
    categoryId: categoryId ?? '',
    amount: '',
    currency: 'RON',
    dueDate: dueDate ?? bucharestToday(),
    provider: '',
    invoiceNumber: '',
    invoiceDate: '',
    description: '',
    notes: '',
    responsibility: 'owner',
    recurring: false,
    frequency: 'monthly',
    estimated: false,
    scope: 'one',
  }
}

function IncomeDialog({ open }: { open: boolean }) {
  const { t } = useI18n()
  const repo = useRepository()
  const invalidate = useInvalidate()
  const workspace = useWorkspace()
  const close = useDialogs((state) => state.setIncomeOpen)
  const properties = (workspace.data?.properties ?? []).filter((property) => !property.archivedAt)
  const form = useForm<IncomeForm>({
    resolver: zodResolver(incomeSchema),
    defaultValues: {
      propertyId: properties[0]?.id ?? '',
      type: 'rent',
      title: '',
      amount: '',
      currency: 'RON',
      dueDate: bucharestToday(),
      notes: '',
      recurring: false,
      frequency: 'monthly',
    },
  })

  async function submit(values: IncomeForm) {
    const amountMinor = majorToMinor(values.amount)
    if (amountMinor == null) return
    try {
      await repo.saveIncome({
        propertyId: values.propertyId,
        type: values.type,
        title: values.title,
        amountMinor,
        currency: values.currency,
        dueDate: values.dueDate,
        notes: values.notes,
        recurring: values.recurring,
        frequency: values.frequency,
        interval: 1,
        intervalUnit: values.frequency === 'weekly' ? 'week' : 'month',
      })
      toast.success(t('income.saved'))
      close(false)
      await invalidate()
    } catch (error) {
      showError(error, t('error.title'))
    }
  }

  return (
    <Dialog open={open} title={t('income.new')} onClose={() => close(false)}>
      <form className="grid gap-3" onSubmit={form.handleSubmit(submit)}>
        <Field label={t('common.property')}>
          <SelectInput {...form.register('propertyId')}>{properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}</SelectInput>
        </Field>
        <Field label={t('income.type')}>
          <SelectInput {...form.register('type')}>{(['rent', 'other', 'reimbursement', 'deposit'] as const).map((type) => <option key={type} value={type}>{t(`incomeType.${type}`)}</option>)}</SelectInput>
        </Field>
        <Field label={t('income.title')}><TextInput {...form.register('title')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('common.amount')}><TextInput {...form.register('amount')} /></Field>
          <Field label={t('common.currency')}><SelectInput {...form.register('currency')}><option>RON</option><option>EUR</option></SelectInput></Field>
        </div>
        <Field label={t('expense.due')}><TextInput type="date" {...form.register('dueDate')} /></Field>
        <Switch checked={form.watch('recurring')} onChange={(value) => form.setValue('recurring', value)} label={t('expense.recurring')} />
        <div className="flex justify-end"><Button type="submit">{t('common.save')}</Button></div>
      </form>
    </Dialog>
  )
}

function ScanDialog({ open }: { open: boolean }) {
  const { t } = useI18n()
  const close = useDialogs((state) => state.setScanOpen)
  const openExpense = useDialogs((state) => state.openExpense)
  const session = useSession((state) => state.session)
  const repo = useRepository()
  const invalidate = useInvalidate()
  const workspace = useWorkspace()
  const [missing, setMissing] = useState(false)
  const [fields, setFields] = useState<ExtractedInvoice | null>(null)
  const [propertyId, setPropertyId] = useState('')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState<'RON' | 'EUR'>('RON')
  const [confirmDuplicate, setConfirmDuplicate] = useState(false)

  function apply(next: ExtractedInvoice) {
    const properties = workspace.data?.properties ?? []
    const utilities = workspace.data?.utilityAccounts ?? []
    const byCustomer = next.customerNumber
      ? utilities.find((account) => account.customerNumber && account.customerNumber === next.customerNumber)
      : undefined
    const address = next.serviceAddress?.toLowerCase() ?? ''
    const byAddress = address
      ? properties.find((property) => property.addressLine && address.includes(property.addressLine.toLowerCase()))
      : undefined
    setFields(next)
    setPropertyId(byCustomer?.propertyId ?? byAddress?.id ?? '')
    setAmount(next.totalMinor == null ? '' : (next.totalMinor / 100).toFixed(2))
    setCurrency(next.currency ?? 'RON')
    setConfirmDuplicate(false)
  }

  async function onFile(file: File) {
    setMissing(false)
    setFields(null)
    try {
      const result = await scanInvoice(file, session?.token ?? null)
      if (!result.configured) {
        setMissing(true)
        setFields(null)
        return
      }
      apply(result.fields ?? emptyExtraction())
    } catch (error) {
      showError(error, t('error.title'))
    }
  }

  async function save() {
    if (!fields || !workspace.data) return
    const amountMinor = majorToMinor(amount)
    const category = workspace.data.categories.find((item) => item.key === fields.categoryKey) ?? workspace.data.categories[0]
    if (!propertyId || !category || amountMinor == null || amountMinor <= 0 || !fields.dueDate) return
    const duplicate = findDuplicateInvoice(workspace.data.expenses, {
      propertyId,
      invoiceNumber: fields.invoiceNumber ?? '',
      provider: fields.provider ?? '',
    })
    if (duplicate && !confirmDuplicate) {
      setConfirmDuplicate(true)
      return
    }
    try {
      await repo.saveExpense({
        propertyId,
        categoryId: category.id,
        title: fields.provider || category.nameRo,
        amountMinor,
        currency,
        dueDate: fields.dueDate,
        invoiceDate: fields.invoiceDate,
        provider: fields.provider ?? '',
        invoiceNumber: fields.invoiceNumber ?? '',
        description: '',
        notes: '',
        responsibility: 'owner',
        ownerShareBps: 10000,
        classification: category.classification,
        estimated: false,
        recurring: false,
        frequency: 'monthly',
        interval: 1,
        intervalUnit: 'month',
        scope: 'one',
        confirmDuplicate,
      })
      toast.success(t('expense.saved'))
      close(false)
      await invalidate()
    } catch (error) {
      showError(error, t('error.title'))
    }
  }

  const properties = workspace.data?.properties.filter((property) => !property.archivedAt) ?? []

  return (
    <Dialog open={open} title={t('scan.title')} onClose={() => close(false)}>
      <div className="grid gap-3">
        <input className="block w-full text-sm" type="file" accept="application/pdf,image/jpeg,image/png" capture="environment" aria-label={t('scan.title')} onChange={(event) => { const file = event.target.files?.[0]; if (file) void onFile(file) }} />
        {missing ? (
          <div className="rounded-2xl bg-surface-2 p-4">
            <h3 className="font-medium">{t('scan.missing')}</h3>
            <p className="mt-1 text-sm text-subtle">{t('scan.body')}</p>
          </div>
        ) : null}
        {fields ? (
          <div className="grid gap-3">
            <p className="text-sm">{t('scan.review')}</p>
            <Field label={t('expense.provider')}><TextInput value={fields.provider ?? ''} onChange={(event) => setFields({ ...fields, provider: event.target.value || null })} /></Field>
            <Field label={t('expense.invoiceNumber')}><TextInput value={fields.invoiceNumber ?? ''} onChange={(event) => setFields({ ...fields, invoiceNumber: event.target.value || null })} /></Field>
            <Field label={t('common.amount')}><TextInput value={amount} onChange={(event) => setAmount(event.target.value)} /></Field>
            <Field label={t('common.currency')}>
              <SelectInput value={currency} onChange={(event) => setCurrency(event.target.value as 'RON' | 'EUR')}><option>RON</option><option>EUR</option></SelectInput>
            </Field>
            <Field label={t('expense.invoiceDate')}><TextInput type="date" value={fields.invoiceDate ?? ''} onChange={(event) => setFields({ ...fields, invoiceDate: event.target.value || null })} /></Field>
            <Field label={t('expense.due')}><TextInput type="date" value={fields.dueDate ?? ''} onChange={(event) => setFields({ ...fields, dueDate: event.target.value || null })} /></Field>
            <Field label={t('common.property')}>
              <SelectInput value={propertyId} onChange={(event) => setPropertyId(event.target.value)}>
                <option value="">{t('common.property')}</option>
                {properties.map((property) => <option key={property.id} value={property.id}>{property.name}</option>)}
              </SelectInput>
            </Field>
            {confirmDuplicate ? <p className="text-sm text-warning">{t('expense.duplicateWarn')}</p> : null}
            <Button onClick={() => void save()}>{confirmDuplicate ? t('common.confirm') : t('common.save')}</Button>
          </div>
        ) : null}
        <Button variant="secondary" onClick={() => { close(false); openExpense() }}>{t('scan.manual')}</Button>
      </div>
    </Dialog>
  )
}
