import { daysBetween } from '@/lib/dates.ts'
import { expenseStatus, incomeStatus } from '@/lib/status.ts'
import type {
  AppNotification,
  DocumentRecord,
  Expense,
  ExpensePayment,
  Income,
  IncomePayment,
  InventoryItem,
  Lease,
  MaintenanceTicket,
  NotificationPreference,
  NotificationType,
  Property,
} from '@/types/domain.ts'

export interface PlannedNotification {
  type: NotificationType
  title: string
  body: string
  href: string
  entityId: string
  dedupeKey: string
  meta: Record<string, string>
}

function allowed(prefs: NotificationPreference[], type: NotificationType, days: number): boolean {
  const pref = prefs.find((item) => item.type === type)
  if (!pref || !pref.enabled) return false
  return pref.daysBefore.includes(days)
}

export function planNotifications(input: {
  today: string
  userId: string
  properties: Property[]
  expenses: Expense[]
  expensePayments: ExpensePayment[]
  incomes: Income[]
  incomePayments: IncomePayment[]
  leases: Lease[]
  tickets: MaintenanceTicket[]
  documents: DocumentRecord[]
  inventory: InventoryItem[]
  preferences: NotificationPreference[]
}): PlannedNotification[] {
  const names = new Map(input.properties.map((property) => [property.id, property.code]))
  const planned: PlannedNotification[] = []

  for (const expense of input.expenses) {
    if (expense.archivedAt) continue
    const status = expenseStatus(expense, input.expensePayments, input.today)
    const code = names.get(expense.propertyId) ?? ''
    if (status.status === 'overdue') {
      const pref = input.preferences.find((item) => item.type === 'overdue_bill')
      if (pref?.enabled) {
        planned.push({
          type: 'overdue_bill',
          title: 'Factură restantă',
          body: `${expense.title} · ${code}`,
          href: `/app/calendar?event=expense:${expense.id}&date=${expense.dueDate}`,
          entityId: expense.id,
          dedupeKey: `overdue_bill:${expense.id}`,
          meta: { propertyCode: code, title: expense.title, date: expense.dueDate },
        })
      }
      continue
    }
    if (status.remainingMinor <= 0) continue
    const days = daysBetween(input.today, expense.dueDate)
    if (allowed(input.preferences, 'upcoming_bill', days)) {
      planned.push({
        type: 'upcoming_bill',
        title: 'Factură apropiată',
        body: `${expense.title} · ${code}`,
        href: `/app/calendar?event=expense:${expense.id}&date=${expense.dueDate}`,
        entityId: expense.id,
        dedupeKey: `upcoming_bill:${expense.id}:${expense.dueDate}`,
        meta: { propertyCode: code, title: expense.title, date: expense.dueDate, days: String(days) },
      })
    }
  }

  for (const income of input.incomes) {
    if (income.archivedAt || income.type !== 'rent') continue
    const status = incomeStatus(income, input.incomePayments, input.today)
    if (status.remainingMinor <= 0 || status.status === 'cancelled') continue
    const code = names.get(income.propertyId) ?? ''
    if (status.status === 'overdue' || income.dueDate <= input.today) {
      const pref = input.preferences.find((item) => item.type === 'unpaid_rent')
      if (pref?.enabled && (status.status === 'overdue' || income.dueDate === input.today)) {
        planned.push({
          type: 'unpaid_rent',
          title: 'Chirie neîncasată',
          body: `${income.title} · ${code}`,
          href: `/app/finances?income=${income.id}`,
          entityId: income.id,
          dedupeKey: `unpaid_rent:${income.id}`,
          meta: { propertyCode: code, title: income.title, date: income.dueDate },
        })
      }
    }
  }

  const dated: Array<{ type: NotificationType; date: string; entityId: string; href: string; title: string; body: string; meta: Record<string, string> }> = []
  for (const lease of input.leases) {
    if (lease.status === 'draft') continue
    dated.push({
      type: 'expiring_lease',
      date: lease.endDate,
      entityId: lease.id,
      href: `/app/properties/${lease.propertyId}?tab=tenant`,
      title: 'Contract aproape de expirare',
      body: names.get(lease.propertyId) ?? '',
      meta: { propertyCode: names.get(lease.propertyId) ?? '', date: lease.endDate },
    })
  }
  for (const document of input.documents) {
    if (document.archivedAt || document.category !== 'insurance' || !document.expiresAt) continue
    dated.push({
      type: 'expiring_insurance',
      date: document.expiresAt,
      entityId: document.id,
      href: '/app/documents?category=insurance',
      title: 'Asigurare aproape de expirare',
      body: document.name,
      meta: { title: document.name, date: document.expiresAt, propertyCode: document.propertyId ? names.get(document.propertyId) ?? '' : '' },
    })
  }
  for (const ticket of input.tickets) {
    if (!ticket.scheduledDate || ticket.status === 'completed' || ticket.status === 'cancelled') continue
    dated.push({
      type: 'scheduled_maintenance',
      date: ticket.scheduledDate,
      entityId: ticket.id,
      href: `/app/maintenance?ticket=${ticket.id}`,
      title: 'Intervenție programată',
      body: ticket.title,
      meta: { title: ticket.title, date: ticket.scheduledDate, propertyCode: names.get(ticket.propertyId) ?? '' },
    })
  }
  for (const item of input.inventory) {
    if (!item.warrantyExpires) continue
    dated.push({
      type: 'warranty_expiration',
      date: item.warrantyExpires,
      entityId: item.id,
      href: `/app/properties/${item.propertyId}?tab=inventory`,
      title: 'Garanție aproape de expirare',
      body: item.name,
      meta: { title: item.name, date: item.warrantyExpires, propertyCode: names.get(item.propertyId) ?? '' },
    })
  }

  for (const item of dated) {
    const days = daysBetween(input.today, item.date)
    if (!allowed(input.preferences, item.type, days)) continue
    planned.push({
      type: item.type,
      title: item.title,
      body: item.body,
      href: item.href,
      entityId: item.entityId,
      dedupeKey: `${item.type}:${item.entityId}:${item.date}`,
      meta: { ...item.meta, days: String(days) },
    })
  }

  return planned
}

export function mergeNotifications(
  existing: AppNotification[],
  planned: PlannedNotification[],
  organizationId: string,
  userId: string,
  createId: () => string,
  now: string,
): AppNotification[] {
  const keys = new Set(planned.map((item) => item.dedupeKey))
  const kept = existing.filter(
    (item) => item.userId !== userId || item.organizationId !== organizationId || item.readAt != null || keys.has(item.dedupeKey),
  )
  for (const item of planned) {
    if (kept.some((notification) => notification.userId === userId && notification.dedupeKey === item.dedupeKey)) continue
    kept.push({
      id: createId(),
      organizationId,
      userId,
      type: item.type,
      title: item.title,
      body: item.body,
      href: item.href,
      entityId: item.entityId,
      dedupeKey: item.dedupeKey,
      meta: item.meta,
      readAt: null,
      createdAt: now,
      updatedAt: now,
    })
  }
  return kept
}
