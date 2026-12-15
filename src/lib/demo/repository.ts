import { hashPassword, verifyPassword } from '@/lib/auth/password.ts'
import { CATEGORY_TEMPLATES } from '@/lib/categories.ts'
import { addDays, bucharestToday, isoDate, parseIso } from '@/lib/dates.ts'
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
import { buildDemoDatabase, demoRateE6 } from '@/lib/demo/seed.ts'
import { loadDatabase, saveDatabase } from '@/lib/demo/storage.ts'
import { bytesToDataUrl, getMedia, idbAvailable, putMedia } from '@/lib/demo/idb.ts'
import type {
  Database,
  Expense,
  ExpenseCategory,
  Income,
  InventoryItem,
  MaintenanceTicket,
  MediaSource,
  OrganizationMember,
  Profile,
  Property,
  RecurringRule,
  Role,
  UserSettings,
} from '@/types/domain.ts'

type Persist = (db: Database) => void

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export class DemoRepository implements EstateRepository {
  readonly mode = 'demo' as const
  private token: string | null = null
  private db: Database
  private persist: Persist

  constructor(db: Database, persist: Persist) {
    this.db = db
    this.persist = persist
  }

  async restore(token: string | null): Promise<SessionInfo | null> {
    if (!token) return null
    const session = this.db.sessions.find((item) => item.token === token)
    if (!session) return null
    this.token = token
    return this.sessionInfo()
  }

  async signIn(email: string, password: string): Promise<SessionInfo> {
    const user = this.db.users.find((item) => item.email === normalizeEmail(email))
    if (!user || !(await verifyPassword(password, user.passwordSalt, user.passwordHash))) {
      throw new AppError('invalid_credentials', 'Email sau parolă incorectă.')
    }
    if (!user.emailVerified) throw new AppError('email_not_confirmed', 'Confirmă adresa de email înainte de autentificare.')
    const member = this.db.members.find((item) => item.userId === user.id)
    if (!member) throw new AppError('forbidden', 'Contul nu aparține unei organizații.')
    return this.openSession(user.id, member.organizationId)
  }

  async signUp(input: SignUpInput): Promise<SessionInfo> {
    const email = normalizeEmail(input.email)
    if (!email.includes('@') || input.password.length < 8) {
      throw new AppError('validation', 'Folosește un email valid și o parolă de cel puțin 8 caractere.')
    }
    if (!input.firstName.trim() || !input.organizationName.trim()) {
      throw new AppError('validation', 'Completează numele și organizația.')
    }
    if (this.db.users.some((user) => user.email === email)) {
      throw new AppError('validation', 'Există deja un cont cu acest email.')
    }
    const now = nowIso()
    const password = await hashPassword(input.password)
    const userId = createId()
    const orgId = createId()
    this.db.users.push({
      id: userId,
      email,
      passwordHash: password.hash,
      passwordSalt: password.salt,
      emailVerified: true,
      resetToken: null,
      createdAt: now,
      updatedAt: now,
    })
    this.db.profiles.push({
      id: userId,
      email,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      phone: '',
      createdAt: now,
      updatedAt: now,
    })
    this.db.organizations.push({ id: orgId, name: input.organizationName.trim(), createdAt: now, updatedAt: now })
    this.db.members.push({
      id: createId(),
      organizationId: orgId,
      userId,
      role: 'owner',
      propertyIds: null,
      createdAt: now,
      updatedAt: now,
    })
    this.db.settings.push({
      id: createId(),
      userId,
      organizationId: orgId,
      reportingCurrency: 'RON',
      locale: 'ro',
      theme: 'system',
      timezone: 'Europe/Bucharest',
      createdAt: now,
      updatedAt: now,
    })
    for (const template of CATEGORY_TEMPLATES) {
      this.db.categories.push({
        id: createId(),
        organizationId: orgId,
        key: template.key,
        nameRo: template.nameRo,
        nameEn: template.nameEn,
        color: template.color,
        icon: template.icon,
        classification: template.classification,
        createdAt: now,
        updatedAt: now,
      })
    }
    for (const year of [2026, 2027]) {
      for (let month = 1; month <= 12; month += 1) {
        this.db.exchangeRates.push({
          id: createId(),
          organizationId: orgId,
          base: 'EUR',
          quote: 'RON',
          rateE6: demoRateE6(year, month),
          asOf: isoDate(year, month, 1),
          createdAt: now,
          updatedAt: now,
        })
      }
    }
    const types = ['upcoming_bill', 'overdue_bill', 'unpaid_rent', 'expiring_lease', 'expiring_insurance', 'scheduled_maintenance', 'warranty_expiration'] as const
    for (const type of types) {
      this.db.notificationPreferences.push({
        id: createId(),
        organizationId: orgId,
        userId,
        type,
        enabled: true,
        daysBefore: [7, 3, 1, 0],
        emailEnabled: false,
        createdAt: now,
        updatedAt: now,
      })
    }
    this.commit()
    return this.openSession(userId, orgId)
  }

  async signOut(): Promise<void> {
    if (this.token) this.db.sessions = this.db.sessions.filter((session) => session.token !== this.token)
    this.token = null
    this.commit()
  }

  async requestPasswordReset(email: string): Promise<PasswordResetResult> {
    const user = this.db.users.find((item) => item.email === normalizeEmail(email))
    if (!user) return { status: 'unknown' }
    user.resetToken = createId()
    user.updatedAt = nowIso()
    this.commit()
    return { status: 'demo', token: user.resetToken }
  }

  async resetPassword(input: { email: string; token: string; password: string }): Promise<void> {
    if (input.password.length < 8) throw new AppError('validation', 'Parola trebuie să aibă cel puțin 8 caractere.')
    const user = this.db.users.find((item) => item.email === normalizeEmail(input.email))
    if (!user || !user.resetToken || user.resetToken !== input.token) {
      throw new AppError('validation', 'Linkul de resetare nu este valid.')
    }
    const password = await hashPassword(input.password)
    user.passwordHash = password.hash
    user.passwordSalt = password.salt
    user.resetToken = null
    user.updatedAt = nowIso()
    this.commit()
  }

  async changePassword(currentPassword: string, nextPassword: string): Promise<void> {
    const ctx = this.context()
    if (nextPassword.length < 8) throw new AppError('validation', 'Parola trebuie să aibă cel puțin 8 caractere.')
    const user = this.db.users.find((item) => item.id === ctx.userId)
    if (!user || !(await verifyPassword(currentPassword, user.passwordSalt, user.passwordHash))) {
      throw new AppError('invalid_credentials', 'Parola actuală este incorectă.')
    }
    const password = await hashPassword(nextPassword)
    user.passwordHash = password.hash
    user.passwordSalt = password.salt
    user.updatedAt = nowIso()
    this.audit('security', 'user', user.id, 'Parolă schimbată')
    this.commit()
  }

  async ensureRecurring(from: string, to: string): Promise<number> {
    const ctx = this.context()
    if (!can(ctx.member, 'write_finance')) return 0
    const today = bucharestToday()
    let created = 0
    const rules = this.db.recurringRules.filter((rule) => rule.organizationId === ctx.organizationId && rule.active)
    for (const rule of rules) {
      if (!can(ctx.member, 'write_finance', rule.propertyId)) continue
      const dates = missingOccurrenceDates(rule, from, to, this.db.expenses, this.db.incomes)
      for (const date of dates) {
        if (rule.target === 'income') this.materializeIncome(rule, date, today)
        else this.materializeExpense(rule, date)
        created += 1
      }
    }
    if (created) {
      this.audit('generate', 'recurring_rule', ctx.organizationId, `Generate ${created} înregistrări recurente`)
      this.commit()
    }
    return created
  }

  async getWorkspace(query: WorkspaceQuery): Promise<Workspace> {
    const ctx = this.context()
    await this.ensureRecurring(query.from, query.to)
    this.syncNotifications()
    const allowed = new Set(this.visibleProperties().map((property) => property.id))
    const early = addDays(query.from, -400)
    const expenses = this.db.expenses.filter((expense) => {
      if (expense.organizationId !== ctx.organizationId || expense.archivedAt || !allowed.has(expense.propertyId)) return false
      if (expense.dueDate > query.to || expense.dueDate < early) return false
      if (expense.dueDate >= query.from) return true
      const status = expenseStatus(expense, this.db.expensePayments, bucharestToday())
      return status.remainingMinor > 0 && status.status !== 'cancelled'
    })
    const expenseIds = new Set(expenses.map((expense) => expense.id))
    const incomes = this.db.incomes.filter((income) => {
      if (income.organizationId !== ctx.organizationId || income.archivedAt || !allowed.has(income.propertyId)) return false
      if (income.dueDate > query.to || income.dueDate < early) return false
      if (income.dueDate >= query.from) return true
      const status = incomeStatus(income, this.db.incomePayments, bucharestToday())
      return status.remainingMinor > 0 && status.status !== 'cancelled'
    })
    const incomeIds = new Set(incomes.map((income) => income.id))
    const properties = this.visibleProperties()
    const propertyIds = new Set(properties.map((property) => property.id))
    const slice: Workspace = {
      properties,
      images: this.db.images.filter((item) => item.organizationId === ctx.organizationId && propertyIds.has(item.propertyId)),
      tenants: this.db.tenants.filter((item) => item.organizationId === ctx.organizationId && propertyIds.has(item.propertyId) && !item.archivedAt),
      leases: this.db.leases.filter((item) => item.organizationId === ctx.organizationId && propertyIds.has(item.propertyId)),
      utilityAccounts: this.db.utilityAccounts.filter((item) => item.organizationId === ctx.organizationId && propertyIds.has(item.propertyId)),
      meterReadings: this.db.meterReadings.filter((item) => item.organizationId === ctx.organizationId),
      categories: this.db.categories.filter((item) => item.organizationId === ctx.organizationId),
      expenses,
      expensePayments: this.db.expensePayments.filter((item) => expenseIds.has(item.expenseId)),
      incomes,
      incomePayments: this.db.incomePayments.filter((item) => incomeIds.has(item.incomeId)),
      recurringRules: this.db.recurringRules.filter((item) => item.organizationId === ctx.organizationId && propertyIds.has(item.propertyId)),
      contractors: this.db.contractors.filter((item) => item.organizationId === ctx.organizationId),
      tickets: this.db.tickets.filter((item) => item.organizationId === ctx.organizationId && propertyIds.has(item.propertyId)),
      maintenanceAttachments: this.db.maintenanceAttachments.filter((item) => item.organizationId === ctx.organizationId),
      inventory: this.db.inventory.filter((item) => item.organizationId === ctx.organizationId && propertyIds.has(item.propertyId)),
      documents: this.db.documents.filter((item) => item.organizationId === ctx.organizationId && (!item.propertyId || propertyIds.has(item.propertyId))),
      notifications: this.db.notifications.filter((item) => item.organizationId === ctx.organizationId && item.userId === ctx.userId),
      notificationPreferences: this.db.notificationPreferences.filter((item) => item.organizationId === ctx.organizationId && item.userId === ctx.userId),
      exchangeRates: this.db.exchangeRates.filter((item) => item.organizationId === ctx.organizationId),
      auditLogs: this.db.auditLogs.filter((item) => item.organizationId === ctx.organizationId).slice(0, 40),
      settings: this.settings(),
      members: can(ctx.member, 'manage_users') ? this.db.members.filter((item) => item.organizationId === ctx.organizationId) : [ctx.member],
      profiles: this.db.profiles.filter((profile) =>
        this.db.members.some((member) => member.organizationId === ctx.organizationId && member.userId === profile.id),
      ),
    }
    return structuredClone(slice)
  }

  async saveProperty(id: string | null, input: PropertyInput): Promise<Property> {
    const ctx = this.context()
    assertCan(ctx.member, 'manage_properties', id)
    if (!input.name.trim() || !input.addressLine.trim() || !input.city.trim()) {
      throw new AppError('validation', 'Numele, adresa și orașul sunt obligatorii.')
    }
    const now = nowIso()
    if (!id) {
      const property: Property = {
        id: createId(),
        organizationId: ctx.organizationId,
        code: input.code?.trim() || this.nextCode(),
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
      }
      this.db.properties.push(property)
      this.audit('create', 'property', property.id, `Apartament creat: ${property.name}`)
      this.commit()
      return property
    }
    const property = this.property(id)
    Object.assign(property, {
      name: input.name.trim(),
      addressLine: input.addressLine.trim(),
      city: input.city.trim(),
      postalCode: input.postalCode.trim(),
      country: input.country.trim() || property.country,
      areaSqm: input.areaSqm,
      rooms: input.rooms,
      floor: input.floor,
      occupancyStatus: input.occupancyStatus,
      monthlyRentMinor: input.monthlyRentMinor,
      rentCurrency: input.rentCurrency,
      estimatedValueMinor: input.estimatedValueMinor,
      valueCurrency: input.valueCurrency,
      notes: input.notes,
      updatedAt: now,
    })
    if (input.code?.trim()) property.code = input.code.trim()
    this.audit('update', 'property', property.id, `Apartament actualizat: ${property.name}`)
    this.commit()
    return property
  }

  async archiveProperty(id: string): Promise<void> {
    const property = this.ownedProperty(id)
    property.archivedAt = nowIso()
    property.updatedAt = property.archivedAt
    this.audit('archive', 'property', id, `Apartament arhivat: ${property.name}`)
    this.commit()
  }

  async restoreProperty(id: string): Promise<void> {
    const property = this.ownedProperty(id)
    property.archivedAt = null
    property.updatedAt = nowIso()
    this.audit('restore', 'property', id, `Apartament restaurat: ${property.name}`)
    this.commit()
  }

  async addPropertyImage(propertyId: string, file: FilePayload): Promise<import('@/types/domain.ts').PropertyImage> {
    this.ownedProperty(propertyId)
    const ctx = this.context()
    const imageId = createId()
    const media = await this.storeMedia(imageId, file)
    const image = {
      id: imageId,
      organizationId: ctx.organizationId,
      propertyId,
      source: media.source,
      href: media.href,
      caption: file.name,
      sortOrder: this.db.images.filter((item) => item.propertyId === propertyId).length,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    this.db.images.push(image)
    this.commit()
    return image
  }

  async saveExpense(input: ExpenseInput): Promise<Expense> {
    const ctx = this.context()
    assertCan(ctx.member, 'write_finance', input.propertyId)
    if (input.amountMinor <= 0 || !input.dueDate || !input.categoryId) {
      throw new AppError('validation', 'Completează apartamentul, categoria, suma și scadența.')
    }
    const category = this.category(input.categoryId)
    const duplicate = findDuplicateInvoice(this.db.expenses, input)
    if (duplicate && !input.confirmDuplicate) throw new AppError('duplicate_invoice', 'Există deja o factură cu același număr la acest furnizor.')
    const now = nowIso()
    const classification = input.classification ?? category.classification
    if (!input.id) {
      const expense = this.blankExpense(input, classification, now)
      this.db.expenses.push(expense)
      if (input.recurring) {
        const rule = this.blankRuleFromExpense(expense, input)
        this.db.recurringRules.push(rule)
        expense.recurringRuleId = rule.id
        expense.occurrenceDate = expense.dueDate
      }
      this.audit('create', 'expense', expense.id, `Cheltuială creată: ${expense.title}`)
      this.commit()
      return expense
    }
    const expense = this.expense(input.id)
    assertCan(ctx.member, 'write_finance', expense.propertyId)
    const rule = expense.recurringRuleId ? this.db.recurringRules.find((item) => item.id === expense.recurringRuleId) ?? null : null
    if (rule && input.scope === 'future') this.splitRule(rule, expense, input)
    else if (rule && input.scope === 'series') this.rewriteSeries(rule, input)
    else {
      this.applyExpense(expense, input, classification)
      if (rule) expense.detached = true
      if (!rule && input.recurring) {
        const created = this.blankRuleFromExpense(expense, input)
        this.db.recurringRules.push(created)
        expense.recurringRuleId = created.id
        expense.occurrenceDate = expense.dueDate
        expense.detached = false
      }
    }
    expense.updatedAt = now
    this.audit('update', 'expense', expense.id, `Cheltuială actualizată: ${expense.title}`)
    this.commit()
    return expense
  }

  async deleteExpense(id: string, scope: EditScope): Promise<void> {
    const ctx = this.context()
    const expense = this.expense(id)
    assertCan(ctx.member, 'write_finance', expense.propertyId)
    const now = nowIso()
    const rule = expense.recurringRuleId ? this.db.recurringRules.find((item) => item.id === expense.recurringRuleId) : undefined
    const occurrence = expense.occurrenceDate ?? expense.dueDate
    if (scope === 'one' || !rule) {
      expense.archivedAt = now
      if (rule && expense.occurrenceDate && !rule.skippedDates.includes(expense.occurrenceDate)) rule.skippedDates.push(expense.occurrenceDate)
    } else if (scope === 'future' && rule) {
      rule.endDate = addDays(occurrence, -1)
      rule.updatedAt = now
      for (const item of this.db.expenses) {
        if (item.recurringRuleId !== rule.id || item.archivedAt || item.detached) continue
        if ((item.occurrenceDate ?? item.dueDate) < occurrence) continue
        if (this.hasPayment(item.id)) continue
        item.archivedAt = now
      }
    } else if (rule) {
      rule.active = false
      rule.updatedAt = now
      for (const item of this.db.expenses) {
        if (item.recurringRuleId !== rule.id || item.archivedAt || this.hasPayment(item.id)) continue
        item.archivedAt = now
      }
    }
    this.audit('delete', 'expense', id, `Cheltuială ștearsă: ${expense.title}`)
    this.commit()
  }

  async duplicateExpense(id: string): Promise<Expense> {
    const source = this.expense(id)
    assertCan(this.context().member, 'write_finance', source.propertyId)
    const now = nowIso()
    const copy: Expense = {
      ...source,
      id: createId(),
      recurringRuleId: null,
      occurrenceDate: null,
      detached: false,
      dueDate: bucharestToday(),
      invoiceNumber: '',
      statusOverride: null,
      maintenanceTicketId: null,
      attachmentDocumentId: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    }
    this.db.expenses.push(copy)
    this.audit('duplicate', 'expense', copy.id, `Cheltuială duplicată: ${copy.title}`)
    this.commit()
    return copy
  }

  async markExpensePaid(id: string, paidAt?: string): Promise<void> {
    const expense = this.expense(id)
    const status = expenseStatus(expense, this.db.expensePayments, bucharestToday())
    if (status.remainingMinor <= 0) return
    await this.addExpensePayment(id, status.remainingMinor, paidAt ?? bucharestToday(), 'Marcată ca plătită')
  }

  async addExpensePayment(id: string, amountMinor: number, paidAt: string, note = ''): Promise<void> {
    const ctx = this.context()
    const expense = this.expense(id)
    assertCan(ctx.member, 'write_finance', expense.propertyId)
    const status = expenseStatus(expense, this.db.expensePayments, bucharestToday())
    if (expense.statusOverride === 'cancelled') throw new AppError('validation', 'Cheltuiala este anulată.')
    if (amountMinor <= 0 || amountMinor > status.remainingMinor) throw new AppError('validation', 'Suma plății nu este validă.')
    const now = nowIso()
    this.db.expensePayments.push({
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
    if (expense.statusOverride === 'estimated') expense.statusOverride = null
    this.audit('pay', 'expense', id, `Plată înregistrată pentru ${expense.title}`)
    this.commit()
  }

  async convertEstimate(id: string, patch: { amountMinor: number; invoiceNumber: string; invoiceDate: string | null; provider: string }): Promise<Expense> {
    const expense = this.expense(id)
    assertCan(this.context().member, 'write_finance', expense.propertyId)
    if (patch.amountMinor <= 0) throw new AppError('validation', 'Suma facturii trebuie să fie mai mare decât zero.')
    expense.amountMinor = patch.amountMinor
    expense.invoiceNumber = patch.invoiceNumber
    expense.invoiceDate = patch.invoiceDate
    expense.provider = patch.provider
    expense.statusOverride = null
    expense.updatedAt = nowIso()
    this.audit('convert', 'expense', id, `Estimare transformată în factură: ${expense.title}`)
    this.commit()
    return expense
  }

  async saveIncome(input: IncomeInput): Promise<Income> {
    const ctx = this.context()
    assertCan(ctx.member, 'write_finance', input.propertyId)
    if (input.amountMinor <= 0 || !input.dueDate || !input.title.trim()) throw new AppError('validation', 'Completează suma, data și titlul.')
    const now = nowIso()
    if (!input.id) {
      const income: Income = {
        id: createId(),
        organizationId: ctx.organizationId,
        propertyId: input.propertyId,
        leaseId: input.leaseId ?? null,
        type: input.type,
        recurringRuleId: null,
        occurrenceDate: null,
        title: input.title.trim(),
        amountMinor: input.amountMinor,
        currency: input.currency,
        dueDate: input.dueDate,
        statusOverride: null,
        notes: input.notes,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      }
      if (input.recurring) {
        const rule = this.blankIncomeRule(income, input)
        this.db.recurringRules.push(rule)
        income.recurringRuleId = rule.id
        income.occurrenceDate = income.dueDate
      }
      this.db.incomes.push(income)
      this.audit('create', 'income', income.id, `Venit creat: ${income.title}`)
      this.commit()
      return income
    }
    const income = this.income(input.id)
    Object.assign(income, {
      propertyId: input.propertyId,
      type: input.type,
      title: input.title.trim(),
      amountMinor: input.amountMinor,
      currency: input.currency,
      dueDate: input.dueDate,
      notes: input.notes,
      updatedAt: now,
    })
    this.audit('update', 'income', income.id, `Venit actualizat: ${income.title}`)
    this.commit()
    return income
  }

  async markIncomeReceived(id: string, paidAt?: string): Promise<void> {
    const ctx = this.context()
    const income = this.income(id)
    assertCan(ctx.member, 'write_finance', income.propertyId)
    const status = incomeStatus(income, this.db.incomePayments, bucharestToday())
    if (status.remainingMinor <= 0) return
    const now = nowIso()
    this.db.incomePayments.push({
      id: createId(),
      organizationId: ctx.organizationId,
      incomeId: id,
      amountMinor: status.remainingMinor,
      currency: income.currency,
      paidAt: paidAt ?? bucharestToday(),
      note: 'Marcat ca încasat',
      createdAt: now,
      updatedAt: now,
    })
    this.audit('receive', 'income', id, `Încasare înregistrată: ${income.title}`)
    this.commit()
  }

  async deleteIncome(id: string): Promise<void> {
    const income = this.income(id)
    assertCan(this.context().member, 'write_finance', income.propertyId)
    income.archivedAt = nowIso()
    this.audit('delete', 'income', id, `Venit șters: ${income.title}`)
    this.commit()
  }

  async saveTenantLease(input: TenantLeaseInput): Promise<{ tenant: import('@/types/domain.ts').Tenant; lease: import('@/types/domain.ts').Lease }> {
    const ctx = this.context()
    assertCan(ctx.member, 'write_operations', input.propertyId)
    if (!input.fullName.trim() || !input.startDate || !input.endDate) throw new AppError('validation', 'Completează numele și perioada contractului.')
    const now = nowIso()
    const property = this.property(input.propertyId)
    let tenant = input.tenantId ? this.db.tenants.find((item) => item.id === input.tenantId) : undefined
    if (!tenant) {
      tenant = {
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
      }
      this.db.tenants.push(tenant)
    } else {
      Object.assign(tenant, { fullName: input.fullName.trim(), phone: input.phone, email: input.email, notes: input.notes, updatedAt: now })
    }
    let lease = input.leaseId ? this.db.leases.find((item) => item.id === input.leaseId) : undefined
    const status = input.endDate < bucharestToday() ? 'ended' : 'active'
    if (!lease) {
      lease = {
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
        status,
        createdAt: now,
        updatedAt: now,
      }
      this.db.leases.push(lease)
    } else {
      Object.assign(lease, {
        startDate: input.startDate,
        endDate: input.endDate,
        monthlyRentMinor: input.monthlyRentMinor,
        currency: input.currency,
        depositMinor: input.depositMinor,
        paymentDueDay: input.paymentDueDay,
        status,
        updatedAt: now,
      })
    }
    property.occupancyStatus = status === 'active' ? 'rented' : property.occupancyStatus
    property.monthlyRentMinor = input.monthlyRentMinor
    property.rentCurrency = input.currency
    property.updatedAt = now
    this.audit('update', 'lease', lease.id, `Contract actualizat pentru ${property.code}`)
    this.commit()
    return { tenant, lease }
  }

  async saveUtility(input: UtilityInput): Promise<import('@/types/domain.ts').UtilityAccount> {
    const ctx = this.context()
    assertCan(ctx.member, 'write_operations', input.propertyId)
    const now = nowIso()
    if (!input.id) {
      const account = {
        id: createId(),
        organizationId: ctx.organizationId,
        propertyId: input.propertyId,
        type: input.type,
        provider: input.provider,
        customerNumber: input.customerNumber,
        contractNumber: input.contractNumber,
        billingFrequency: input.billingFrequency,
        estimatedMonthlyMinor: input.estimatedMonthlyMinor,
        currency: input.currency,
        nextDueDate: input.nextDueDate,
        paymentResponsibility: input.paymentResponsibility,
        ownerShareBps: input.ownerShareBps,
        active: input.active,
        createdAt: now,
        updatedAt: now,
      }
      this.db.utilityAccounts.push(account)
      const category = this.db.categories.find((item) => item.organizationId === ctx.organizationId && item.key === input.type)
      if (category && input.active) {
        this.db.recurringRules.push({
          id: createId(),
          organizationId: ctx.organizationId,
          propertyId: input.propertyId,
          categoryId: category.id,
          target: 'expense',
          incomeType: null,
          title: category.nameRo,
          estimatedAmountMinor: input.estimatedMonthlyMinor,
          currency: input.currency,
          frequency: input.billingFrequency,
          interval: 1,
          intervalUnit: 'month',
          startDate: input.nextDueDate,
          endDate: null,
          dayOfMonth: parseIso(input.nextDueDate).day,
          responsibility: input.paymentResponsibility,
          ownerShareBps: input.ownerShareBps,
          classification: category.classification,
          provider: input.provider,
          active: true,
          skippedDates: [],
          createdAt: now,
          updatedAt: now,
        })
      }
      this.commit()
      return account
    }
    const account = this.db.utilityAccounts.find((item) => item.id === input.id)
    if (!account || account.organizationId !== ctx.organizationId) throw new AppError('not_found', 'Utilitatea nu există.')
    Object.assign(account, { ...input, id: account.id, organizationId: account.organizationId, updatedAt: now })
    this.commit()
    return account
  }

  async deleteUtility(id: string): Promise<void> {
    const ctx = this.context()
    const account = this.db.utilityAccounts.find((item) => item.id === id && item.organizationId === ctx.organizationId)
    if (!account) throw new AppError('not_found', 'Utilitatea nu există.')
    assertCan(ctx.member, 'write_operations', account.propertyId)
    account.active = false
    account.updatedAt = nowIso()
    const category = this.db.categories.find((item) => item.organizationId === ctx.organizationId && item.key === account.type)
    for (const rule of this.db.recurringRules) {
      if (rule.propertyId === account.propertyId && rule.provider === account.provider && rule.categoryId === category?.id) {
        rule.active = false
        rule.updatedAt = account.updatedAt
      }
    }
    this.commit()
  }

  async addMeterReading(utilityAccountId: string, readingDate: string, value: number, unit: string): Promise<import('@/types/domain.ts').MeterReading> {
    const ctx = this.context()
    const account = this.db.utilityAccounts.find((item) => item.id === utilityAccountId && item.organizationId === ctx.organizationId)
    if (!account) throw new AppError('not_found', 'Utilitatea nu există.')
    assertCan(ctx.member, 'write_operations', account.propertyId)
    const reading = {
      id: createId(),
      organizationId: ctx.organizationId,
      utilityAccountId,
      readingDate,
      value,
      unit,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    this.db.meterReadings.push(reading)
    this.commit()
    return reading
  }

  async saveContractor(input: { id?: string; name: string; phone: string; email: string; specialty: string }): Promise<import('@/types/domain.ts').Contractor> {
    const ctx = this.context()
    assertCan(ctx.member, 'write_maintenance')
    const now = nowIso()
    if (!input.id) {
      const contractor = { id: createId(), organizationId: ctx.organizationId, name: input.name.trim(), phone: input.phone, email: input.email, specialty: input.specialty, createdAt: now, updatedAt: now }
      this.db.contractors.push(contractor)
      this.commit()
      return contractor
    }
    const contractor = this.db.contractors.find((item) => item.id === input.id && item.organizationId === ctx.organizationId)
    if (!contractor) throw new AppError('not_found', 'Furnizorul nu există.')
    Object.assign(contractor, { name: input.name.trim(), phone: input.phone, email: input.email, specialty: input.specialty, updatedAt: now })
    this.commit()
    return contractor
  }

  async saveTicket(input: TicketInput): Promise<MaintenanceTicket> {
    const ctx = this.context()
    assertCan(ctx.member, 'write_maintenance', input.propertyId)
    if (!input.title.trim()) throw new AppError('validation', 'Titlul intervenției este obligatoriu.')
    const now = nowIso()
    if (!input.id) {
      const ticket: MaintenanceTicket = {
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
      }
      this.db.tickets.push(ticket)
      this.audit('create', 'maintenance', ticket.id, `Intervenție creată: ${ticket.title}`)
      this.commit()
      return ticket
    }
    const ticket = this.ticket(input.id)
    if (ticket.linkedExpenseId && input.status === 'cancelled') {
      throw new AppError('validation', 'Intervenția are o cheltuială legată și nu poate fi anulată din acest pas.')
    }
    Object.assign(ticket, {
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
    this.commit()
    return ticket
  }

  async completeTicket(id: string, input: { finalCostMinor: number; createExpense: boolean; capex: boolean; paidAt: string }): Promise<MaintenanceTicket> {
    const ctx = this.context()
    const ticket = this.ticket(id)
    assertCan(ctx.member, 'write_maintenance', ticket.propertyId)
    if (ticket.linkedExpenseId && input.createExpense) {
      throw new AppError('duplicate', 'Există deja o cheltuială pentru această intervenție.')
    }
    const now = nowIso()
    if (input.createExpense) {
      assertCan(ctx.member, 'write_finance', ticket.propertyId)
      if (input.finalCostMinor <= 0) throw new AppError('validation', 'Costul final trebuie să fie mai mare decât zero.')
      const key = input.capex ? 'capex' : 'repairs'
      const category = this.db.categories.find((item) => item.organizationId === ctx.organizationId && item.key === key)
      if (!category) throw new AppError('validation', 'Categoria de cheltuială lipsește.')
      const expense = this.blankExpense(
        {
          propertyId: ticket.propertyId,
          categoryId: category.id,
          title: ticket.title,
          amountMinor: input.finalCostMinor,
          currency: ticket.currency,
          dueDate: input.paidAt,
          invoiceDate: input.paidAt,
          provider: '',
          invoiceNumber: '',
          description: ticket.description,
          notes: '',
          responsibility: 'owner',
          ownerShareBps: 10_000,
          estimated: false,
          recurring: false,
          frequency: 'monthly',
          interval: 1,
          intervalUnit: 'month',
          scope: 'one',
          confirmDuplicate: true,
          maintenanceTicketId: ticket.id,
        },
        category.classification,
        now,
      )
      this.db.expenses.push(expense)
      this.db.expensePayments.push({
        id: createId(),
        organizationId: ctx.organizationId,
        expenseId: expense.id,
        amountMinor: input.finalCostMinor,
        currency: ticket.currency,
        paidAt: input.paidAt,
        note: 'Cost final intervenție',
        createdAt: now,
        updatedAt: now,
      })
      ticket.linkedExpenseId = expense.id
      this.audit('create', 'expense', expense.id, `Cheltuială din mentenanță: ${ticket.title}`)
    }
    ticket.status = 'completed'
    ticket.finalCostMinor = input.finalCostMinor
    ticket.updatedAt = now
    this.audit('complete', 'maintenance', ticket.id, `Intervenție finalizată: ${ticket.title}`)
    this.commit()
    return ticket
  }

  async addTicketPhoto(ticketId: string, kind: 'before' | 'after' | 'invoice', file: FilePayload): Promise<import('@/types/domain.ts').MaintenanceAttachment> {
    const ticket = this.ticket(ticketId)
    assertCan(this.context().member, 'write_maintenance', ticket.propertyId)
    const attachmentId = createId()
    const media = await this.storeMedia(attachmentId, file)
    const attachment = {
      id: attachmentId,
      organizationId: ticket.organizationId,
      ticketId,
      kind,
      source: media.source,
      href: media.href,
      name: file.name,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    }
    this.db.maintenanceAttachments.push(attachment)
    this.commit()
    return attachment
  }

  async saveInventory(input: InventoryInput, photo?: FilePayload): Promise<import('@/types/domain.ts').InventoryItem> {
    const ctx = this.context()
    assertCan(ctx.member, 'write_operations', input.propertyId)
    const now = nowIso()
    if (!input.id) {
      const item: InventoryItem = {
        id: createId(),
        organizationId: ctx.organizationId,
        propertyId: input.propertyId,
        name: input.name.trim(),
        category: input.category,
        serialNumber: input.serialNumber,
        purchaseDate: input.purchaseDate,
        purchasePriceMinor: input.purchasePriceMinor,
        currency: input.currency,
        warrantyExpires: input.warrantyExpires,
        condition: input.condition,
        notes: input.notes,
        photoSource: null,
        photoHref: '',
        createdAt: now,
        updatedAt: now,
      }
      if (photo) {
        const media = await this.storeMedia(item.id, photo)
        item.photoSource = media.source
        item.photoHref = media.href
      }
      this.db.inventory.push(item)
      this.commit()
      return item
    }
    const item = this.db.inventory.find((row) => row.id === input.id && row.organizationId === ctx.organizationId)
    if (!item) throw new AppError('not_found', 'Obiectul nu există.')
    Object.assign(item, { ...input, id: item.id, updatedAt: now })
    if (photo) {
      const media = await this.storeMedia(item.id, photo)
      item.photoSource = media.source
      item.photoHref = media.href
    }
    this.commit()
    return item
  }

  async deleteInventory(id: string): Promise<void> {
    const ctx = this.context()
    const item = this.db.inventory.find((row) => row.id === id && row.organizationId === ctx.organizationId)
    if (!item) throw new AppError('not_found', 'Obiectul nu există.')
    assertCan(ctx.member, 'write_operations', item.propertyId)
    this.db.inventory = this.db.inventory.filter((row) => row.id !== id)
    this.commit()
  }

  async saveDocument(input: DocumentInput): Promise<import('@/types/domain.ts').DocumentRecord> {
    const ctx = this.context()
    const propertyId = input.propertyId
    assertCan(ctx.member, 'write_documents', propertyId)
    const now = nowIso()
    if (!input.id) {
      if (!input.file) throw new AppError('validation', 'Alege un fișier.')
      const documentId = createId()
      const media = await this.storeMedia(documentId, input.file)
      const document = {
        id: documentId,
        organizationId: ctx.organizationId,
        name: input.name.trim() || input.file.name,
        category: input.category,
        mimeType: input.file.mimeType,
        size: input.file.bytes.byteLength,
        source: media.source,
        href: media.href,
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
      }
      this.db.documents.push(document)
      if (input.expenseId) {
        const expense = this.db.expenses.find((item) => item.id === input.expenseId)
        if (expense) expense.attachmentDocumentId = document.id
      }
      this.audit('upload', 'document', document.id, `Document încărcat: ${document.name}`)
      this.commit()
      return document
    }
    const document = this.document(input.id)
    document.name = input.name.trim() || document.name
    document.category = input.category
    document.propertyId = input.propertyId
    document.expiresAt = input.expiresAt
    document.updatedAt = now
    this.commit()
    return document
  }

  async archiveDocument(id: string): Promise<void> {
    const document = this.document(id)
    assertCan(this.context().member, 'write_documents', document.propertyId)
    document.archivedAt = nowIso()
    document.updatedAt = document.archivedAt
    this.commit()
  }

  async deleteDocument(id: string): Promise<void> {
    const document = this.document(id)
    assertCan(this.context().member, 'write_documents', document.propertyId)
    this.db.documents = this.db.documents.filter((item) => item.id !== id)
    this.audit('delete', 'document', id, `Document șters: ${document.name}`)
    this.commit()
  }

  async resolveMedia(source: MediaSource, href: string): Promise<string> {
    if (source === 'inline' || href.startsWith('data:') || href.startsWith('http')) return href
    if (source === 'idb' || href.startsWith('idb:')) {
      const blob = await getMedia(href.replace(/^idb:/, ''))
      if (!blob) throw new AppError('not_found', 'Fișierul nu mai este salvat local.')
      return URL.createObjectURL(blob)
    }
    throw new AppError('not_configured', 'Fișierele din cloud sunt disponibile doar cu Supabase configurat.')
  }

  async updateProfile(input: { firstName: string; lastName: string; phone: string }): Promise<Profile> {
    const ctx = this.context()
    const profile = this.db.profiles.find((item) => item.id === ctx.userId)
    if (!profile) throw new AppError('not_found', 'Profilul nu există.')
    profile.firstName = input.firstName.trim()
    profile.lastName = input.lastName.trim()
    profile.phone = input.phone
    profile.updatedAt = nowIso()
    this.commit()
    return profile
  }

  async updateOrganization(name: string): Promise<void> {
    const ctx = this.context()
    assertCan(ctx.member, 'manage_org')
    const org = this.db.organizations.find((item) => item.id === ctx.organizationId)
    if (!org) throw new AppError('not_found', 'Organizația nu există.')
    org.name = name.trim()
    org.updatedAt = nowIso()
    this.audit('update', 'organization', org.id, 'Organizație actualizată')
    this.commit()
  }

  async updateSettings(patch: Partial<Pick<UserSettings, 'reportingCurrency' | 'locale' | 'theme' | 'timezone'>>): Promise<UserSettings> {
    const settings = this.settings()
    Object.assign(settings, patch, { updatedAt: nowIso() })
    this.commit()
    return settings
  }

  async saveExchangeRate(asOf: string, rateE6: number): Promise<void> {
    const ctx = this.context()
    assertCan(ctx.member, 'manage_org')
    if (rateE6 <= 0) throw new AppError('validation', 'Cursul trebuie să fie mai mare decât zero.')
    const existing = this.db.exchangeRates.find((rate) => rate.organizationId === ctx.organizationId && rate.asOf === asOf)
    if (existing) {
      existing.rateE6 = rateE6
      existing.updatedAt = nowIso()
    } else {
      const now = nowIso()
      this.db.exchangeRates.push({
        id: createId(),
        organizationId: ctx.organizationId,
        base: 'EUR',
        quote: 'RON',
        rateE6,
        asOf,
        createdAt: now,
        updatedAt: now,
      })
    }
    this.audit('update', 'exchange_rate', asOf, `Curs EUR/RON actualizat pentru ${asOf}`)
    this.commit()
  }

  async updateCategory(id: string, nameRo: string, nameEn: string): Promise<ExpenseCategory> {
    const ctx = this.context()
    assertCan(ctx.member, 'manage_org')
    const category = this.category(id)
    category.nameRo = nameRo.trim()
    category.nameEn = nameEn.trim()
    category.updatedAt = nowIso()
    this.commit()
    return category
  }

  async inviteMember(input: { email: string; firstName: string; lastName: string; role: Role; propertyIds: string[] | null }): Promise<{ email: string; temporaryPassword: string | null }> {
    const ctx = this.context()
    assertCan(ctx.member, 'manage_users')
    if (input.role === 'owner') throw new AppError('validation', 'Rolul de proprietar nu poate fi acordat din invitație.')
    const email = normalizeEmail(input.email)
    const now = nowIso()
    let user = this.db.users.find((item) => item.email === email)
    let temporaryPassword: string | null = null
    if (!user) {
      temporaryPassword = `Estate-${Math.random().toString(36).slice(2, 8)}A1`
      const password = await hashPassword(temporaryPassword)
      user = {
        id: createId(),
        email,
        passwordHash: password.hash,
        passwordSalt: password.salt,
        emailVerified: true,
        resetToken: null,
        createdAt: now,
        updatedAt: now,
      }
      this.db.users.push(user)
      this.db.profiles.push({ id: user.id, email, firstName: input.firstName.trim(), lastName: input.lastName.trim(), phone: '', createdAt: now, updatedAt: now })
    }
    if (this.db.members.some((member) => member.organizationId === ctx.organizationId && member.userId === user!.id)) {
      throw new AppError('validation', 'Persoana face deja parte din organizație.')
    }
    this.db.members.push({
      id: createId(),
      organizationId: ctx.organizationId,
      userId: user.id,
      role: input.role,
      propertyIds: input.propertyIds ?? [],
      createdAt: now,
      updatedAt: now,
    })
    if (!this.db.settings.some((item) => item.userId === user.id && item.organizationId === ctx.organizationId)) {
      this.db.settings.push({
        id: createId(),
        userId: user.id,
        organizationId: ctx.organizationId,
        reportingCurrency: 'RON',
        locale: 'ro',
        theme: 'system',
        timezone: 'Europe/Bucharest',
        createdAt: now,
        updatedAt: now,
      })
    }
    const prefTypes = ['upcoming_bill', 'overdue_bill', 'unpaid_rent', 'expiring_lease', 'expiring_insurance', 'scheduled_maintenance', 'warranty_expiration'] as const
    for (const type of prefTypes) {
      if (this.db.notificationPreferences.some((item) => item.userId === user.id && item.organizationId === ctx.organizationId && item.type === type)) continue
      this.db.notificationPreferences.push({
        id: createId(),
        organizationId: ctx.organizationId,
        userId: user.id,
        type,
        enabled: true,
        daysBefore: [7, 3, 1, 0],
        emailEnabled: false,
        createdAt: now,
        updatedAt: now,
      })
    }
    this.audit('invite', 'member', user.id, `Acces acordat pentru ${email}`)
    this.commit()
    return { email, temporaryPassword }
  }

  async updateMember(id: string, patch: { role: Role; propertyIds: string[] | null }): Promise<void> {
    const ctx = this.context()
    assertCan(ctx.member, 'manage_users')
    const member = this.db.members.find((item) => item.id === id && item.organizationId === ctx.organizationId)
    if (!member) throw new AppError('not_found', 'Membrul nu există.')
    if (member.role === 'owner' && patch.role !== 'owner' && this.ownerCount() <= 1) {
      throw new AppError('validation', 'Organizația trebuie să aibă cel puțin un proprietar.')
    }
    member.role = patch.role
    member.propertyIds = patch.role === 'owner' ? null : patch.propertyIds ?? []
    member.updatedAt = nowIso()
    this.commit()
  }

  async removeMember(id: string): Promise<void> {
    const ctx = this.context()
    assertCan(ctx.member, 'manage_users')
    const member = this.db.members.find((item) => item.id === id && item.organizationId === ctx.organizationId)
    if (!member) throw new AppError('not_found', 'Membrul nu există.')
    if (member.role === 'owner' && this.ownerCount() <= 1) throw new AppError('validation', 'Nu poți elimina ultimul proprietar.')
    this.db.members = this.db.members.filter((item) => item.id !== id)
    this.audit('remove', 'member', member.userId, 'Acces retras')
    this.commit()
  }

  async updateNotificationPreference(type: import('@/types/domain.ts').NotificationType, patch: { enabled?: boolean; daysBefore?: number[]; emailEnabled?: boolean }): Promise<void> {
    const ctx = this.context()
    const pref = this.db.notificationPreferences.find((item) => item.userId === ctx.userId && item.organizationId === ctx.organizationId && item.type === type)
    if (!pref) throw new AppError('not_found', 'Preferința nu există.')
    if (patch.enabled != null) pref.enabled = patch.enabled
    if (patch.daysBefore) pref.daysBefore = patch.daysBefore
    if (patch.emailEnabled != null) pref.emailEnabled = patch.emailEnabled
    pref.updatedAt = nowIso()
    this.commit()
  }

  async markNotificationRead(id: string): Promise<void> {
    const ctx = this.context()
    const notification = this.db.notifications.find((item) => item.id === id && item.userId === ctx.userId)
    if (!notification) return
    notification.readAt = nowIso()
    notification.updatedAt = notification.readAt
    this.commit()
  }

  async markAllNotificationsRead(): Promise<void> {
    const ctx = this.context()
    const now = nowIso()
    for (const notification of this.db.notifications) {
      if (notification.userId === ctx.userId && notification.organizationId === ctx.organizationId && !notification.readAt) {
        notification.readAt = now
        notification.updatedAt = now
      }
    }
    this.commit()
  }

  async resetDemo(): Promise<void> {
    this.db = await buildDemoDatabase()
    this.token = null
    this.persist(this.db)
  }

  private openSession(userId: string, organizationId: string): SessionInfo {
    const token = createId()
    this.db.sessions = this.db.sessions.filter((session) => session.userId !== userId).concat({ token, userId, organizationId, createdAt: nowIso() })
    this.token = token
    this.commit()
    return this.sessionInfo()
  }

  private sessionInfo(): SessionInfo {
    const ctx = this.context()
    const org = this.db.organizations.find((item) => item.id === ctx.organizationId)
    return {
      token: this.token ?? '',
      userId: ctx.userId,
      email: ctx.profile.email,
      firstName: ctx.profile.firstName,
      lastName: ctx.profile.lastName,
      organizationId: ctx.organizationId,
      organizationName: org?.name ?? '',
      role: ctx.member.role,
      propertyIds: ctx.member.propertyIds,
      mode: 'demo',
    }
  }

  private context(): { userId: string; organizationId: string; member: OrganizationMember; profile: Profile } {
    const session = this.db.sessions.find((item) => item.token === this.token)
    if (!session) throw new AppError('unauthorized', 'Sesiunea a expirat.')
    const member = this.db.members.find((item) => item.userId === session.userId && item.organizationId === session.organizationId)
    const profile = this.db.profiles.find((item) => item.id === session.userId)
    if (!member || !profile) throw new AppError('unauthorized', 'Sesiunea nu este validă.')
    return { userId: session.userId, organizationId: session.organizationId, member, profile }
  }

  private settings(): UserSettings {
    const ctx = this.context()
    const settings = this.db.settings.find((item) => item.userId === ctx.userId && item.organizationId === ctx.organizationId)
    if (!settings) throw new AppError('not_found', 'Setările nu există.')
    return settings
  }

  private visibleProperties(): Property[] {
    const ctx = this.context()
    return this.db.properties.filter(
      (property) => property.organizationId === ctx.organizationId && can(ctx.member, 'read', property.id),
    )
  }

  private property(id: string): Property {
    const ctx = this.context()
    const property = this.db.properties.find((item) => item.id === id && item.organizationId === ctx.organizationId)
    if (!property || !can(ctx.member, 'read', id)) throw new AppError('not_found', 'Apartamentul nu există.')
    return property
  }

  private ownedProperty(id: string): Property {
    const property = this.property(id)
    assertCan(this.context().member, 'manage_properties', id)
    return property
  }

  private expense(id: string): Expense {
    const ctx = this.context()
    const expense = this.db.expenses.find((item) => item.id === id && item.organizationId === ctx.organizationId && !item.archivedAt)
    if (!expense || !can(ctx.member, 'read', expense.propertyId)) throw new AppError('not_found', 'Cheltuiala nu există.')
    return expense
  }

  private income(id: string): Income {
    const ctx = this.context()
    const income = this.db.incomes.find((item) => item.id === id && item.organizationId === ctx.organizationId && !item.archivedAt)
    if (!income || !can(ctx.member, 'read', income.propertyId)) throw new AppError('not_found', 'Venitul nu există.')
    return income
  }

  private category(id: string): ExpenseCategory {
    const ctx = this.context()
    const category = this.db.categories.find((item) => item.id === id && item.organizationId === ctx.organizationId)
    if (!category) throw new AppError('not_found', 'Categoria nu există.')
    return category
  }

  private ticket(id: string): MaintenanceTicket {
    const ctx = this.context()
    const ticket = this.db.tickets.find((item) => item.id === id && item.organizationId === ctx.organizationId)
    if (!ticket || !can(ctx.member, 'read', ticket.propertyId)) throw new AppError('not_found', 'Intervenția nu există.')
    return ticket
  }

  private document(id: string): import('@/types/domain.ts').DocumentRecord {
    const ctx = this.context()
    const document = this.db.documents.find((item) => item.id === id && item.organizationId === ctx.organizationId)
    if (!document) throw new AppError('not_found', 'Documentul nu există.')
    return document
  }

  private nextCode(): string {
    const ctx = this.context()
    const numbers = this.db.properties
      .filter((property) => property.organizationId === ctx.organizationId)
      .map((property) => Number(property.code.replace(/\D/g, '')))
      .filter((value) => Number.isFinite(value))
    const next = Math.max(0, ...numbers, 0) + 1
    return `AP-${String(next).padStart(2, '0')}`
  }

  private ownerCount(): number {
    const ctx = this.context()
    return this.db.members.filter((member) => member.organizationId === ctx.organizationId && member.role === 'owner').length
  }

  private hasPayment(expenseId: string): boolean {
    return this.db.expensePayments.some((payment) => payment.expenseId === expenseId && payment.amountMinor > 0)
  }

  private blankExpense(input: ExpenseInput, classification: Expense['classification'], now: string): Expense {
    const ctx = this.context()
    return {
      id: createId(),
      organizationId: ctx.organizationId,
      propertyId: input.propertyId,
      categoryId: input.categoryId,
      recurringRuleId: null,
      occurrenceDate: null,
      detached: false,
      title: input.title.trim() || this.category(input.categoryId).nameRo,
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
      statusOverride: input.estimated ? 'estimated' : null,
      maintenanceTicketId: input.maintenanceTicketId ?? null,
      attachmentDocumentId: null,
      archivedAt: null,
      createdAt: now,
      updatedAt: now,
    }
  }

  private applyExpense(expense: Expense, input: ExpenseInput, classification: Expense['classification']): void {
    Object.assign(expense, {
      propertyId: input.propertyId,
      categoryId: input.categoryId,
      title: input.title.trim() || expense.title,
      amountMinor: input.amountMinor,
      currency: input.currency,
      dueDate: input.dueDate,
      invoiceDate: input.invoiceDate,
      provider: input.provider,
      invoiceNumber: input.invoiceNumber,
      description: input.description,
      notes: input.notes,
      responsibility: input.responsibility,
      ownerShareBps: input.ownerShareBps,
      classification,
      statusOverride: input.estimated ? 'estimated' : expense.statusOverride === 'estimated' ? null : expense.statusOverride,
    })
  }

  private blankRuleFromExpense(expense: Expense, input: ExpenseInput): RecurringRule {
    const day = parseIso(expense.dueDate).day
    return {
      id: createId(),
      organizationId: expense.organizationId,
      propertyId: expense.propertyId,
      categoryId: expense.categoryId,
      target: 'expense',
      incomeType: null,
      title: expense.title,
      estimatedAmountMinor: expense.amountMinor,
      currency: expense.currency,
      frequency: input.frequency,
      interval: Math.max(1, input.interval),
      intervalUnit: input.intervalUnit,
      startDate: expense.dueDate,
      endDate: null,
      dayOfMonth: input.intervalUnit === 'month' || input.frequency !== 'weekly' ? day : null,
      responsibility: expense.responsibility,
      ownerShareBps: expense.ownerShareBps,
      classification: expense.classification,
      provider: expense.provider,
      active: true,
      skippedDates: [],
      createdAt: expense.updatedAt,
      updatedAt: expense.updatedAt,
    }
  }

  private blankIncomeRule(income: Income, input: IncomeInput): RecurringRule {
    return {
      id: createId(),
      organizationId: income.organizationId,
      propertyId: income.propertyId,
      categoryId: null,
      target: 'income',
      incomeType: income.type,
      title: income.title,
      estimatedAmountMinor: income.amountMinor,
      currency: income.currency,
      frequency: input.frequency,
      interval: Math.max(1, input.interval),
      intervalUnit: input.intervalUnit,
      startDate: income.dueDate,
      endDate: null,
      dayOfMonth: parseIso(income.dueDate).day,
      responsibility: 'owner',
      ownerShareBps: 10_000,
      classification: 'operating',
      provider: '',
      active: true,
      skippedDates: [],
      createdAt: income.createdAt,
      updatedAt: income.updatedAt,
    }
  }

  private splitRule(rule: RecurringRule, expense: Expense, input: ExpenseInput): void {
    const occurrence = expense.occurrenceDate ?? expense.dueDate
    rule.endDate = addDays(occurrence, -1)
    rule.updatedAt = nowIso()
    const replacement = this.blankRuleFromExpense(expense, input)
    replacement.startDate = input.dueDate
    replacement.estimatedAmountMinor = input.amountMinor
    this.db.recurringRules.push(replacement)
    this.applyExpense(expense, input, input.classification ?? expense.classification)
    expense.recurringRuleId = replacement.id
    expense.occurrenceDate = input.dueDate
    expense.detached = false
    for (const item of this.db.expenses) {
      if (item.recurringRuleId !== rule.id || item.id === expense.id || item.archivedAt || item.detached) continue
      if ((item.occurrenceDate ?? item.dueDate) < occurrence) continue
      if (this.hasPayment(item.id)) continue
      item.archivedAt = rule.updatedAt
    }
  }

  private rewriteSeries(rule: RecurringRule, input: ExpenseInput): void {
    rule.title = input.title.trim() || rule.title
    rule.estimatedAmountMinor = input.amountMinor
    rule.currency = input.currency
    rule.categoryId = input.categoryId
    rule.responsibility = input.responsibility
    rule.ownerShareBps = input.ownerShareBps
    rule.classification = input.classification ?? rule.classification
    rule.provider = input.provider
    rule.frequency = input.frequency
    rule.interval = Math.max(1, input.interval)
    rule.intervalUnit = input.intervalUnit
    rule.dayOfMonth = parseIso(input.dueDate).day
    rule.updatedAt = nowIso()
    for (const item of this.db.expenses) {
      if (item.recurringRuleId !== rule.id || item.archivedAt || item.detached || this.hasPayment(item.id)) continue
      item.title = rule.title
      item.amountMinor = input.amountMinor
      item.currency = input.currency
      item.categoryId = input.categoryId
      item.responsibility = input.responsibility
      item.ownerShareBps = input.ownerShareBps
      item.classification = rule.classification
      item.provider = input.provider
      item.updatedAt = rule.updatedAt
    }
  }

  private materializeExpense(rule: RecurringRule, date: string): void {
    if (!rule.categoryId) return
    const now = nowIso()
    this.db.expenses.push({
      id: createId(),
      organizationId: rule.organizationId,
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
    })
  }

  private materializeIncome(rule: RecurringRule, date: string, _today: string): void {
    const now = nowIso()
    this.db.incomes.push({
      id: createId(),
      organizationId: rule.organizationId,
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
    })
  }

  private syncNotifications(): void {
    const ctx = this.context()
    const today = bucharestToday()
    const allowed = new Set(this.visibleProperties().map((property) => property.id))
    const planned = planNotifications({
      today,
      userId: ctx.userId,
      properties: this.visibleProperties(),
      expenses: this.db.expenses.filter((item) => item.organizationId === ctx.organizationId && allowed.has(item.propertyId)),
      expensePayments: this.db.expensePayments,
      incomes: this.db.incomes.filter((item) => item.organizationId === ctx.organizationId && allowed.has(item.propertyId)),
      incomePayments: this.db.incomePayments,
      leases: this.db.leases.filter((item) => allowed.has(item.propertyId)),
      tickets: this.db.tickets.filter((item) => allowed.has(item.propertyId)),
      documents: this.db.documents.filter((item) => item.organizationId === ctx.organizationId),
      inventory: this.db.inventory.filter((item) => allowed.has(item.propertyId)),
      preferences: this.db.notificationPreferences.filter((item) => item.userId === ctx.userId && item.organizationId === ctx.organizationId),
    })
    const next = mergeNotifications(this.db.notifications, planned, ctx.organizationId, ctx.userId, createId, nowIso())
    if (JSON.stringify(next) !== JSON.stringify(this.db.notifications)) {
      this.db.notifications = next
      this.commit()
    }
  }

  private async storeMedia(id: string, file: FilePayload): Promise<{ source: MediaSource; href: string }> {
    if (idbAvailable()) {
      const key = `media:${id}`
      const buffer = file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) as ArrayBuffer
      await putMedia(key, new Blob([buffer], { type: file.mimeType }))
      return { source: 'idb', href: `idb:${key}` }
    }
    return { source: 'inline', href: bytesToDataUrl(file.bytes, file.mimeType) }
  }

  private audit(action: string, entityType: string, entityId: string, summary: string): void {
    const ctx = this.context()
    const now = nowIso()
    this.db.auditLogs.unshift({
      id: createId(),
      organizationId: ctx.organizationId,
      actorId: ctx.userId,
      action,
      entityType,
      entityId,
      summary,
      createdAt: now,
      updatedAt: now,
    })
  }

  private commit(): void {
    this.persist(this.db)
  }
}

export async function createMemoryRepository(): Promise<DemoRepository> {
  return new DemoRepository(await buildDemoDatabase(), () => undefined)
}

export async function openDemoRepository(): Promise<DemoRepository> {
  const loaded = loadDatabase()
  if (loaded === 'corrupt') {
    throw new AppError('corrupt_demo', 'Datele locale de demonstrație sunt deteriorate. Resetează modul demonstrație.')
  }
  if (loaded) return new DemoRepository(loaded, saveDatabase)
  const fresh = await buildDemoDatabase()
  saveDatabase(fresh)
  return new DemoRepository(fresh, saveDatabase)
}
