import { describe, expect, it } from 'vitest'
import { missingOccurrenceDates, occurrenceDates } from '@/lib/recurring.ts'
import type { Expense, RecurringRule } from '@/types/domain.ts'

function rule(overrides: Partial<RecurringRule> = {}): RecurringRule {
  return {
    id: 'rule-1',
    organizationId: 'org',
    propertyId: 'property',
    categoryId: 'cat',
    target: 'expense',
    incomeType: null,
    title: 'Gaz',
    estimatedAmountMinor: 18_000,
    currency: 'RON',
    frequency: 'monthly',
    interval: 1,
    intervalUnit: 'month',
    startDate: '2026-01-31',
    endDate: null,
    dayOfMonth: 31,
    responsibility: 'owner',
    ownerShareBps: 10_000,
    classification: 'operating',
    provider: 'E.ON',
    active: true,
    skippedDates: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('recurring dates', () => {
  it('moves month-end bills to the last valid day', () => {
    expect(occurrenceDates(rule(), '2026-01-01', '2026-04-30')).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ])
    expect(occurrenceDates(rule({ startDate: '2024-01-31' }), '2024-02-01', '2024-02-29')).toEqual(['2024-02-29'])
  })

  it('does not emit an occurrence that already exists or was skipped', () => {
    const current = rule({ skippedDates: ['2026-03-31'] })
    const existing = [{ recurringRuleId: 'rule-1', occurrenceDate: '2026-01-31', archivedAt: null } as Expense]
    expect(missingOccurrenceDates(current, '2026-01-01', '2026-03-31', existing, [])).toEqual(['2026-02-28'])
  })

  it('steps weekly rules without duplicating the start date', () => {
    const dates = occurrenceDates(
      rule({ frequency: 'weekly', intervalUnit: 'week', startDate: '2026-12-01', dayOfMonth: null }),
      '2026-12-01',
      '2026-12-22',
    )
    expect(dates).toEqual(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22'])
  })
})
