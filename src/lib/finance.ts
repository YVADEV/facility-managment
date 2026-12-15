import { monthBounds, monthsEndingAt, parseIso } from '@/lib/dates.ts'
import { convertWithRates } from '@/lib/money.ts'
import { expenseStatus, incomeStatus, ownerPortionMinor, ownerRemainingMinor } from '@/lib/status.ts'
import type {
  Currency,
  ExchangeRate,
  Expense,
  ExpensePayment,
  Income,
  IncomePayment,
  Lease,
  Property,
} from '@/types/domain.ts'

export interface ReportInput {
  expenses: Expense[]
  expensePayments: ExpensePayment[]
  incomes: Income[]
  incomePayments: IncomePayment[]
  rates: ExchangeRate[]
  from: string
  to: string
  propertyIds: string[] | null
  reporting: Currency
  today: string
}

export interface MoneyReport {
  currency: Currency
  incomeMinor: number
  expenseMinor: number
  noiMinor: number
  outstandingIncomeMinor: number
  outstandingExpenseMinor: number
  financingMinor: number
  taxMinor: number
  capexMinor: number
  depositIncomeMinor: number
  passThroughMinor: number
  cashFlowAfterFinancingMinor: number
  grossRentalIncomeMinor: number
  missingRate: boolean
  includesEstimates: boolean
}

function scoped(propertyId: string, propertyIds: string[] | null): boolean {
  return propertyIds == null || propertyIds.includes(propertyId)
}

function inPeriod(date: string, from: string, to: string): boolean {
  return date >= from && date <= to
}

export function summarize(input: ReportInput): MoneyReport {
  let missingRate = false
  let includesEstimates = false
  const take = (current: number, amount: number | null): number => {
    if (amount == null) {
      missingRate = true
      return current
    }
    return current + amount
  }

  let grossRental = 0
  let otherIncome = 0
  let depositIncome = 0
  let outstandingIncome = 0

  for (const income of input.incomes) {
    if (income.archivedAt || !scoped(income.propertyId, input.propertyIds)) continue
    if (!inPeriod(income.dueDate, input.from, input.to)) continue
    const status = incomeStatus(income, input.incomePayments, input.today)
    if (status.status === 'cancelled') continue
    const converted = convertWithRates(income.amountMinor, income.currency, input.reporting, input.rates, income.dueDate)
    if (income.type === 'deposit') {
      depositIncome = take(depositIncome, converted)
      continue
    }
    if (income.type === 'reimbursement') continue
    if (income.type === 'rent') grossRental = take(grossRental, converted)
    else otherIncome = take(otherIncome, converted)
    outstandingIncome = take(
      outstandingIncome,
      convertWithRates(status.remainingMinor, income.currency, input.reporting, input.rates, income.dueDate),
    )
  }

  let operating = 0
  let financing = 0
  let tax = 0
  let capex = 0
  let passThrough = 0
  let outstandingExpense = 0

  for (const expense of input.expenses) {
    if (expense.archivedAt || !scoped(expense.propertyId, input.propertyIds)) continue
    if (!inPeriod(expense.dueDate, input.from, input.to)) continue
    const status = expenseStatus(expense, input.expensePayments, input.today)
    if (status.status === 'cancelled') continue
    if (expense.statusOverride === 'estimated') includesEstimates = true
    const portion = ownerPortionMinor(expense)
    const pass = expense.amountMinor - portion
    if (pass > 0) {
      passThrough = take(passThrough, convertWithRates(pass, expense.currency, input.reporting, input.rates, expense.dueDate))
    }
    const convertedPortion = convertWithRates(portion, expense.currency, input.reporting, input.rates, expense.dueDate)
    if (expense.classification === 'operating') operating = take(operating, convertedPortion)
    else if (expense.classification === 'financing') financing = take(financing, convertedPortion)
    else if (expense.classification === 'tax') tax = take(tax, convertedPortion)
    else if (expense.classification === 'capex') capex = take(capex, convertedPortion)

    if (expense.classification === 'operating' && portion > 0) {
      outstandingExpense = take(
        outstandingExpense,
        convertWithRates(ownerRemainingMinor(expense, input.expensePayments, input.today), expense.currency, input.reporting, input.rates, expense.dueDate),
      )
    }
  }

  const incomeMinor = grossRental + otherIncome
  const noiMinor = incomeMinor - operating
  return {
    currency: input.reporting,
    incomeMinor,
    expenseMinor: operating,
    noiMinor,
    outstandingIncomeMinor: outstandingIncome,
    outstandingExpenseMinor: outstandingExpense,
    financingMinor: financing,
    taxMinor: tax,
    capexMinor: capex,
    depositIncomeMinor: depositIncome,
    passThroughMinor: passThrough,
    cashFlowAfterFinancingMinor: noiMinor - financing,
    grossRentalIncomeMinor: grossRental,
    missingRate,
    includesEstimates,
  }
}

export interface MonthPoint {
  year: number
  month: number
  key: string
  incomeMinor: number | null
  expenseMinor: number | null
}

export function monthlySeries(input: Omit<ReportInput, 'from' | 'to'>, months: { year: number; month: number }[]): MonthPoint[] {
  return months.map((month) => {
    const bounds = monthBounds(month.year, month.month)
    const report = summarize({ ...input, from: bounds.from, to: bounds.to })
    return {
      year: month.year,
      month: month.month,
      key: bounds.from.slice(0, 7),
      incomeMinor: report.missingRate ? null : report.incomeMinor,
      expenseMinor: report.missingRate ? null : report.expenseMinor,
    }
  })
}

export function seriesEnding(input: Omit<ReportInput, 'from' | 'to'>, year: number, month: number, count: number): MonthPoint[] {
  return monthlySeries(input, monthsEndingAt(year, month, count))
}

export interface CategorySlice {
  categoryId: string
  amountMinor: number
}

export function expenseCategoryTotals(input: ReportInput): CategorySlice[] {
  const totals = new Map<string, number>()
  let blocked = false
  for (const expense of input.expenses) {
    if (expense.archivedAt || expense.classification !== 'operating') continue
    if (!scoped(expense.propertyId, input.propertyIds)) continue
    if (!inPeriod(expense.dueDate, input.from, input.to)) continue
    const status = expenseStatus(expense, input.expensePayments, input.today)
    if (status.status === 'cancelled') continue
    const portion = ownerPortionMinor(expense)
    if (portion <= 0) continue
    const converted = convertWithRates(portion, expense.currency, input.reporting, input.rates, expense.dueDate)
    if (converted == null) {
      blocked = true
      continue
    }
    totals.set(expense.categoryId, (totals.get(expense.categoryId) ?? 0) + converted)
  }
  if (blocked) return []
  return [...totals.entries()]
    .map(([categoryId, amountMinor]) => ({ categoryId, amountMinor }))
    .sort((a, b) => b.amountMinor - a.amountMinor)
}

export interface PropertyResult {
  propertyId: string
  incomeMinor: number
  expenseMinor: number
  noiMinor: number
}

export function propertyProfitability(input: ReportInput, properties: Property[]): PropertyResult[] {
  return properties
    .filter((property) => !property.archivedAt && scoped(property.id, input.propertyIds))
    .map((property) => {
      const report = summarize({ ...input, propertyIds: [property.id] })
      return {
        propertyId: property.id,
        incomeMinor: report.incomeMinor,
        expenseMinor: report.expenseMinor,
        noiMinor: report.noiMinor,
      }
    })
    .sort((a, b) => b.noiMinor - a.noiMinor)
}

export function occupancy(properties: Property[], leases: Lease[], from: string, to: string, propertyIds: string[] | null): { rented: number; total: number } {
  const active = properties.filter((property) => !property.archivedAt && scoped(property.id, propertyIds))
  const rented = active.filter((property) =>
    leases.some(
      (lease) =>
        lease.propertyId === property.id &&
        lease.status !== 'draft' &&
        lease.startDate <= to &&
        lease.endDate >= from,
    ),
  ).length
  return { rented, total: active.length }
}

export function periodMonthCount(from: string, to: string): number {
  const start = parseIso(from)
  const end = parseIso(to)
  return (end.year - start.year) * 12 + (end.month - start.month) + 1
}

export function annualRentalYield(
  noiMinor: number,
  months: number,
  properties: Property[],
  rates: ExchangeRate[],
  reporting: Currency,
  asOf: string,
): number | null {
  if (months <= 0 || properties.length === 0) return null
  let value = 0
  for (const property of properties) {
    if (property.archivedAt) continue
    if (property.estimatedValueMinor == null || property.valueCurrency == null) return null
    const converted = convertWithRates(property.estimatedValueMinor, property.valueCurrency, reporting, rates, asOf)
    if (converted == null) return null
    value += converted
  }
  if (value <= 0) return null
  const annualized = (noiMinor * 12) / months
  return annualized / value
}

export function costMetrics(expenseMinor: number, properties: Property[]): { perPropertyMinor: number | null; perSqmMinor: number | null } {
  const active = properties.filter((property) => !property.archivedAt)
  const area = active.reduce((sum, property) => sum + property.areaSqm, 0)
  return {
    perPropertyMinor: active.length ? Math.round(expenseMinor / active.length) : null,
    perSqmMinor: area > 0 ? Math.round(expenseMinor / area) : null,
  }
}

export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null
  return (current - previous) / previous
}
