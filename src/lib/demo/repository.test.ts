import { beforeEach, describe, expect, it } from 'vitest'
import { monthBounds } from '@/lib/dates.ts'
import { summarize } from '@/lib/finance.ts'
import { createMemoryRepository } from '@/lib/demo/repository.ts'
import { DEMO_EMAIL, DEMO_PASSWORD, demoRateE6 } from '@/lib/demo/seed.ts'
import type { EstateRepository } from '@/lib/data/types.ts'

describe('demo repository', () => {
  let repo: EstateRepository

  beforeEach(async () => {
    repo = await createMemoryRepository()
    await repo.signIn(DEMO_EMAIL, DEMO_PASSWORD)
  })

  it('calculates December 2026 from the seeded records', async () => {
    const bounds = monthBounds(2026, 12)
    const workspace = await repo.getWorkspace(bounds)
    const propertyIds = workspace.properties.map((property) => property.id)
    const report = summarize({
      expenses: workspace.expenses,
      expensePayments: workspace.expensePayments,
      incomes: workspace.incomes,
      incomePayments: workspace.incomePayments,
      rates: workspace.exchangeRates,
      from: bounds.from,
      to: bounds.to,
      propertyIds,
      reporting: 'RON',
      today: '2026-12-15',
    })
    const rent = workspace.incomes.filter((income) => income.type === 'rent' && income.dueDate >= bounds.from && income.dueDate <= bounds.to)
    expect(rent.length).toBe(7)
    expect(report.incomeMinor).toBeGreaterThan(0)
    expect(report.expenseMinor).toBeGreaterThan(0)
    expect(report.noiMinor).toBe(report.incomeMinor - report.expenseMinor)
    expect(report.missingRate).toBe(false)
    expect(demoRateE6(2026, 12)).toBeGreaterThan(0)
    const eurRent = rent.find((income) => income.currency === 'EUR')
    expect(eurRent).toBeTruthy()
    expect(report.depositIncomeMinor).toBe(0)
    expect(report.taxMinor).toBe(0)
    expect(report.capexMinor).toBe(0)
  })

  it('isolates a newly registered organization', async () => {
    await repo.signOut()
    await repo.signUp({
      email: 'nou@estateos.demo',
      password: 'ParolaNoua1',
      firstName: 'Nou',
      lastName: 'User',
      organizationName: 'Alt portofoliu',
    })
    const workspace = await repo.getWorkspace(monthBounds(2026, 12))
    expect(workspace.properties).toHaveLength(0)
    expect(workspace.expenses).toHaveLength(0)
  })

  it('prevents duplicate recurring occurrences and duplicate maintenance expenses', async () => {
    const first = await repo.getWorkspace({ from: '2027-01-01', to: '2027-03-31' })
    const generated = first.expenses.filter((expense) => expense.dueDate.startsWith('2027-'))
    expect(generated.length).toBeGreaterThan(0)
    expect(generated.every((expense) => expense.statusOverride === 'estimated')).toBe(true)
    const second = await repo.getWorkspace({ from: '2027-01-01', to: '2027-03-31' })
    expect(second.expenses.filter((expense) => expense.dueDate.startsWith('2027-'))).toHaveLength(generated.length)

    const ticket = first.tickets.find((item) => item.status === 'new')
    expect(ticket).toBeTruthy()
    await repo.completeTicket(ticket!.id, { finalCostMinor: 40_000, createExpense: true, capex: false, paidAt: '2026-12-15' })
    await expect(
      repo.completeTicket(ticket!.id, { finalCostMinor: 40_000, createExpense: true, capex: false, paidAt: '2026-12-15' }),
    ).rejects.toMatchObject({ code: 'duplicate' })
  })

  it('records a partial payment and blocks a viewer from writing', async () => {
    const workspace = await repo.getWorkspace(monthBounds(2026, 12))
    const open = workspace.expenses.find((expense) => expense.dueDate === '2026-12-12' && expense.currency === 'RON')
    expect(open).toBeTruthy()
    await repo.addExpensePayment(open!.id, 1_000, '2026-12-15', 'Avans')
    const invited = await repo.inviteMember({
      email: 'viewer@estateos.demo',
      firstName: 'Vera',
      lastName: 'Ionescu',
      role: 'viewer',
      propertyIds: null,
    })
    expect(invited.temporaryPassword).toBeTruthy()
    await repo.signOut()
    await repo.signIn('viewer@estateos.demo', invited.temporaryPassword!)
    const visible = await repo.getWorkspace(monthBounds(2026, 12))
    expect(visible.properties.length).toBe(0)
    await expect(
      repo.saveExpense({
        propertyId: open!.propertyId,
        categoryId: open!.categoryId,
        title: 'Interzis',
        amountMinor: 100,
        currency: 'RON',
        dueDate: '2026-12-20',
        invoiceDate: null,
        provider: '',
        invoiceNumber: '',
        description: '',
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
      }),
    ).rejects.toMatchObject({ code: 'forbidden' })
  })
})
