import { describe, expect, it } from 'vitest'
import { annualRentalYield, occupancy, percentChange, summarize } from '@/lib/finance.ts'
import { expenseStatus } from '@/lib/status.ts'
import { matchesSelection } from '@/lib/filters.ts'
import type { ExchangeRate, Expense, ExpensePayment, Income, Lease, Property } from '@/types/domain.ts'

const rates: ExchangeRate[] = [
  {
    id: 'rate',
    organizationId: 'org',
    base: 'EUR',
    quote: 'RON',
    rateE6: 4_972_000,
    asOf: '2026-12-01',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
]

function expense(overrides: Partial<Expense>): Expense {
  return {
    id: overrides.id ?? 'exp',
    organizationId: 'org',
    propertyId: 'p1',
    categoryId: 'cat',
    recurringRuleId: null,
    occurrenceDate: null,
    detached: false,
    title: 'Factură',
    amountMinor: 10_000,
    currency: 'RON',
    invoiceDate: '2026-12-01',
    dueDate: '2026-12-10',
    provider: '',
    invoiceNumber: '',
    description: '',
    notes: '',
    responsibility: 'owner',
    ownerShareBps: 10_000,
    classification: 'operating',
    statusOverride: null,
    maintenanceTicketId: null,
    attachmentDocumentId: null,
    archivedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  }
}

function income(overrides: Partial<Income>): Income {
  return {
    id: overrides.id ?? 'inc',
    organizationId: 'org',
    propertyId: 'p1',
    leaseId: null,
    type: 'rent',
    recurringRuleId: null,
    occurrenceDate: null,
    title: 'Chirie',
    amountMinor: 50_000,
    currency: 'RON',
    dueDate: '2026-12-05',
    statusOverride: null,
    notes: '',
    archivedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  }
}

const property = (overrides: Partial<Property> = {}): Property => ({
  id: 'p1',
  organizationId: 'org',
  code: 'AP-01',
  name: 'Apartament 01',
  addressLine: 'Strada',
  city: 'Cluj-Napoca',
  postalCode: '400000',
  country: 'România',
  areaSqm: 50,
  rooms: 2,
  floor: 1,
  occupancyStatus: 'rented',
  monthlyRentMinor: 50_000,
  rentCurrency: 'RON',
  estimatedValueMinor: 1_000_000,
  valueCurrency: 'RON',
  notes: '',
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
})

describe('financial calculations', () => {
  const base = {
    expenses: [] as Expense[],
    expensePayments: [] as ExpensePayment[],
    incomes: [] as Income[],
    incomePayments: [],
    rates,
    from: '2026-12-01',
    to: '2026-12-31',
    propertyIds: null,
    reporting: 'RON' as const,
    today: '2026-12-15',
  }

  it('keeps deposits, taxes, capex, financing and pass-through utilities out of NOI', () => {
    const report = summarize({
      ...base,
      incomes: [
        income({ id: 'rent', amountMinor: 100_000 }),
        income({ id: 'deposit', type: 'deposit', amountMinor: 100_000 }),
        income({ id: 'reimburse', type: 'reimbursement', amountMinor: 9_000 }),
      ],
      expenses: [
        expense({ id: 'op', amountMinor: 20_000 }),
        expense({ id: 'tax', classification: 'tax', amountMinor: 45_000 }),
        expense({ id: 'capex', classification: 'capex', amountMinor: 250_000 }),
        expense({ id: 'loan', classification: 'financing', amountMinor: 15_000 }),
        expense({ id: 'tenant', responsibility: 'tenant', amountMinor: 6_000 }),
        expense({ id: 'reimb', responsibility: 'reimbursable', amountMinor: 9_000 }),
        expense({ id: 'split', responsibility: 'split', ownerShareBps: 5_000, amountMinor: 4_000 }),
      ],
    })
    expect(report.grossRentalIncomeMinor).toBe(100_000)
    expect(report.expenseMinor).toBe(22_000)
    expect(report.noiMinor).toBe(78_000)
    expect(report.financingMinor).toBe(15_000)
    expect(report.taxMinor).toBe(45_000)
    expect(report.capexMinor).toBe(250_000)
    expect(report.depositIncomeMinor).toBe(100_000)
    expect(report.passThroughMinor).toBe(17_000)
    expect(report.cashFlowAfterFinancingMinor).toBe(63_000)
    expect(report.noiMinor).not.toBe(report.cashFlowAfterFinancingMinor - report.taxMinor)
  })

  it('converts EUR rent with the rate on the due date and does not add it raw', () => {
    const report = summarize({
      ...base,
      incomes: [income({ amountMinor: 55_000, currency: 'EUR' })],
    })
    expect(report.incomeMinor).toBe(273_460)
    const missing = summarize({
      ...base,
      rates: [],
      incomes: [income({ amountMinor: 55_000, currency: 'EUR' }), income({ id: 'ron', amountMinor: 10_000 })],
    })
    expect(missing.missingRate).toBe(true)
    expect(missing.incomeMinor).toBe(10_000)
  })

  it('derives partial and overdue status from payments and the due date', () => {
    const bill = expense({ amountMinor: 10_000, dueDate: '2026-12-10' })
    const half: ExpensePayment = {
      id: 'pay',
      organizationId: 'org',
      expenseId: bill.id,
      amountMinor: 4_000,
      currency: 'RON',
      paidAt: '2026-12-10',
      note: '',
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    }
    expect(expenseStatus(bill, [half], '2026-12-15').status).toBe('overdue')
    expect(expenseStatus(bill, [half], '2026-12-15').partial).toBe(true)
    expect(expenseStatus(bill, [half], '2026-12-10').status).toBe('partial')
    expect(expenseStatus(bill, [{ ...half, amountMinor: 10_000 }], '2026-12-20').status).toBe('paid')
    expect(expenseStatus({ ...bill, statusOverride: 'estimated', dueDate: '2026-12-20' }, [], '2026-12-15').status).toBe('estimated')
  })

  it('filters properties and computes occupancy and yield from the selection', () => {
    expect(matchesSelection('a', { mode: 'all' })).toBe(true)
    expect(matchesSelection('a', { mode: 'some', ids: [] })).toBe(true)
    expect(matchesSelection('a', { mode: 'some', ids: ['b'] })).toBe(false)
    const leases: Lease[] = [
      {
        id: 'l',
        organizationId: 'org',
        propertyId: 'p1',
        tenantId: 't',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        monthlyRentMinor: 50_000,
        currency: 'RON',
        depositMinor: 50_000,
        paymentDueDay: 5,
        status: 'active',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ]
    const properties = [property(), property({ id: 'p2', code: 'AP-02', occupancyStatus: 'vacant' })]
    expect(occupancy(properties, leases, '2026-12-01', '2026-12-31', null)).toEqual({ rented: 1, total: 2 })
    expect(occupancy(properties, leases, '2026-12-01', '2026-12-31', ['p2'])).toEqual({ rented: 0, total: 1 })
    const yieldRatio = annualRentalYield(78_000, 1, [property()], rates, 'RON', '2026-12-15')
    expect(yieldRatio).toBeCloseTo((78_000 * 12) / 1_000_000)
    expect(annualRentalYield(78_000, 1, [property({ estimatedValueMinor: null })], rates, 'RON', '2026-12-15')).toBeNull()
    expect(percentChange(110, 100)).toBeCloseTo(0.1)
    expect(percentChange(10, 0)).toBeNull()
  })
})
