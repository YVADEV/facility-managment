import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, bucharestToday, parseIso } from '@/lib/dates.ts'
import type {
  DocumentInput,
  EditScope,
  EstateRepository,
  ExpenseInput,
  FilePayload,
  IncomeInput,
  InventoryInput,
  PasswordResetResult,
  PropertyInput,
  SessionInfo,
  SignUpInput,
  TenantLeaseInput,
  TicketInput,
  UtilityInput,
  Workspace,
  WorkspaceQuery,
} from '@/lib/data/types.ts'
import { findDuplicateInvoice } from '@/lib/duplicates.ts'
import { AppError } from '@/lib/errors.ts'
import { createId, nowIso } from '@/lib/ids.ts'
import { mergeNotifications, planNotifications } from '@/lib/notifications.ts'
import { assertCan, can } from '@/lib/permissions.ts'
import { missingOccurrenceDates } from '@/lib/recurring.ts'
import { expenseStatus, incomeStatus } from '@/lib/status.ts'
import { supabase } from '@/lib/supabase/client.ts'
import type {
  AppNotification,
  Contractor,
  DocumentRecord,
  Expense,
  ExpenseCategory,
  ExpenseClassification,
  ExpensePayment,
  Income,
  IncomePayment,
  InventoryItem,
  Lease,
  MaintenanceAttachment,
  MaintenanceTicket,
  MediaSource,
  MeterReading,
  NotificationPreference,
  NotificationType,
  OrganizationMember,
  Profile,
  Property,
  PropertyImage,
  RecurringRule,
  Role,
  Tenant,
  UserSettings,
  UtilityAccount,
} from '@/types/domain.ts'

function camelRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(row)) {
    out[key.replace(/_([a-z0-9])/g, (_, char: string) => char.toUpperCase())] = value
  }
  return out as T
}

function snakeRow(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue
    out[key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`)] = value
  }
  return out
}

function fail(error: { message: string; code?: string } | null, fallback = 'request'): void {
  if (!error) return
  if (error.code === '23505') throw new AppError('duplicate', error.message)
  if (error.code === '42501') throw new AppError('forbidden', error.message)
  throw new AppError(fallback, error.message)
}

function blobFrom(file: FilePayload): Blob {
  const buffer = file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer
  return new Blob([buffer], { type: file.mimeType || 'application/octet-stream' })
}

export async function createSupabaseRepository(): Promise<EstateRepository> {
  return new SupabaseRepository(supabase())
}

class SupabaseRepository implements EstateRepository {
  readonly mode = 'supabase' as const
  private info: SessionInfo | null = null
  private readonly client: SupabaseClient

  constructor(client: SupabaseClient) {
    this.client = client
  }

  private require(): SessionInfo {
    if (!this.info) throw new AppError('unauthorized', 'Sesiunea a expirat.')
    return this.info
  }

  private member(ctx: SessionInfo): OrganizationMember {
    return {
      id: ctx.userId,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      role: ctx.role,
      propertyIds: ctx.propertyIds,
      createdAt: '',
      updatedAt: '',
    }
  }

  private async rows<T>(table: string): Promise<T[]> {
    const { data, error } = await this.client.from(table).select('*')
    fail(error)
    return ((data ?? []) as Record<string, unknown>[]).map((row) => camelRow<T>(row))
  }

  private async one<T>(table: string, id: string): Promise<T> {
    const { data, error } = await this.client.from(table).select('*').eq('id', id).maybeSingle()
    fail(error)
    if (!data) throw new AppError('not_found', 'Înregistrarea nu există.')
    return camelRow<T>(data as Record<string, unknown>)
  }

  private async insert<T>(table: string, row: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.client.from(table).insert(snakeRow(row)).select('*').single()
    fail(error)
    return camelRow<T>(data as Record<string, unknown>)
  }

  private async patch<T>(table: string, id: string, row: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.client.from(table).update(snakeRow(row)).eq('id', id).select('*').single()
    fail(error)
    return camelRow<T>(data as Record<string, unknown>)
  }

  private async audit(ctx: SessionInfo, action: string, entityType: string, entityId: string, summary: string): Promise<void> {
    const now = nowIso()
    const { error } = await this.client.from('audit_logs').insert({
      id: createId(),
      organization_id: ctx.organizationId,
      actor_id: ctx.userId,
      action,
      entity_type: entityType,
      entity_id: entityId,
      summary,
      created_at: now,
      updated_at: now,
    })
    fail(error)
  }

  private async loadSession(userId: string, token: string): Promise<SessionInfo> {
    const { data: profile, error: profileError } = await this.client.from('profiles').select('*').eq('id', userId).maybeSingle()
    fail(profileError)
    const { data: membership, error: memberError } = await this.client.from('organization_members').select('*, organizations(name)').eq('user_id', userId).limit(1).maybeSingle()
    fail(memberError)
    if (!profile || !membership) throw new AppError('unauthorized', 'Contul nu are o organizație.')
    const org = membership.organizations as { name?: string } | { name?: string }[] | null
    const organizationName = Array.isArray(org) ? org[0]?.name ?? '' : org?.name ?? ''
    const person = camelRow<Profile>(profile as Record<string, unknown>)
    this.info = {
      token,
      userId,
      email: person.email,
      firstName: person.firstName,
      lastName: person.lastName,
      organizationId: String(membership.organization_id),
      organizationName,
      role: membership.role as Role,
      propertyIds: (membership.property_ids as string[] | null) ?? null,
      mode: 'supabase',
    }
    return this.info
  }

  async restore(token: string | null): Promise<SessionInfo | null> {
    const { data, error } = await this.client.auth.getSession()
    fail(error)
    const session = data.session
    if (!session) {
      this.info = null
      return null
    }
    if (token && token !== session.access_token) {
      // The persisted app token is only a hint. Supabase owns the session.
    }
    return this.loadSession(session.user.id, session.access_token)
  }

  async signIn(email: string, password: string): Promise<SessionInfo> {
    const { data, error } = await this.client.auth.signInWithPassword({ email: email.trim(), password })
    if (error || !data.session || !data.user) throw new AppError('invalid_credentials', 'Email sau parolă incorectă.')
    return this.loadSession(data.user.id, data.session.access_token)
  }

  async signUp(input: SignUpInput): Promise<SessionInfo> {
    if (input.password.length < 8) throw new AppError('validation', 'Parola trebuie să aibă cel puțin 8 caractere.')
    const { data, error } = await this.client.auth.signUp({
      email: input.email.trim(),
      password: input.password,
      options: {
        data: {
          first_name: input.firstName.trim(),
          last_name: input.lastName.trim(),
          organization_name: input.organizationName.trim(),
        },
      },
    })
    fail(error)
    if (!data.session || !data.user) {
      throw new AppError('verification', 'Contul a fost creat. Confirmă adresa de email înainte de autentificare.')
    }
    return this.loadSession(data.user.id, data.session.access_token)
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut()
    fail(error)
    this.info = null
  }

  async requestPasswordReset(email: string): Promise<PasswordResetResult> {
    const redirectTo = `${window.location.origin}/reset-password`
    const { error } = await this.client.auth.resetPasswordForEmail(email.trim(), { redirectTo })
    if (error) return { status: 'unknown' }
    return { status: 'sent' }
  }

  async resetPassword(input: { email: string; token: string; password: string }): Promise<void> {
    if (input.password.length < 8) throw new AppError('validation', 'Parola trebuie să aibă cel puțin 8 caractere.')
    if (input.token) {
      const { error } = await this.client.auth.verifyOtp({ email: input.email.trim(), token: input.token, type: 'recovery' })
      fail(error, 'validation')
    }
    const { error } = await this.client.auth.updateUser({ password: input.password })
    fail(error, 'validation')
  }

  async changePassword(currentPassword: string, nextPassword: string): Promise<void> {
    const ctx = this.require()
    if (nextPassword.length < 8) throw new AppError('validation', 'Parola trebuie să aibă cel puțin 8 caractere.')
    const { error: signError } = await this.client.auth.signInWithPassword({ email: ctx.email, password: currentPassword })
    if (signError) throw new AppError('invalid_credentials', 'Parola actuală este incorectă.')
    const { error } = await this.client.auth.updateUser({ password: nextPassword })
    fail(error)
    await this.audit(ctx, 'security', 'user', ctx.userId, 'Parolă schimbată')
  }

  async ensureRecurring(from: string, to: string): Promise<number> {
    const ctx = this.require()
    if (!can(this.member(ctx), 'write_finance')) return 0
    const rules = (await this.rows<RecurringRule>('recurring_rules')).filter((rule) => rule.active)
    const expenses = await this.rows<Expense>('expenses')
    const incomes = await this.rows<Income>('incomes')
    let created = 0
    for (const rule of rules) {
      if (!can(this.member(ctx), 'write_finance', rule.propertyId)) continue
      const dates = missingOccurrenceDates(rule, from, to, expenses, incomes)
      for (const date of dates) {
        const now = nowIso()
        if (rule.target === 'income') {
          const row: Income = {
            id: createId(),
            organizationId: ctx.organizationId,
            propertyId: rule.propertyId,
            leaseId: null,
            type: rule.incomeType ?? 'other',
            recurringRuleId: rule.id,
            occurrenceDate: date,
            title: rule.title,
            amountMinor: rule.estimatedAmountMinor,
            currency: rule.currency,
            dueDate: date,
            statusOverride: null,
            notes: '',
            archivedAt: null,
            createdAt: now,
            updatedAt: now,
          }
          const { error } = await this.client.from('incomes').insert(snakeRow({ ...row }))
          if (error?.code === '23505') continue
          fail(error)
          incomes.push(row)
        } else if (rule.categoryId) {
          const row: Expense = {
            id: createId(),
            organizationId: ctx.organizationId,
            propertyId: rule.propertyId,
            categoryId: rule.categoryId,
            recurringRuleId: rule.id,
            occurrenceDate: date,
            detached: false,
            title: rule.title,
            amountMinor: rule.estimatedAmountMinor,
            currency: rule.currency,
            invoiceDate: null,
            dueDate: date,
            provider: rule.provider,
            invoiceNumber: '',
            description: '',
            notes: '',
            responsibility: rule.responsibility,
            ownerShareBps: rule.ownerShareBps,
            classification: rule.classification,
            statusOverride: 'estimated',
            maintenanceTicketId: null,
            attachmentDocumentId: null,
            archivedAt: null,
            createdAt: now,
            updatedAt: now,
          }
          const { error } = await this.client.from('expenses').insert(snakeRow({ ...row }))
          if (error?.code === '23505') continue
          fail(error)
          expenses.push(row)
        }
        created += 1
      }
    }
    if (created) await this.audit(ctx, 'generate', 'recurring_rule', ctx.organizationId, `Generate ${created} înregistrări recurente`)
    return created
  }

  async getWorkspace(query: WorkspaceQuery): Promise<Workspace> {
    const ctx = this.require()
    await this.ensureRecurring(query.from, query.to)
    const early = addDays(query.from, -400)
    const today = bucharestToday()
    const [properties, images, tenants, leases, utilityAccounts, meterReadings, categories, expenseRows, expensePayments, incomeRows, incomePayments, recurringRules, contractors, tickets, maintenanceAttachments, inventory, documents, notifications, notificationPreferences, exchangeRates, auditLogs, settingsRows, members, profiles] = await Promise.all([
      this.rows<Property>('properties'),
      this.rows<PropertyImage>('property_images'),
      this.rows<Tenant>('tenants'),
      this.rows<Lease>('leases'),
      this.rows<UtilityAccount>('utility_accounts'),
      this.rows<MeterReading>('meter_readings'),
      this.rows<ExpenseCategory>('expense_categories'),
      this.rows<Expense>('expenses'),
      this.rows<ExpensePayment>('expense_payments'),
      this.rows<Income>('incomes'),
      this.rows<IncomePayment>('income_payments'),
      this.rows<RecurringRule>('recurring_rules'),
      this.rows<Contractor>('contractors'),
      this.rows<MaintenanceTicket>('maintenance_tickets'),
      this.rows<MaintenanceAttachment>('maintenance_attachments'),
      this.rows<InventoryItem>('inventory_items'),
      this.rows<DocumentRecord>('documents'),
      this.rows<AppNotification>('notifications'),
      this.rows<NotificationPreference>('notification_preferences'),
      this.rows<import('@/types/domain.ts').ExchangeRate>('exchange_rates'),
      this.rows<import('@/types/domain.ts').AuditLog>('audit_logs'),
      this.rows<UserSettings>('user_settings'),
      this.rows<OrganizationMember>('organization_members'),
      this.rows<Profile>('profiles'),
    ])
    const allowedIds = new Set(properties.filter((property) => can(this.member(ctx), 'read', property.id)).map((property) => property.id))
    const visible = properties.filter((property) => allowedIds.has(property.id))
    const expenses = expenseRows.filter((expense) => {
      if (expense.archivedAt || !allowedIds.has(expense.propertyId)) return false
      if (expense.dueDate > query.to || expense.dueDate < early) return false
      if (expense.dueDate >= query.from) return true
      const status = expenseStatus(expense, expensePayments, today)
      return status.remainingMinor > 0 && status.status !== 'cancelled'
    })
    const incomes = incomeRows.filter((income) => {
      if (income.archivedAt || !allowedIds.has(income.propertyId)) return false
      if (income.dueDate > query.to || income.dueDate < early) return false
      if (income.dueDate >= query.from) return true
      const status = incomeStatus(income, incomePayments, today)
      return status.remainingMinor > 0 && status.status !== 'cancelled'
    })
    const expenseIds = new Set(expenses.map((expense) => expense.id))
    const incomeIds = new Set(incomes.map((income) => income.id))
    const settings = settingsRows.find((item) => item.userId === ctx.userId)
    if (!settings) throw new AppError('not_found', 'Setările nu există.')
    const prefs = notificationPreferences.filter((item) => item.userId === ctx.userId)
    const mine = notifications.filter((item) => item.userId === ctx.userId)
    const planned = planNotifications({
      today,
      userId: ctx.userId,
      properties: visible,
      expenses: expenseRows.filter((item) => allowedIds.has(item.propertyId)),
      expensePayments,
      incomes: incomeRows.filter((item) => allowedIds.has(item.propertyId)),
      incomePayments,
      leases: leases.filter((item) => allowedIds.has(item.propertyId)),
      tickets: tickets.filter((item) => allowedIds.has(item.propertyId)),
      documents,
      inventory: inventory.filter((item) => allowedIds.has(item.propertyId)),
      preferences: prefs,
    })
    const nextNotes = mergeNotifications(mine, planned, ctx.organizationId, ctx.userId, createId, nowIso())
    await this.syncNotes(mine, nextNotes)
    return {
      properties: visible,
      images: images.filter((item) => allowedIds.has(item.propertyId)),
      tenants: tenants.filter((item) => allowedIds.has(item.propertyId) && !item.archivedAt),
      leases: leases.filter((item) => allowedIds.has(item.propertyId)),
      utilityAccounts: utilityAccounts.filter((item) => allowedIds.has(item.propertyId)),
      meterReadings,
      categories,
      expenses,
      expensePayments: expensePayments.filter((item) => expenseIds.has(item.expenseId)),
      incomes,
      incomePayments: incomePayments.filter((item) => incomeIds.has(item.incomeId)),
      recurringRules: recurringRules.filter((item) => allowedIds.has(item.propertyId)),
      contractors,
      tickets: tickets.filter((item) => allowedIds.has(item.propertyId)),
      maintenanceAttachments,
      inventory: inventory.filter((item) => allowedIds.has(item.propertyId)),
      documents: documents.filter((item) => !item.propertyId || allowedIds.has(item.propertyId)),
      notifications: nextNotes,
      notificationPreferences: prefs,
      exchangeRates,
      auditLogs: auditLogs.slice(0, 40),
      settings,
      members: can(this.member(ctx), 'manage_users') ? members : members.filter((item) => item.userId === ctx.userId),
      profiles,
    }
  }

  private async syncNotes(existing: AppNotification[], next: AppNotification[]): Promise<void> {
    const existingIds = new Set(existing.map((item) => item.id))
    const nextIds = new Set(next.map((item) => item.id))
    for (const item of existing) {
      if (!item.readAt && !nextIds.has(item.id)) {
        const { error } = await this.client.from('notifications').delete().eq('id', item.id)
        fail(error)
      }
    }
    for (const item of next) {
      if (existingIds.has(item.id)) continue
      const { error } = await this.client.from('notifications').insert(snakeRow({ ...item }))
      if (error?.code === '23505') continue
      fail(error)
    }
  }

  async saveProperty(id: string | null, input: PropertyInput): Promise<Property> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'manage_properties', id)
    if (!input.name.trim() || !input.addressLine.trim() || !input.city.trim()) {
      throw new AppError('validation', 'Numele, adresa și orașul sunt obligatorii.')
    }
    const now = nowIso()
    if (!id) {
      const code = input.code?.trim() || (await this.nextCode(ctx.organizationId))
      const property = await this.insert<Property>('properties', {
        id: createId(),
        organizationId: ctx.organizationId,
        code,
        name: input.name.trim(),
        addressLine: input.addressLine.trim(),
        city: input.city.trim(),
        postalCode: input.postalCode.trim(),
        country: input.country.trim() || 'România',
        areaSqm: input.areaSqm,
        rooms: input.rooms,
        floor: input.floor,
        occupancyStatus: input.occupancyStatus,
        monthlyRentMinor: input.monthlyRentMinor,
        rentCurrency: input.rentCurrency,
        estimatedValueMinor: input.estimatedValueMinor,
        valueCurrency: input.valueCurrency,
        notes: input.notes,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      await this.audit(ctx, 'create', 'property', property.id, `Apartament creat: ${property.name}`)
      return property
    }
    const property = await this.patch<Property>('properties', id, {
      name: input.name.trim(),
      addressLine: input.addressLine.trim(),
      city: input.city.trim(),
      postalCode: input.postalCode.trim(),
      country: input.country.trim() || 'România',
      areaSqm: input.areaSqm,
      rooms: input.rooms,
      floor: input.floor,
      occupancyStatus: input.occupancyStatus,
      monthlyRentMinor: input.monthlyRentMinor,
      rentCurrency: input.rentCurrency,
      estimatedValueMinor: input.estimatedValueMinor,
      valueCurrency: input.valueCurrency,
      notes: input.notes,
      ...(input.code?.trim() ? { code: input.code.trim() } : {}),
      updatedAt: now,
    })
    await this.audit(ctx, 'update', 'property', property.id, `Apartament actualizat: ${property.name}`)
    return property
  }

  private async nextCode(organizationId: string): Promise<string> {
    const properties = await this.rows<Property>('properties')
    const numbers = properties.filter((property) => property.organizationId === organizationId).map((property) => Number(property.code.replace(/\D/g, '')) || 0)
    const next = Math.max(0, ...numbers) + 1
    return `AP-${String(next).padStart(2, '0')}`
  }

  async archiveProperty(id: string): Promise<void> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'manage_properties', id)
    const now = nowIso()
    await this.patch('properties', id, { archivedAt: now, updatedAt: now })
    await this.audit(ctx, 'archive', 'property', id, 'Apartament arhivat')
  }

  async restoreProperty(id: string): Promise<void> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'manage_properties', id)
    await this.patch('properties', id, { archivedAt: null, updatedAt: nowIso() })
    await this.audit(ctx, 'restore', 'property', id, 'Apartament restaurat')
  }

  async addPropertyImage(propertyId: string, file: FilePayload): Promise<PropertyImage> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'manage_properties', propertyId)
    const id = createId()
    const href = await this.upload('property-images', ctx.organizationId, id, file)
    const images = (await this.rows<PropertyImage>('property_images')).filter((image) => image.propertyId === propertyId)
    return this.insert<PropertyImage>('property_images', {
      id,
      organizationId: ctx.organizationId,
      propertyId,
      source: 'storage' satisfies MediaSource,
      href,
      caption: file.name,
      sortOrder: images.length,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    })
  }

  async saveExpense(input: ExpenseInput): Promise<Expense> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'write_finance', input.propertyId)
    const category = await this.one<ExpenseCategory>('expense_categories', input.categoryId)
    const expenses = await this.rows<Expense>('expenses')
    if (findDuplicateInvoice(expenses, input) && !input.confirmDuplicate) {
      throw new AppError('duplicate_invoice', 'Există deja o factură cu același număr la acest furnizor.')
    }
    const now = nowIso()
    const classification: ExpenseClassification = input.classification ?? category.classification
    const fields = {
      propertyId: input.propertyId,
      categoryId: input.categoryId,
      title: input.title.trim() || category.nameRo,
      amountMinor: input.amountMinor,
      currency: input.currency,
      invoiceDate: input.invoiceDate,
      dueDate: input.dueDate,
      provider: input.provider,
      invoiceNumber: input.invoiceNumber,
      description: input.description,
      notes: input.notes,
      responsibility: input.responsibility,
      ownerShareBps: input.ownerShareBps,
      classification,
      statusOverride: input.estimated ? 'estimated' as const : null,
      updatedAt: now,
    }
    if (!input.id) {
      let ruleId: string | null = null
      if (input.recurring) {
        const rule = await this.insert<RecurringRule>('recurring_rules', this.rulePayload(ctx, input, classification, now))
        ruleId = rule.id
      }
      const expense = await this.insert<Expense>('expenses', {
        id: createId(),
        organizationId: ctx.organizationId,
        ...fields,
        recurringRuleId: ruleId,
        occurrenceDate: ruleId ? input.dueDate : null,
        detached: false,
        maintenanceTicketId: input.maintenanceTicketId ?? null,
        attachmentDocumentId: null,
        archivedAt: null,
        createdAt: now,
      })
      await this.audit(ctx, 'create', 'expense', expense.id, expense.title)
      return expense
    }
    const existing = expenses.find((item) => item.id === input.id)
    if (!existing) throw new AppError('not_found', 'Cheltuiala nu există.')
    if (input.scope === 'one' || !existing.recurringRuleId) {
      const expense = await this.patch<Expense>('expenses', existing.id, { ...fields, detached: Boolean(existing.recurringRuleId) })
      await this.audit(ctx, 'update', 'expense', expense.id, expense.title)
      return expense
    }
    if (input.scope === 'future') {
      const rule = await this.one<RecurringRule>('recurring_rules', existing.recurringRuleId)
      const end = addDays(input.dueDate, -1)
      await this.patch('recurring_rules', rule.id, { endDate: end, active: end >= rule.startDate, updatedAt: now })
      const replacement = await this.insert<RecurringRule>('recurring_rules', { ...this.rulePayload(ctx, input, classification, now), startDate: input.dueDate })
      const payments = await this.rows<ExpensePayment>('expense_payments')
      for (const item of expenses) {
        if (item.recurringRuleId !== rule.id || item.id === existing.id || item.archivedAt || item.detached) continue
        if ((item.occurrenceDate ?? item.dueDate) < input.dueDate) continue
        if (payments.some((payment) => payment.expenseId === item.id)) continue
        await this.patch('expenses', item.id, { archivedAt: now, updatedAt: now })
      }
      const expense = await this.patch<Expense>('expenses', existing.id, { ...fields, recurringRuleId: replacement.id, occurrenceDate: input.dueDate, detached: false })
      await this.audit(ctx, 'update', 'expense', expense.id, 'Serie viitoare actualizată')
      return expense
    }
    const rule = await this.one<RecurringRule>('recurring_rules', existing.recurringRuleId)
    await this.patch('recurring_rules', rule.id, {
      title: fields.title,
      estimatedAmountMinor: input.amountMinor,
      currency: input.currency,
      categoryId: input.categoryId,
      responsibility: input.responsibility,
      ownerShareBps: input.ownerShareBps,
      classification,
      provider: input.provider,
      frequency: input.frequency,
      interval: Math.max(1, input.interval),
      intervalUnit: input.intervalUnit,
      dayOfMonth: parseIso(input.dueDate).day,
      updatedAt: now,
    })
    const payments = await this.rows<ExpensePayment>('expense_payments')
    for (const item of expenses) {
      if (item.recurringRuleId !== rule.id || item.archivedAt || item.detached || payments.some((payment) => payment.expenseId === item.id)) continue
      await this.patch('expenses', item.id, fields)
    }
    const expense = await this.one<Expense>('expenses', existing.id)
    await this.audit(ctx, 'update', 'expense', expense.id, 'Serie actualizată')
    return expense
  }

  private rulePayload(ctx: SessionInfo, input: ExpenseInput, classification: ExpenseClassification, now: string): Record<string, unknown> {
    return {
      id: createId(),
      organizationId: ctx.organizationId,
      propertyId: input.propertyId,
      categoryId: input.categoryId,
      target: 'expense',
      incomeType: null,
      title: input.title.trim(),
      estimatedAmountMinor: input.amountMinor,
      currency: input.currency,
      frequency: input.frequency,
      interval: Math.max(1, input.interval),
      intervalUnit: input.intervalUnit,
      startDate: input.dueDate,
      endDate: null,
      dayOfMonth: parseIso(input.dueDate).day,
      responsibility: input.responsibility,
      ownerShareBps: input.ownerShareBps,
      classification,
      provider: input.provider,
      active: true,
      skippedDates: [],
      createdAt: now,
      updatedAt: now,
    }
  }

  async deleteExpense(id: string, scope: EditScope): Promise<void> {
    const ctx = this.require()
    const expense = await this.one<Expense>('expenses', id)
    assertCan(this.member(ctx), 'write_finance', expense.propertyId)
    const now = nowIso()
    if (scope === 'one' || !expense.recurringRuleId) {
      await this.patch('expenses', id, { archivedAt: now, updatedAt: now })
      if (expense.recurringRuleId && expense.occurrenceDate) {
        const rule = await this.one<RecurringRule>('recurring_rules', expense.recurringRuleId)
        const skipped = rule.skippedDates.includes(expense.occurrenceDate) ? rule.skippedDates : [...rule.skippedDates, expense.occurrenceDate]
        await this.patch('recurring_rules', rule.id, { skippedDates: skipped, updatedAt: now })
      }
    } else if (scope === 'future') {
      const expenses = await this.rows<Expense>('expenses')
      const payments = await this.rows<ExpensePayment>('expense_payments')
      for (const item of expenses) {
        if (item.recurringRuleId !== expense.recurringRuleId || item.archivedAt || item.detached) continue
        if ((item.occurrenceDate ?? item.dueDate) < expense.dueDate) continue
        if (payments.some((payment) => payment.expenseId === item.id)) continue
        await this.patch('expenses', item.id, { archivedAt: now, updatedAt: now })
      }
      await this.patch('recurring_rules', expense.recurringRuleId, { endDate: addDays(expense.dueDate, -1), updatedAt: now })
    } else {
      const expenses = await this.rows<Expense>('expenses')
      const payments = await this.rows<ExpensePayment>('expense_payments')
      for (const item of expenses) {
        if (item.recurringRuleId !== expense.recurringRuleId || item.archivedAt || item.detached) continue
        if (payments.some((payment) => payment.expenseId === item.id)) continue
        await this.patch('expenses', item.id, { archivedAt: now, updatedAt: now })
      }
      await this.patch('recurring_rules', expense.recurringRuleId, { active: false, updatedAt: now })
    }
    await this.audit(ctx, 'delete', 'expense', id, 'Cheltuială ștearsă')
  }

  async duplicateExpense(id: string): Promise<Expense> {
    const expense = await this.one<Expense>('expenses', id)
    return this.saveExpense({
      propertyId: expense.propertyId,
      categoryId: expense.categoryId,
      title: expense.title,
      amountMinor: expense.amountMinor,
      currency: expense.currency,
      dueDate: expense.dueDate,
      invoiceDate: expense.invoiceDate,
      provider: expense.provider,
      invoiceNumber: '',
      description: expense.description,
      notes: expense.notes,
      responsibility: expense.responsibility,
      ownerShareBps: expense.ownerShareBps,
      classification: expense.classification,
      estimated: expense.statusOverride === 'estimated',
      recurring: false,
      frequency: 'monthly',
      interval: 1,
      intervalUnit: 'month',
      scope: 'one',
      confirmDuplicate: true,
    })
  }

  async markExpensePaid(id: string, paidAt = bucharestToday()): Promise<void> {
    const expense = await this.one<Expense>('expenses', id)
    const payments = (await this.rows<ExpensePayment>('expense_payments')).filter((payment) => payment.expenseId === id)
    const paid = payments.reduce((sum, payment) => sum + payment.amountMinor, 0)
    const remaining = expense.amountMinor - paid
    if (remaining <= 0) return
    await this.addExpensePayment(id, remaining, paidAt, '')
  }

  async addExpensePayment(id: string, amountMinor: number, paidAt: string, note = ''): Promise<void> {
    const ctx = this.require()
    const expense = await this.one<Expense>('expenses', id)
    assertCan(this.member(ctx), 'write_finance', expense.propertyId)
    if (amountMinor <= 0) throw new AppError('validation', 'Suma plătită trebuie să fie mai mare decât zero.')
    const now = nowIso()
    await this.insert('expense_payments', {
      id: createId(),
      organizationId: ctx.organizationId,
      expenseId: id,
      amountMinor,
      currency: expense.currency,
      paidAt,
      note,
      createdAt: now,
      updatedAt: now,
    })
    if (expense.statusOverride === 'estimated') await this.patch('expenses', id, { statusOverride: null, updatedAt: now })
    await this.audit(ctx, 'pay', 'expense', id, 'Plată înregistrată')
  }

  async convertEstimate(id: string, patch: { amountMinor: number; invoiceNumber: string; invoiceDate: string | null; provider: string }): Promise<Expense> {
    const ctx = this.require()
    const expense = await this.one<Expense>('expenses', id)
    assertCan(this.member(ctx), 'write_finance', expense.propertyId)
    const updated = await this.patch<Expense>('expenses', id, { ...patch, statusOverride: null, updatedAt: nowIso() })
    await this.audit(ctx, 'update', 'expense', id, 'Estimare transformată în factură')
    return updated
  }

  async saveIncome(input: IncomeInput): Promise<Income> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'write_finance', input.propertyId)
    const now = nowIso()
    if (!input.id) {
      let ruleId: string | null = null
      if (input.recurring) {
        const rule = await this.insert<RecurringRule>('recurring_rules', {
          id: createId(),
          organizationId: ctx.organizationId,
          propertyId: input.propertyId,
          categoryId: null,
          target: 'income',
          incomeType: input.type,
          title: input.title.trim(),
          estimatedAmountMinor: input.amountMinor,
          currency: input.currency,
          frequency: input.frequency,
          interval: Math.max(1, input.interval),
          intervalUnit: input.intervalUnit,
          startDate: input.dueDate,
          endDate: null,
          dayOfMonth: parseIso(input.dueDate).day,
          responsibility: 'owner',
          ownerShareBps: 10000,
          classification: input.type === 'deposit' ? 'deposit' : 'operating',
          provider: '',
          active: true,
          skippedDates: [],
          createdAt: now,
          updatedAt: now,
        })
        ruleId = rule.id
      }
      const income = await this.insert<Income>('incomes', {
        id: createId(),
        organizationId: ctx.organizationId,
        propertyId: input.propertyId,
        leaseId: input.leaseId ?? null,
        type: input.type,
        recurringRuleId: ruleId,
        occurrenceDate: ruleId ? input.dueDate : null,
        title: input.title.trim(),
        amountMinor: input.amountMinor,
        currency: input.currency,
        dueDate: input.dueDate,
        statusOverride: null,
        notes: input.notes,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      await this.audit(ctx, 'create', 'income', income.id, income.title)
      return income
    }
    const income = await this.patch<Income>('incomes', input.id, {
      title: input.title.trim(),
      amountMinor: input.amountMinor,
      currency: input.currency,
      dueDate: input.dueDate,
      notes: input.notes,
      type: input.type,
      updatedAt: now,
    })
    await this.audit(ctx, 'update', 'income', income.id, income.title)
    return income
  }

  async markIncomeReceived(id: string, paidAt = bucharestToday()): Promise<void> {
    const ctx = this.require()
    const income = await this.one<Income>('incomes', id)
    assertCan(this.member(ctx), 'write_finance', income.propertyId)
    const payments = (await this.rows<IncomePayment>('income_payments')).filter((payment) => payment.incomeId === id)
    const paid = payments.reduce((sum, payment) => sum + payment.amountMinor, 0)
    const remaining = income.amountMinor - paid
    if (remaining <= 0) return
    const now = nowIso()
    await this.insert('income_payments', {
      id: createId(),
      organizationId: ctx.organizationId,
      incomeId: id,
      amountMinor: remaining,
      currency: income.currency,
      paidAt,
      note: '',
      createdAt: now,
      updatedAt: now,
    })
    await this.audit(ctx, 'pay', 'income', id, 'Încasare înregistrată')
  }

  async deleteIncome(id: string): Promise<void> {
    const ctx = this.require()
    const income = await this.one<Income>('incomes', id)
    assertCan(this.member(ctx), 'write_finance', income.propertyId)
    await this.patch('incomes', id, { archivedAt: nowIso(), updatedAt: nowIso() })
    await this.audit(ctx, 'delete', 'income', id, 'Venit arhivat')
  }

  async saveTenantLease(input: TenantLeaseInput): Promise<{ tenant: Tenant; lease: Lease }> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'write_operations', input.propertyId)
    const now = nowIso()
    const tenant = input.tenantId
      ? await this.patch<Tenant>('tenants', input.tenantId, { fullName: input.fullName.trim(), phone: input.phone, email: input.email, notes: input.notes, updatedAt: now })
      : await this.insert<Tenant>('tenants', {
          id: createId(),
          organizationId: ctx.organizationId,
          propertyId: input.propertyId,
          fullName: input.fullName.trim(),
          phone: input.phone,
          email: input.email,
          notes: input.notes,
          archivedAt: null,
          createdAt: now,
          updatedAt: now,
        })
    const lease = input.leaseId
      ? await this.patch<Lease>('leases', input.leaseId, {
          startDate: input.startDate,
          endDate: input.endDate,
          monthlyRentMinor: input.monthlyRentMinor,
          currency: input.currency,
          depositMinor: input.depositMinor,
          paymentDueDay: input.paymentDueDay,
          status: 'active',
          updatedAt: now,
        })
      : await this.insert<Lease>('leases', {
          id: createId(),
          organizationId: ctx.organizationId,
          propertyId: input.propertyId,
          tenantId: tenant.id,
          startDate: input.startDate,
          endDate: input.endDate,
          monthlyRentMinor: input.monthlyRentMinor,
          currency: input.currency,
          depositMinor: input.depositMinor,
          paymentDueDay: input.paymentDueDay,
          status: 'active',
          createdAt: now,
          updatedAt: now,
        })
    await this.patch('properties', input.propertyId, { occupancyStatus: 'rented', updatedAt: now })
    return { tenant, lease }
  }

  async saveUtility(input: UtilityInput): Promise<UtilityAccount> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'write_operations', input.propertyId)
    const now = nowIso()
    const { id: utilityId, ...utilityFields } = input
    const account = utilityId
      ? await this.patch<UtilityAccount>('utility_accounts', utilityId, { ...utilityFields, updatedAt: now })
      : await this.insert<UtilityAccount>('utility_accounts', {
          id: createId(),
          organizationId: ctx.organizationId,
          ...utilityFields,
          createdAt: now,
          updatedAt: now,
        })
    if (!utilityId && account.active && account.estimatedMonthlyMinor >= 0) {
      const categories = await this.rows<ExpenseCategory>('expense_categories')
      const category = categories.find((item) => item.key === account.type) ?? categories.find((item) => item.key === 'other')
      if (category) {
        await this.insert('recurring_rules', {
          id: createId(),
          organizationId: ctx.organizationId,
          propertyId: account.propertyId,
          categoryId: category.id,
          target: 'expense',
          incomeType: null,
          title: category.nameRo,
          estimatedAmountMinor: account.estimatedMonthlyMinor,
          currency: account.currency,
          frequency: account.billingFrequency,
          interval: 1,
          intervalUnit: 'month',
          startDate: account.nextDueDate,
          endDate: null,
          dayOfMonth: parseIso(account.nextDueDate).day,
          responsibility: account.paymentResponsibility,
          ownerShareBps: account.ownerShareBps,
          classification: category.classification,
          provider: account.provider,
          active: true,
          skippedDates: [],
          createdAt: now,
          updatedAt: now,
        })
      }
    }
    return account
  }

  async deleteUtility(id: string): Promise<void> {
    const account = await this.one<UtilityAccount>('utility_accounts', id)
    const ctx = this.require()
    assertCan(this.member(ctx), 'write_operations', account.propertyId)
    await this.patch('utility_accounts', id, { active: false, updatedAt: nowIso() })
    const rules = await this.rows<RecurringRule>('recurring_rules')
    for (const rule of rules) {
      if (rule.propertyId === account.propertyId && rule.provider === account.provider && rule.active) {
        await this.patch('recurring_rules', rule.id, { active: false, updatedAt: nowIso() })
      }
    }
  }

  async addMeterReading(utilityAccountId: string, readingDate: string, value: number, unit: string): Promise<MeterReading> {
    const account = await this.one<UtilityAccount>('utility_accounts', utilityAccountId)
    const ctx = this.require()
    assertCan(this.member(ctx), 'write_operations', account.propertyId)
    const now = nowIso()
    return this.insert<MeterReading>('meter_readings', {
      id: createId(),
      organizationId: ctx.organizationId,
      utilityAccountId,
      readingDate,
      value,
      unit,
      createdAt: now,
      updatedAt: now,
    })
  }

  async saveContractor(input: { id?: string; name: string; phone: string; email: string; specialty: string }): Promise<Contractor> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'write_maintenance')
    const now = nowIso()
    if (input.id) return this.patch<Contractor>('contractors', input.id, { ...input, updatedAt: now })
    return this.insert<Contractor>('contractors', { id: createId(), organizationId: ctx.organizationId, name: input.name, phone: input.phone, email: input.email, specialty: input.specialty, createdAt: now, updatedAt: now })
  }

  async saveTicket(input: TicketInput): Promise<MaintenanceTicket> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'write_maintenance', input.propertyId)
    const now = nowIso()
    if (!input.id) {
      return this.insert<MaintenanceTicket>('maintenance_tickets', {
        id: createId(),
        organizationId: ctx.organizationId,
        propertyId: input.propertyId,
        title: input.title.trim(),
        category: input.category,
        description: input.description,
        priority: input.priority,
        status: input.status,
        contractorId: input.contractorId,
        scheduledDate: input.scheduledDate,
        estimatedCostMinor: input.estimatedCostMinor,
        finalCostMinor: null,
        currency: input.currency,
        linkedExpenseId: null,
        createdAt: now,
        updatedAt: now,
      })
    }
    return this.patch<MaintenanceTicket>('maintenance_tickets', input.id, {
      propertyId: input.propertyId,
      title: input.title.trim(),
      category: input.category,
      description: input.description,
      priority: input.priority,
      status: input.status,
      contractorId: input.contractorId,
      scheduledDate: input.scheduledDate,
      estimatedCostMinor: input.estimatedCostMinor,
      currency: input.currency,
      updatedAt: now,
    })
  }

  async completeTicket(id: string, input: { finalCostMinor: number; createExpense: boolean; capex: boolean; paidAt: string }): Promise<MaintenanceTicket> {
    const ctx = this.require()
    const ticket = await this.one<MaintenanceTicket>('maintenance_tickets', id)
    assertCan(this.member(ctx), 'write_maintenance', ticket.propertyId)
    if (ticket.linkedExpenseId && input.createExpense) throw new AppError('duplicate', 'Există deja o cheltuială pentru această intervenție.')
    const { data, error } = await this.client.rpc('complete_maintenance', {
      p_ticket_id: id,
      p_final_cost_minor: input.finalCostMinor,
      p_create_expense: input.createExpense,
      p_capex: input.capex,
      p_paid_at: input.paidAt,
    })
    if (error?.code === '23505' || error?.message.includes('deja')) throw new AppError('duplicate', 'Există deja o cheltuială pentru această intervenție.')
    fail(error)
    return camelRow<MaintenanceTicket>(data as Record<string, unknown>)
  }

  async addTicketPhoto(ticketId: string, kind: MaintenanceAttachment['kind'], file: FilePayload): Promise<MaintenanceAttachment> {
    const ticket = await this.one<MaintenanceTicket>('maintenance_tickets', ticketId)
    const ctx = this.require()
    assertCan(this.member(ctx), 'write_maintenance', ticket.propertyId)
    const id = createId()
    const href = await this.upload('documents', ctx.organizationId, id, file)
    const now = nowIso()
    return this.insert<MaintenanceAttachment>('maintenance_attachments', {
      id,
      organizationId: ctx.organizationId,
      ticketId,
      kind,
      source: 'storage',
      href,
      name: file.name,
      createdAt: now,
      updatedAt: now,
    })
  }

  async saveInventory(input: InventoryInput, photo?: FilePayload): Promise<InventoryItem> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'write_operations', input.propertyId)
    const now = nowIso()
    let photoSource: MediaSource | null = null
    let photoHref = ''
    if (photo) {
      photoHref = await this.upload('documents', ctx.organizationId, createId(), photo)
      photoSource = 'storage'
    }
    const { id: inventoryId, ...inventoryFields } = input
    if (inventoryId) {
      return this.patch<InventoryItem>('inventory_items', inventoryId, {
        ...inventoryFields,
        ...(photo ? { photoSource, photoHref } : {}),
        updatedAt: now,
      })
    }
    return this.insert<InventoryItem>('inventory_items', {
      id: createId(),
      organizationId: ctx.organizationId,
      ...inventoryFields,
      photoSource,
      photoHref,
      createdAt: now,
      updatedAt: now,
    })
  }

  async deleteInventory(id: string): Promise<void> {
    const item = await this.one<InventoryItem>('inventory_items', id)
    const ctx = this.require()
    assertCan(this.member(ctx), 'write_operations', item.propertyId)
    const { error } = await this.client.from('inventory_items').delete().eq('id', id)
    fail(error)
  }

  async saveDocument(input: DocumentInput): Promise<DocumentRecord> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'write_documents', input.propertyId)
    const now = nowIso()
    if (input.id && !input.file) {
      return this.patch<DocumentRecord>('documents', input.id, {
        name: input.name,
        category: input.category,
        propertyId: input.propertyId,
        tenantId: input.tenantId,
        leaseId: input.leaseId,
        expenseId: input.expenseId,
        maintenanceTicketId: input.maintenanceTicketId,
        inventoryItemId: input.inventoryItemId,
        expiresAt: input.expiresAt,
        updatedAt: now,
      })
    }
    if (!input.file) throw new AppError('validation', 'Lipsește fișierul.')
    const id = input.id ?? createId()
    const href = await this.upload('documents', ctx.organizationId, id, input.file)
    return this.insert<DocumentRecord>('documents', {
      id,
      organizationId: ctx.organizationId,
      name: input.name,
      category: input.category,
      mimeType: input.file.mimeType,
      size: input.file.bytes.byteLength,
      source: 'storage',
      href,
      propertyId: input.propertyId,
      tenantId: input.tenantId,
      leaseId: input.leaseId,
      expenseId: input.expenseId,
      maintenanceTicketId: input.maintenanceTicketId,
      inventoryItemId: input.inventoryItemId,
      expiresAt: input.expiresAt,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    })
  }

  async archiveDocument(id: string): Promise<void> {
    const ctx = this.require()
    const doc = await this.one<DocumentRecord>('documents', id)
    assertCan(this.member(ctx), 'write_documents', doc.propertyId)
    await this.patch('documents', id, { archivedAt: nowIso(), updatedAt: nowIso() })
  }

  async deleteDocument(id: string): Promise<void> {
    const ctx = this.require()
    const doc = await this.one<DocumentRecord>('documents', id)
    assertCan(this.member(ctx), 'write_documents', doc.propertyId)
    if (doc.source === 'storage') await this.client.storage.from('documents').remove([doc.href])
    const { error } = await this.client.from('documents').delete().eq('id', id)
    fail(error)
  }

  async resolveMedia(source: MediaSource, href: string): Promise<string> {
    if (source === 'inline' || href.startsWith('data:') || href.startsWith('http')) return href
    const bucket = href.startsWith('property-images/') ? 'property-images' : 'documents'
    const path = href.replace(/^(property-images|documents)\//, '')
    const { data, error } = await this.client.storage.from(bucket).createSignedUrl(path, 60 * 10)
    fail(error)
    if (!data?.signedUrl) throw new AppError('not_found', 'Fișierul nu este disponibil.')
    return data.signedUrl
  }

  private async upload(bucket: 'documents' | 'property-images', organizationId: string, id: string, file: FilePayload): Promise<string> {
    const safe = file.name.replace(/[^\w.-]+/g, '_')
    const path = `${organizationId}/${id}/${safe}`
    const { error } = await this.client.storage.from(bucket).upload(path, blobFrom(file), { contentType: file.mimeType, upsert: false })
    fail(error)
    return `${bucket}/${path}`
  }

  async updateProfile(input: { firstName: string; lastName: string; phone: string }): Promise<Profile> {
    const ctx = this.require()
    const profile = await this.patch<Profile>('profiles', ctx.userId, { ...input, updatedAt: nowIso() })
    this.info = { ...ctx, firstName: profile.firstName, lastName: profile.lastName }
    return profile
  }

  async updateOrganization(name: string): Promise<void> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'manage_org')
    const { error } = await this.client.from('organizations').update({ name: name.trim(), updated_at: nowIso() }).eq('id', ctx.organizationId)
    fail(error)
  }

  async updateSettings(patch: Partial<Pick<UserSettings, 'reportingCurrency' | 'locale' | 'theme' | 'timezone'>>): Promise<UserSettings> {
    const ctx = this.require()
    const settings = (await this.rows<UserSettings>('user_settings')).find((item) => item.userId === ctx.userId)
    if (!settings) throw new AppError('not_found', 'Setările nu există.')
    return this.patch<UserSettings>('user_settings', settings.id, { ...patch, updatedAt: nowIso() })
  }

  async saveExchangeRate(asOf: string, rateE6: number): Promise<void> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'manage_org')
    const now = nowIso()
    await this.insert('exchange_rates', { id: createId(), organizationId: ctx.organizationId, base: 'EUR', quote: 'RON', rateE6, asOf, createdAt: now, updatedAt: now })
    await this.audit(ctx, 'update', 'exchange_rate', ctx.organizationId, `Curs ${asOf}`)
  }

  async updateCategory(id: string, nameRo: string, nameEn: string): Promise<ExpenseCategory> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'manage_org')
    return this.patch<ExpenseCategory>('expense_categories', id, { nameRo, nameEn, updatedAt: nowIso() })
  }

  async inviteMember(input: { email: string; firstName: string; lastName: string; role: Role; propertyIds: string[] | null }): Promise<{ email: string; temporaryPassword: string | null }> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'manage_users')
    if (input.role === 'owner') throw new AppError('validation', 'Există deja un proprietar al organizației.')
    const { data, error } = await this.client.functions.invoke('invite-member', { body: input })
    if (error) throw new AppError('not_configured', 'Invitațiile au nevoie de funcția invite-member pe server.')
    const payload = data as { email?: string; temporaryPassword?: string | null; error?: string }
    if (payload.error) throw new AppError('request', payload.error)
    return { email: payload.email ?? input.email, temporaryPassword: payload.temporaryPassword ?? null }
  }

  async updateMember(id: string, patch: { role: Role; propertyIds: string[] | null }): Promise<void> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'manage_users')
    await this.patch('organization_members', id, { role: patch.role, propertyIds: patch.propertyIds ?? [], updatedAt: nowIso() })
  }

  async removeMember(id: string): Promise<void> {
    const ctx = this.require()
    assertCan(this.member(ctx), 'manage_users')
    const members = await this.rows<OrganizationMember>('organization_members')
    const owners = members.filter((member) => member.role === 'owner')
    if (owners.length === 1 && owners[0]?.id === id) throw new AppError('validation', 'Organizația trebuie să păstreze un proprietar.')
    const { error } = await this.client.from('organization_members').delete().eq('id', id)
    fail(error)
  }

  async updateNotificationPreference(type: NotificationType, patch: { enabled?: boolean; daysBefore?: number[]; emailEnabled?: boolean }): Promise<void> {
    const ctx = this.require()
    const pref = (await this.rows<NotificationPreference>('notification_preferences')).find((item) => item.userId === ctx.userId && item.type === type)
    if (!pref) throw new AppError('not_found', 'Preferința nu există.')
    await this.patch('notification_preferences', pref.id, { ...patch, updatedAt: nowIso() })
  }

  async markNotificationRead(id: string): Promise<void> {
    await this.patch('notifications', id, { readAt: nowIso(), updatedAt: nowIso() })
  }

  async markAllNotificationsRead(): Promise<void> {
    const ctx = this.require()
    const now = nowIso()
    const { error } = await this.client.from('notifications').update({ read_at: now, updated_at: now }).eq('user_id', ctx.userId).is('read_at', null)
    fail(error)
  }

  async resetDemo(): Promise<void> {
    throw new AppError('not_configured', 'Resetarea demonstrației există doar în modul local.')
  }
}
