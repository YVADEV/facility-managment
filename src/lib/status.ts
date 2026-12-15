import type { Expense, ExpensePayment, ExpenseStatus, Income, IncomePayment } from '@/types/domain.ts'

export interface ResolvedStatus {
  status: ExpenseStatus
  paidMinor: number
  remainingMinor: number
  partial: boolean
}

function resolve(
  amountMinor: number,
  dueDate: string,
  statusOverride: 'cancelled' | 'estimated' | null,
  paidMinor: number,
  today: string,
): ResolvedStatus {
  if (statusOverride === 'cancelled') {
    return { status: 'cancelled', paidMinor, remainingMinor: Math.max(amountMinor - paidMinor, 0), partial: false }
  }
  const remainingMinor = Math.max(amountMinor - paidMinor, 0)
  if (remainingMinor <= 0 && amountMinor >= 0) {
    return { status: 'paid', paidMinor, remainingMinor: 0, partial: false }
  }
  const partial = paidMinor > 0
  if (dueDate < today) return { status: 'overdue', paidMinor, remainingMinor, partial }
  if (partial) return { status: 'partial', paidMinor, remainingMinor, partial: true }
  if (statusOverride === 'estimated') return { status: 'estimated', paidMinor, remainingMinor, partial: false }
  return { status: 'due', paidMinor, remainingMinor, partial: false }
}

export function paidMinorOf(payments: { amountMinor: number }[]): number {
  return payments.reduce((sum, payment) => sum + payment.amountMinor, 0)
}

export function expenseStatus(expense: Expense, payments: ExpensePayment[], today: string): ResolvedStatus {
  const paidMinor = paidMinorOf(payments.filter((payment) => payment.expenseId === expense.id))
  return resolve(expense.amountMinor, expense.dueDate, expense.statusOverride, paidMinor, today)
}

export function incomeStatus(income: Income, payments: IncomePayment[], today: string): ResolvedStatus {
  const paidMinor = paidMinorOf(payments.filter((payment) => payment.incomeId === income.id))
  return resolve(income.amountMinor, income.dueDate, income.statusOverride, paidMinor, today)
}

export function ownerPortionMinor(expense: Pick<Expense, 'amountMinor' | 'responsibility' | 'ownerShareBps'>): number {
  if (expense.responsibility === 'tenant' || expense.responsibility === 'reimbursable') return 0
  if (expense.responsibility === 'split') {
    const bps = Math.min(10_000, Math.max(0, expense.ownerShareBps))
    return Math.round((expense.amountMinor * bps) / 10_000)
  }
  return expense.amountMinor
}

export function ownerRemainingMinor(expense: Expense, payments: ExpensePayment[], today: string): number {
  const portion = ownerPortionMinor(expense)
  if (expense.amountMinor <= 0) return 0
  const { remainingMinor, status } = expenseStatus(expense, payments, today)
  if (status === 'cancelled' || status === 'paid') return 0
  return Math.round((remainingMinor * portion) / expense.amountMinor)
}
