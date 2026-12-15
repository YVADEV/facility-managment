import { addDays, addMonthsClamp, clampDate, parseIso } from '@/lib/dates.ts'
import type { Expense, Income, RecurringRule } from '@/types/domain.ts'

export function occurrenceDates(rule: Pick<RecurringRule, 'frequency' | 'interval' | 'intervalUnit' | 'startDate' | 'endDate' | 'dayOfMonth' | 'skippedDates'>, from: string, to: string): string[] {
  if (rule.startDate > to) return []
  const windowFrom = rule.startDate > from ? rule.startDate : from
  const windowTo = rule.endDate && rule.endDate < to ? rule.endDate : to
  if (windowFrom > windowTo) return []

  const dates: string[] = []
  const day = rule.dayOfMonth ?? parseIso(rule.startDate).day
  const step = Math.max(1, rule.interval)

  if (rule.frequency === 'weekly' || (rule.frequency === 'custom' && rule.intervalUnit === 'week')) {
    const intervalDays = 7 * (rule.frequency === 'weekly' ? step : step)
    let cursor = rule.startDate
    if (cursor < windowFrom) {
      const { daysBetween } = gap(cursor, windowFrom)
      const jumps = Math.floor(daysBetween / intervalDays)
      cursor = addDays(cursor, jumps * intervalDays)
      if (cursor < windowFrom) cursor = addDays(cursor, intervalDays)
    }
    while (cursor <= windowTo) {
      if (cursor >= windowFrom && !rule.skippedDates.includes(cursor)) dates.push(cursor)
      cursor = addDays(cursor, intervalDays)
    }
    return dates
  }

  if (rule.frequency === 'custom' && rule.intervalUnit === 'day') {
    let cursor = rule.startDate
    if (cursor < windowFrom) {
      const span = gap(cursor, windowFrom).daysBetween
      const jumps = Math.floor(span / step)
      cursor = addDays(cursor, jumps * step)
      if (cursor < windowFrom) cursor = addDays(cursor, step)
    }
    while (cursor <= windowTo) {
      if (cursor >= windowFrom && !rule.skippedDates.includes(cursor)) dates.push(cursor)
      cursor = addDays(cursor, step)
    }
    return dates
  }

  const monthStep =
    rule.frequency === 'monthly' ? step
    : rule.frequency === 'quarterly' ? 3 * step
    : rule.frequency === 'semiannual' ? 6 * step
    : rule.frequency === 'yearly' ? 12 * step
    : step

  const start = parseIso(rule.startDate)
  let index = 0
  while (index < 240) {
    const shiftedYear = start.year
    const shiftedMonth = start.month
    const date = index === 0
      ? clampDate(shiftedYear, shiftedMonth, day)
      : addMonthsClamp(clampDate(start.year, start.month, 1), index * monthStep, day)
    if (date > windowTo) break
    if (date >= rule.startDate && date >= windowFrom && date <= windowTo && !rule.skippedDates.includes(date)) {
      dates.push(date)
    }
    index += 1
  }
  return dates
}

function gap(from: string, to: string): { daysBetween: number } {
  const a = parseIso(from)
  const b = parseIso(to)
  const ua = Date.UTC(a.year, a.month - 1, a.day)
  const ub = Date.UTC(b.year, b.month - 1, b.day)
  return { daysBetween: Math.round((ub - ua) / 86_400_000) }
}

export function hasExpenseOccurrence(expenses: Expense[], ruleId: string, date: string): boolean {
  return expenses.some(
    (expense) =>
      expense.recurringRuleId === ruleId &&
      expense.occurrenceDate === date &&
      expense.archivedAt == null,
  )
}

export function hasIncomeOccurrence(incomes: Income[], ruleId: string, date: string): boolean {
  return incomes.some(
    (income) => income.recurringRuleId === ruleId && income.occurrenceDate === date && income.archivedAt == null,
  )
}

export function missingOccurrenceDates(
  rule: RecurringRule,
  from: string,
  to: string,
  expenses: Expense[],
  incomes: Income[],
): string[] {
  return occurrenceDates(rule, from, to).filter((date) =>
    rule.target === 'expense' ? !hasExpenseOccurrence(expenses, rule.id, date) : !hasIncomeOccurrence(incomes, rule.id, date),
  )
}
