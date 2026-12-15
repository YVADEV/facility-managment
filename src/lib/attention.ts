import { daysBetween } from '@/lib/dates.ts'
import { expenseStatus, incomeStatus } from '@/lib/status.ts'
import type {
  DocumentRecord,
  Expense,
  ExpensePayment,
  Income,
  IncomePayment,
  InventoryItem,
  Lease,
  MaintenanceTicket,
  Property,
} from '@/types/domain.ts'

export type AttentionKind = 'overdue_bill' | 'unpaid_rent' | 'expiring_lease' | 'maintenance' | 'expiring_insurance' | 'expiring_warranty'

export interface AttentionItem {
  id: string
  kind: AttentionKind
  count: number
  propertyId: string | null
  href: string
  severity: 'warning' | 'danger'
}

export function attentionItems(input: {
  today: string
  properties: Property[]
  expenses: Expense[]
  expensePayments: ExpensePayment[]
  incomes: Income[]
  incomePayments: IncomePayment[]
  leases: Lease[]
  tickets: MaintenanceTicket[]
  documents: DocumentRecord[]
  inventory: InventoryItem[]
}): AttentionItem[] {
  const propertyIds = new Set(input.properties.filter((property) => !property.archivedAt).map((property) => property.id))
  const items: AttentionItem[] = []

  const overdueBills = input.expenses.filter((expense) => {
    if (expense.archivedAt || !propertyIds.has(expense.propertyId)) return false
    return expenseStatus(expense, input.expensePayments, input.today).status === 'overdue'
  })
  if (overdueBills.length) {
    items.push({
      id: 'overdue-bills',
      kind: 'overdue_bill',
      count: overdueBills.length,
      propertyId: overdueBills.length === 1 ? overdueBills[0]!.propertyId : null,
      href: '/app/calendar?status=overdue',
      severity: 'danger',
    })
  }

  const unpaidRent = input.incomes.filter((income) => {
    if (income.archivedAt || income.type !== 'rent' || !propertyIds.has(income.propertyId)) return false
    const status = incomeStatus(income, input.incomePayments, input.today)
    return status.status === 'overdue' || (status.status === 'due' && income.dueDate <= input.today && status.remainingMinor > 0)
  })
  if (unpaidRent.length) {
    items.push({
      id: 'unpaid-rent',
      kind: 'unpaid_rent',
      count: unpaidRent.length,
      propertyId: unpaidRent.length === 1 ? unpaidRent[0]!.propertyId : null,
      href: '/app/finances?tab=income&status=open',
      severity: 'danger',
    })
  }

  for (const lease of input.leases) {
    if (lease.status === 'draft' || !propertyIds.has(lease.propertyId)) continue
    const days = daysBetween(input.today, lease.endDate)
    if (days >= 0 && days <= 60) {
      items.push({
        id: `lease-${lease.id}`,
        kind: 'expiring_lease',
        count: 1,
        propertyId: lease.propertyId,
        href: `/app/properties/${lease.propertyId}?tab=tenant`,
        severity: days <= 14 ? 'danger' : 'warning',
      })
    }
  }

  for (const ticket of input.tickets) {
    if (!propertyIds.has(ticket.propertyId)) continue
    const open = ticket.status === 'new' || ticket.status === 'scheduled' || ticket.status === 'in_progress'
    if (!open) continue
    const urgent = ticket.priority === 'urgent' || ticket.priority === 'high'
    const soon = ticket.scheduledDate != null && daysBetween(input.today, ticket.scheduledDate) <= 7 && daysBetween(input.today, ticket.scheduledDate) >= -1
    if (!urgent && !soon) continue
    items.push({
      id: `ticket-${ticket.id}`,
      kind: 'maintenance',
      count: 1,
      propertyId: ticket.propertyId,
      href: `/app/maintenance?ticket=${ticket.id}`,
      severity: ticket.priority === 'urgent' ? 'danger' : 'warning',
    })
  }

  for (const document of input.documents) {
    if (document.archivedAt || document.category !== 'insurance' || !document.expiresAt) continue
    if (document.propertyId && !propertyIds.has(document.propertyId)) continue
    const days = daysBetween(input.today, document.expiresAt)
    if (days >= 0 && days <= 60) {
      items.push({
        id: `insurance-${document.id}`,
        kind: 'expiring_insurance',
        count: 1,
        propertyId: document.propertyId,
        href: '/app/documents?category=insurance',
        severity: days <= 14 ? 'danger' : 'warning',
      })
    }
  }

  for (const item of input.inventory) {
    if (!item.warrantyExpires || !propertyIds.has(item.propertyId)) continue
    const days = daysBetween(input.today, item.warrantyExpires)
    if (days >= 0 && days <= 60) {
      items.push({
        id: `warranty-${item.id}`,
        kind: 'expiring_warranty',
        count: 1,
        propertyId: item.propertyId,
        href: `/app/properties/${item.propertyId}?tab=inventory`,
        severity: 'warning',
      })
    }
  }

  return items
}
