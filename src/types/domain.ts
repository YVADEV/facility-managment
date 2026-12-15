export type Currency = 'RON' | 'EUR'
export type Locale = 'ro' | 'en'
export type Theme = 'light' | 'dark' | 'system'
export type Role = 'owner' | 'manager' | 'viewer'

export type OccupancyStatus = 'rented' | 'vacant' | 'renovation' | 'personal' | 'unavailable'
export type ExpenseResponsibility = 'owner' | 'tenant' | 'reimbursable' | 'split'
export type ExpenseClassification = 'operating' | 'tax' | 'capex' | 'deposit' | 'financing'
export type ExpenseStatus = 'estimated' | 'due' | 'partial' | 'paid' | 'overdue' | 'cancelled'
export type IncomeType = 'rent' | 'reimbursement' | 'other' | 'deposit'
export type RecurrenceFrequency = 'weekly' | 'monthly' | 'quarterly' | 'semiannual' | 'yearly' | 'custom'
export type IntervalUnit = 'day' | 'week' | 'month'
export type UtilityType = 'gas' | 'electricity' | 'water' | 'internet' | 'maintenance_fee' | 'waste' | 'other'
export type MaintenanceStatus = 'new' | 'scheduled' | 'in_progress' | 'completed' | 'cancelled'
export type Priority = 'low' | 'normal' | 'high' | 'urgent'
export type InventoryCondition = 'new' | 'good' | 'fair' | 'poor'
export type InventoryCategory = 'furniture' | 'appliance' | 'equipment'
export type DocumentCategory =
  | 'contracts'
  | 'invoices'
  | 'insurance'
  | 'property_deeds'
  | 'warranties'
  | 'tenant_docs'
  | 'other'
export type NotificationType =
  | 'upcoming_bill'
  | 'overdue_bill'
  | 'unpaid_rent'
  | 'expiring_lease'
  | 'expiring_insurance'
  | 'scheduled_maintenance'
  | 'warranty_expiration'
export type LeaseStatus = 'draft' | 'active' | 'ended'
export type MediaSource = 'inline' | 'idb' | 'storage'

export interface Profile {
  id: string
  email: string
  firstName: string
  lastName: string
  phone: string
  createdAt: string
  updatedAt: string
}

export interface Organization {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface OrganizationMember {
  id: string
  organizationId: string
  userId: string
  role: Role
  /** Null means every property. Only owners should use null. */
  propertyIds: string[] | null
  createdAt: string
  updatedAt: string
}

export interface Property {
  id: string
  organizationId: string
  code: string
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
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface PropertyImage {
  id: string
  organizationId: string
  propertyId: string
  source: MediaSource
  href: string
  caption: string
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface Tenant {
  id: string
  organizationId: string
  propertyId: string
  fullName: string
  phone: string
  email: string
  notes: string
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface Lease {
  id: string
  organizationId: string
  propertyId: string
  tenantId: string
  startDate: string
  endDate: string
  monthlyRentMinor: number
  currency: Currency
  depositMinor: number
  paymentDueDay: number
  status: LeaseStatus
  createdAt: string
  updatedAt: string
}

export interface UtilityAccount {
  id: string
  organizationId: string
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
  createdAt: string
  updatedAt: string
}

export interface MeterReading {
  id: string
  organizationId: string
  utilityAccountId: string
  readingDate: string
  value: number
  unit: string
  createdAt: string
  updatedAt: string
}

export interface ExpenseCategory {
  id: string
  organizationId: string
  key: string
  nameRo: string
  nameEn: string
  color: string
  icon: string
  classification: ExpenseClassification
  createdAt: string
  updatedAt: string
}

export interface RecurringRule {
  id: string
  organizationId: string
  propertyId: string
  categoryId: string | null
  target: 'expense' | 'income'
  incomeType: IncomeType | null
  title: string
  estimatedAmountMinor: number
  currency: Currency
  frequency: RecurrenceFrequency
  interval: number
  intervalUnit: IntervalUnit
  startDate: string
  endDate: string | null
  dayOfMonth: number | null
  responsibility: ExpenseResponsibility
  ownerShareBps: number
  classification: ExpenseClassification
  provider: string
  active: boolean
  skippedDates: string[]
  createdAt: string
  updatedAt: string
}

export interface Expense {
  id: string
  organizationId: string
  propertyId: string
  categoryId: string
  recurringRuleId: string | null
  occurrenceDate: string | null
  detached: boolean
  title: string
  amountMinor: number
  currency: Currency
  invoiceDate: string | null
  dueDate: string
  provider: string
  invoiceNumber: string
  description: string
  notes: string
  responsibility: ExpenseResponsibility
  ownerShareBps: number
  classification: ExpenseClassification
  /** Only `cancelled` and `estimated` are stored. Payment status is derived. */
  statusOverride: 'cancelled' | 'estimated' | null
  maintenanceTicketId: string | null
  attachmentDocumentId: string | null
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface ExpensePayment {
  id: string
  organizationId: string
  expenseId: string
  amountMinor: number
  currency: Currency
  paidAt: string
  note: string
  createdAt: string
  updatedAt: string
}

export interface Income {
  id: string
  organizationId: string
  propertyId: string
  leaseId: string | null
  type: IncomeType
  recurringRuleId: string | null
  occurrenceDate: string | null
  title: string
  amountMinor: number
  currency: Currency
  dueDate: string
  statusOverride: 'cancelled' | 'estimated' | null
  notes: string
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface IncomePayment {
  id: string
  organizationId: string
  incomeId: string
  amountMinor: number
  currency: Currency
  paidAt: string
  note: string
  createdAt: string
  updatedAt: string
}

export interface Contractor {
  id: string
  organizationId: string
  name: string
  phone: string
  email: string
  specialty: string
  createdAt: string
  updatedAt: string
}

export interface MaintenanceTicket {
  id: string
  organizationId: string
  propertyId: string
  title: string
  category: string
  description: string
  priority: Priority
  status: MaintenanceStatus
  contractorId: string | null
  scheduledDate: string | null
  estimatedCostMinor: number | null
  finalCostMinor: number | null
  currency: Currency
  linkedExpenseId: string | null
  createdAt: string
  updatedAt: string
}

export interface MaintenanceAttachment {
  id: string
  organizationId: string
  ticketId: string
  kind: 'before' | 'after' | 'invoice'
  source: MediaSource
  href: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface InventoryItem {
  id: string
  organizationId: string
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
  photoSource: MediaSource | null
  photoHref: string
  createdAt: string
  updatedAt: string
}

export interface DocumentRecord {
  id: string
  organizationId: string
  name: string
  category: DocumentCategory
  mimeType: string
  size: number
  source: MediaSource
  href: string
  propertyId: string | null
  tenantId: string | null
  leaseId: string | null
  expenseId: string | null
  maintenanceTicketId: string | null
  inventoryItemId: string | null
  expiresAt: string | null
  archivedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface AppNotification {
  id: string
  organizationId: string
  userId: string
  type: NotificationType
  title: string
  body: string
  href: string
  entityId: string
  dedupeKey: string
  meta: Record<string, string>
  readAt: string | null
  createdAt: string
  updatedAt: string
}

export interface NotificationPreference {
  id: string
  organizationId: string
  userId: string
  type: NotificationType
  enabled: boolean
  daysBefore: number[]
  emailEnabled: boolean
  createdAt: string
  updatedAt: string
}

/** RON per 1 EUR, scaled by 1_000_000 so money math stays in integers. */
export interface ExchangeRate {
  id: string
  organizationId: string
  base: 'EUR'
  quote: 'RON'
  rateE6: number
  asOf: string
  createdAt: string
  updatedAt: string
}

export interface AuditLog {
  id: string
  organizationId: string
  actorId: string
  action: string
  entityType: string
  entityId: string
  summary: string
  createdAt: string
  updatedAt: string
}

export interface UserSettings {
  id: string
  userId: string
  organizationId: string
  reportingCurrency: Currency
  locale: Locale
  theme: Theme
  timezone: string
  createdAt: string
  updatedAt: string
}

export interface DemoUser {
  id: string
  email: string
  passwordHash: string
  passwordSalt: string
  emailVerified: boolean
  resetToken: string | null
  createdAt: string
  updatedAt: string
}

export interface DemoSession {
  token: string
  userId: string
  organizationId: string
  createdAt: string
}

export interface Database {
  schemaVersion: 1
  users: DemoUser[]
  sessions: DemoSession[]
  profiles: Profile[]
  organizations: Organization[]
  members: OrganizationMember[]
  properties: Property[]
  images: PropertyImage[]
  tenants: Tenant[]
  leases: Lease[]
  utilityAccounts: UtilityAccount[]
  meterReadings: MeterReading[]
  categories: ExpenseCategory[]
  recurringRules: RecurringRule[]
  expenses: Expense[]
  expensePayments: ExpensePayment[]
  incomes: Income[]
  incomePayments: IncomePayment[]
  contractors: Contractor[]
  tickets: MaintenanceTicket[]
  maintenanceAttachments: MaintenanceAttachment[]
  inventory: InventoryItem[]
  documents: DocumentRecord[]
  notifications: AppNotification[]
  notificationPreferences: NotificationPreference[]
  exchangeRates: ExchangeRate[]
  auditLogs: AuditLog[]
  settings: UserSettings[]
}
