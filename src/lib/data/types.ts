import type {
  AppNotification,
  AuditLog,
  Contractor,
  ExchangeRate,
  Currency,
  DocumentCategory,
  DocumentRecord,
  Expense,
  ExpenseCategory,
  ExpenseClassification,
  ExpensePayment,
  ExpenseResponsibility,
  Income,
  IncomePayment,
  IncomeType,
  IntervalUnit,
  InventoryCategory,
  InventoryCondition,
  InventoryItem,
  Lease,
  MaintenanceAttachment,
  MaintenanceStatus,
  MaintenanceTicket,
  MediaSource,
  MeterReading,
  NotificationPreference,
  NotificationType,
  OccupancyStatus,
  OrganizationMember,
  Priority,
  Profile,
  Property,
  PropertyImage,
  RecurrenceFrequency,
  RecurringRule,
  Role,
  Tenant,
  UserSettings,
  UtilityAccount,
  UtilityType,
} from '@/types/domain.ts'

export interface SessionInfo {
  token: string
  userId: string
  email: string
  firstName: string
  lastName: string
  organizationId: string
  organizationName: string
  role: Role
  propertyIds: string[] | null
  mode: 'demo' | 'supabase'
}

export interface SignUpInput {
  email: string
  password: string
  firstName: string
  lastName: string
  organizationName: string
}

export interface PasswordResetResult {
  status: 'demo' | 'sent' | 'unknown'
  token?: string
}

export interface WorkspaceQuery {
  from: string
  to: string
}

export interface Workspace {
  properties: Property[]
  images: PropertyImage[]
  tenants: Tenant[]
  leases: Lease[]
  utilityAccounts: UtilityAccount[]
  meterReadings: MeterReading[]
  categories: ExpenseCategory[]
  expenses: Expense[]
  expensePayments: ExpensePayment[]
  incomes: Income[]
  incomePayments: IncomePayment[]
  recurringRules: RecurringRule[]
  contractors: Contractor[]
  tickets: MaintenanceTicket[]
  maintenanceAttachments: MaintenanceAttachment[]
  inventory: InventoryItem[]
  documents: DocumentRecord[]
  notifications: AppNotification[]
  notificationPreferences: NotificationPreference[]
  exchangeRates: ExchangeRate[]
  auditLogs: AuditLog[]
  settings: UserSettings
  members: OrganizationMember[]
  profiles: Profile[]
}

export interface FilePayload {
  name: string
  mimeType: string
  bytes: Uint8Array
}

export interface PropertyInput {
  name: string
  addressLine: string
  city: string
  postalCode: string
  country: string
  areaSqm: number
  rooms: number
  floor: number | null
  occupancyStatus: OccupancyStatus
  monthlyRentMinor: number
  rentCurrency: Currency
  estimatedValueMinor: number | null
  valueCurrency: Currency | null
  notes: string
  code?: string
}

export interface ExpenseInput {
  id?: string
  propertyId: string
  categoryId: string
  title: string
  amountMinor: number
  currency: Currency
  dueDate: string
  invoiceDate: string | null
  provider: string
  invoiceNumber: string
  description: string
  notes: string
  responsibility: ExpenseResponsibility
  ownerShareBps: number
  classification?: ExpenseClassification
  estimated: boolean
  recurring: boolean
  frequency: RecurrenceFrequency
  interval: number
  intervalUnit: IntervalUnit
  scope: 'one' | 'future' | 'series'
  confirmDuplicate: boolean
  maintenanceTicketId?: string | null
}

export interface IncomeInput {
  id?: string
  propertyId: string
  type: IncomeType
  title: string
  amountMinor: number
  currency: Currency
  dueDate: string
  notes: string
  leaseId?: string | null
  recurring: boolean
  frequency: RecurrenceFrequency
  interval: number
  intervalUnit: IntervalUnit
}

export interface TenantLeaseInput {
  tenantId?: string
  leaseId?: string
  propertyId: string
  fullName: string
  phone: string
  email: string
  notes: string
  startDate: string
  endDate: string
  monthlyRentMinor: number
  currency: Currency
  depositMinor: number
  paymentDueDay: number
}

export interface UtilityInput {
  id?: string
  propertyId: string
  type: UtilityType
  provider: string
  customerNumber: string
  contractNumber: string
  billingFrequency: RecurrenceFrequency
  estimatedMonthlyMinor: number
  currency: Currency
  nextDueDate: string
  paymentResponsibility: ExpenseResponsibility
  ownerShareBps: number
  active: boolean
}

export interface TicketInput {
  id?: string
  propertyId: string
  title: string
  category: string
  description: string
  priority: Priority
  status: MaintenanceStatus
  contractorId: string | null
  scheduledDate: string | null
  estimatedCostMinor: number | null
  currency: Currency
}

export interface InventoryInput {
  id?: string
  propertyId: string
  name: string
  category: InventoryCategory
  serialNumber: string
  purchaseDate: string | null
  purchasePriceMinor: number | null
  currency: Currency | null
  warrantyExpires: string | null
  condition: InventoryCondition
  notes: string
}

export interface DocumentInput {
  id?: string
  name: string
  category: DocumentCategory
  propertyId: string | null
  tenantId: string | null
  leaseId: string | null
  expenseId: string | null
  maintenanceTicketId: string | null
  inventoryItemId: string | null
  expiresAt: string | null
  file?: FilePayload
}

export type EditScope = 'one' | 'future' | 'series'

export interface EstateRepository {
  readonly mode: 'demo' | 'supabase'
  restore(token: string | null): Promise<SessionInfo | null>
  signIn(email: string, password: string): Promise<SessionInfo>
  signUp(input: SignUpInput): Promise<SessionInfo>
  signOut(): Promise<void>
  requestPasswordReset(email: string): Promise<PasswordResetResult>
  resetPassword(input: { email: string; token: string; password: string }): Promise<void>
  changePassword(currentPassword: string, nextPassword: string): Promise<void>
  getWorkspace(query: WorkspaceQuery): Promise<Workspace>
  ensureRecurring(from: string, to: string): Promise<number>
  saveProperty(id: string | null, input: PropertyInput): Promise<Property>
  archiveProperty(id: string): Promise<void>
  restoreProperty(id: string): Promise<void>
  addPropertyImage(propertyId: string, file: FilePayload): Promise<PropertyImage>
  saveExpense(input: ExpenseInput): Promise<Expense>
  deleteExpense(id: string, scope: EditScope): Promise<void>
  duplicateExpense(id: string): Promise<Expense>
  markExpensePaid(id: string, paidAt?: string): Promise<void>
  addExpensePayment(id: string, amountMinor: number, paidAt: string, note?: string): Promise<void>
  convertEstimate(id: string, patch: { amountMinor: number; invoiceNumber: string; invoiceDate: string | null; provider: string }): Promise<Expense>
  saveIncome(input: IncomeInput): Promise<Income>
  markIncomeReceived(id: string, paidAt?: string): Promise<void>
  deleteIncome(id: string): Promise<void>
  saveTenantLease(input: TenantLeaseInput): Promise<{ tenant: Tenant; lease: Lease }>
  saveUtility(input: UtilityInput): Promise<UtilityAccount>
  deleteUtility(id: string): Promise<void>
  addMeterReading(utilityAccountId: string, readingDate: string, value: number, unit: string): Promise<MeterReading>
  saveContractor(input: { id?: string; name: string; phone: string; email: string; specialty: string }): Promise<Contractor>
  saveTicket(input: TicketInput): Promise<MaintenanceTicket>
  completeTicket(id: string, input: { finalCostMinor: number; createExpense: boolean; capex: boolean; paidAt: string }): Promise<MaintenanceTicket>
  addTicketPhoto(ticketId: string, kind: MaintenanceAttachment['kind'], file: FilePayload): Promise<MaintenanceAttachment>
  saveInventory(input: InventoryInput, photo?: FilePayload): Promise<InventoryItem>
  deleteInventory(id: string): Promise<void>
  saveDocument(input: DocumentInput): Promise<DocumentRecord>
  archiveDocument(id: string): Promise<void>
  deleteDocument(id: string): Promise<void>
  resolveMedia(source: MediaSource, href: string): Promise<string>
  updateProfile(input: { firstName: string; lastName: string; phone: string }): Promise<Profile>
  updateOrganization(name: string): Promise<void>
  updateSettings(patch: Partial<Pick<UserSettings, 'reportingCurrency' | 'locale' | 'theme' | 'timezone'>>): Promise<UserSettings>
  saveExchangeRate(asOf: string, rateE6: number): Promise<void>
  updateCategory(id: string, nameRo: string, nameEn: string): Promise<ExpenseCategory>
  inviteMember(input: { email: string; firstName: string; lastName: string; role: Role; propertyIds: string[] | null }): Promise<{ email: string; temporaryPassword: string | null }>
  updateMember(id: string, patch: { role: Role; propertyIds: string[] | null }): Promise<void>
  removeMember(id: string): Promise<void>
  updateNotificationPreference(type: NotificationType, patch: { enabled?: boolean; daysBefore?: number[]; emailEnabled?: boolean }): Promise<void>
  markNotificationRead(id: string): Promise<void>
  markAllNotificationsRead(): Promise<void>
  resetDemo(): Promise<void>
}
