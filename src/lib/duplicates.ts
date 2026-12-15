import type { Expense } from '@/types/domain.ts'

export function findDuplicateInvoice(
  expenses: Expense[],
  candidate: { id?: string; propertyId: string; invoiceNumber: string; provider: string },
): Expense | null {
  const invoiceNumber = candidate.invoiceNumber.trim().toLowerCase()
  if (!invoiceNumber) return null
  const provider = candidate.provider.trim().toLowerCase()
  return (
    expenses.find(
      (expense) =>
        expense.archivedAt == null &&
        expense.statusOverride !== 'cancelled' &&
        expense.id !== candidate.id &&
        expense.propertyId === candidate.propertyId &&
        expense.invoiceNumber.trim().toLowerCase() === invoiceNumber &&
        expense.provider.trim().toLowerCase() === provider,
    ) ?? null
  )
}
