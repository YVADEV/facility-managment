import { hashPassword } from '@/lib/auth/password.ts'
import { CATEGORY_TEMPLATES } from '@/lib/categories.ts'
import { clampDate, isoDate } from '@/lib/dates.ts'
import { stableId } from '@/lib/ids.ts'
import type {
  Database,
  Expense,
  ExpenseCategory,
  ExpenseResponsibility,
  Income,
  Lease,
  OccupancyStatus,
  Property,
  RecurringRule,
  UtilityType,
} from '@/types/domain.ts'

export const DEMO_EMAIL = 'ana.pop@estateos.demo'
export const DEMO_PASSWORD = 'ParolaDemo123'
export const DEMO_USER_ID = stableId(1)
export const DEMO_ORG_ID = stableId(2)

const AT = '2026-01-02T08:00:00.000Z'

export function demoRateE6(year: number, month: number): number {
  const wobble = ((year * 12 + month) * 17) % 11
  return 4_968_000 + wobble * 1_000
}

interface UtilitySeed {
  type: UtilityType
  provider: string
  baseMinor: number
  dueDay: number
  responsibility?: ExpenseResponsibility
  ownerShareBps?: number
}

interface PropertySeed {
  code: string
  name: string
  address: string
  postalCode: string
  area: number
  rooms: number
  floor: number
  status: OccupancyStatus
  rentMinor: number
  rentCurrency: 'RON' | 'EUR'
  dueDay: number
  valueMinor: number
  valueCurrency: 'RON' | 'EUR'
  utilities: UtilitySeed[]
  tenant?: { name: string; phone: string; email: string }
  leaseEnd?: string
}

const CATALOG: PropertySeed[] = [
  property('AP-01', 'Apartament 01', 'Str. Memorandumului 12, ap. 4', '400114', 52, 2, 2, 'rented', 230_000, 'RON', 5, 42_000_000, 'RON', fullUtilities({ water: 'reimbursable' }), 'Andrei Moldovan', '0722 100 001', 'andrei.moldovan@exemplu.ro'),
  property('AP-02', 'Apartament 02', 'Str. Horea 28, ap. 7', '400038', 68, 3, 3, 'rented', 280_000, 'RON', 10, 51_000_000, 'RON', fullUtilities({ internet: 'tenant' }), 'Ioana Rus', '0733 100 002', 'ioana.rus@exemplu.ro'),
  property('AP-03', 'Apartament 03', 'Calea Florești 45, ap. 12', '400397', 42, 2, 4, 'vacant', 190_000, 'RON', 1, 31_000_000, 'RON', [
    util('maintenance_fee', 'Asociația Memorand', 12_000, 3),
    util('waste', 'Supercom', 3_500, 27),
  ]),
  property('AP-04', 'Apartament 04', 'Str. Observatorului 88, ap. 3', '400366', 75, 3, 1, 'rented', 55_000, 'EUR', 3, 12_500_000, 'EUR', fullUtilities(), 'Mihai Popescu', '0744 100 004', 'mihai.popescu@exemplu.ro'),
  property('AP-05', 'Apartament 05', 'Str. Republicii 15, ap. 9', '400015', 38, 1, 2, 'rented', 180_000, 'RON', 15, 26_000_000, 'RON', fullUtilities({ waste: 'split' }), 'Elena Nagy', '0755 100 005', 'elena.nagy@exemplu.ro', '2027-02-01'),
  property('AP-06', 'Apartament 06', 'Bd. 21 Decembrie 1989 nr. 102, ap. 21', '400124', 90, 4, 6, 'personal', 0, 'RON', 1, 78_000_000, 'RON', fullUtilities()),
  property('AP-07', 'Apartament 07', 'Str. Clinicilor 6, ap. 2', '400006', 55, 2, 1, 'renovation', 0, 'RON', 1, 30_000_000, 'RON', [util('maintenance_fee', 'Asociația Clinicilor', 11_000, 3)]),
  property('AP-08', 'Apartament 08', 'Str. Fabricii 14, ap. 5', '400632', 48, 2, 2, 'rented', 210_000, 'RON', 20, 34_000_000, 'RON', fullUtilities(), 'Radu Stan', '0766 100 008', 'radu.stan@exemplu.ro'),
  property('AP-09', 'Apartament 09', 'Str. Traian 33, ap. 11', '400391', 61, 3, 4, 'rented', 48_000, 'EUR', 8, 11_000_000, 'EUR', fullUtilities(), 'Cristina Mureșan', '0777 100 009', 'cristina.muresan@exemplu.ro'),
  property('AP-10', 'Apartament 10', 'Str. Avram Iancu 19, ap. 6', '400083', 44, 2, 2, 'rented', 195_000, 'RON', 12, 30_000_000, 'RON', fullUtilities(), 'Vlad Toma', '0788 100 010', 'vlad.toma@exemplu.ro', '2026-12-22'),
  property('AP-11', 'Apartament 11', 'Str. Ploiești 7, ap. 1', '400157', 36, 1, 0, 'unavailable', 0, 'RON', 1, 22_000_000, 'RON', []),
]

function property(
  code: string,
  name: string,
  address: string,
  postalCode: string,
  area: number,
  rooms: number,
  floor: number,
  status: OccupancyStatus,
  rentMinor: number,
  rentCurrency: 'RON' | 'EUR',
  dueDay: number,
  valueMinor: number,
  valueCurrency: 'RON' | 'EUR',
  utilities: UtilitySeed[],
  tenantName?: string,
  phone?: string,
  email?: string,
  leaseEnd?: string,
): PropertySeed {
  return {
    code,
    name,
    address,
    postalCode,
    area,
    rooms,
    floor,
    status,
    rentMinor,
    rentCurrency,
    dueDay,
    valueMinor,
    valueCurrency,
    utilities,
    tenant: tenantName && phone && email ? { name: tenantName, phone, email } : undefined,
    leaseEnd,
  }
}

function util(
  type: UtilityType,
  provider: string,
  baseMinor: number,
  dueDay: number,
  responsibility?: ExpenseResponsibility,
): UtilitySeed {
  return { type, provider, baseMinor, dueDay, responsibility, ownerShareBps: responsibility === 'split' ? 5_000 : 10_000 }
}

function fullUtilities(flags?: { water?: 'reimbursable'; internet?: 'tenant'; waste?: 'split' }): UtilitySeed[] {
  return [
    util('gas', 'E.ON Gaz', 18_000, 12),
    util('electricity', 'Electrica Furnizare', 22_000, 6),
    util('water', 'Compania de Apă Someș', 9_000, 18, flags?.water === 'reimbursable' ? 'reimbursable' : 'owner'),
    util('internet', 'Digi', 6_000, 21, flags?.internet === 'tenant' ? 'tenant' : 'owner'),
    util('maintenance_fee', 'Asociația de proprietari', 15_000, 3),
    util('waste', 'Supercom', 4_000, 27, flags?.waste === 'split' ? 'split' : 'owner'),
  ]
}

function vary(base: number, salt: number): number {
  const delta = (salt % 17) - 8
  const next = Math.round((base * (100 + delta)) / 100)
  return Math.max(100, Math.round(next / 100) * 100)
}

function cover(hue: number, code: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520"><rect width="800" height="520" fill="hsl(${hue} 32% 74%)"/><rect x="72" y="150" width="240" height="210" rx="18" fill="hsl(${hue} 28% 90%)"/><rect x="350" y="110" width="300" height="270" rx="18" fill="hsl(${hue} 24% 56%)"/><text x="64" y="450" font-family="Arial,sans-serif" font-size="36" fill="white">${code}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

function paymentKind(month: number, dueDay: number, special?: 'partial'): 'paid' | 'partial' | 'unpaid' {
  if (special === 'partial') return 'partial'
  if (month < 12) return 'paid'
  if (dueDay <= 5) return 'paid'
  return 'unpaid'
}

export async function buildDemoDatabase(): Promise<Database> {
  const password = await hashPassword(DEMO_PASSWORD)
  return assembleDemoDatabase(password.hash, password.salt)
}

export function assembleDemoDatabase(passwordHash: string, passwordSalt: string): Database {
  let sequence = 100
  const id = () => stableId(sequence++)
  const db: Database = {
    schemaVersion: 1,
    users: [
      {
        id: DEMO_USER_ID,
        email: DEMO_EMAIL,
        passwordHash,
        passwordSalt,
        emailVerified: true,
        resetToken: null,
        createdAt: AT,
        updatedAt: AT,
      },
    ],
    sessions: [],
    profiles: [
      {
        id: DEMO_USER_ID,
        email: DEMO_EMAIL,
        firstName: 'Ana',
        lastName: 'Pop',
        phone: '0740 000 111',
        createdAt: AT,
        updatedAt: AT,
      },
    ],
    organizations: [{ id: DEMO_ORG_ID, name: 'Portofoliu Cluj', createdAt: AT, updatedAt: AT }],
    members: [
      {
        id: stableId(3),
        organizationId: DEMO_ORG_ID,
        userId: DEMO_USER_ID,
        role: 'owner',
        propertyIds: null,
        createdAt: AT,
        updatedAt: AT,
      },
    ],
    properties: [],
    images: [],
    tenants: [],
    leases: [],
    utilityAccounts: [],
    meterReadings: [],
    categories: CATEGORY_TEMPLATES.map((template, index) => ({
      id: stableId(400 + index),
      organizationId: DEMO_ORG_ID,
      key: template.key,
      nameRo: template.nameRo,
      nameEn: template.nameEn,
      color: template.color,
      icon: template.icon,
      classification: template.classification,
      createdAt: AT,
      updatedAt: AT,
    })),
    recurringRules: [],
    expenses: [],
    expensePayments: [],
    incomes: [],
    incomePayments: [],
    contractors: [
      { id: id(), organizationId: DEMO_ORG_ID, name: 'SC Instal Termo SRL', phone: '0264 100 200', email: 'office@instaltermo.exemplu', specialty: 'Instalații', createdAt: AT, updatedAt: AT },
      { id: id(), organizationId: DEMO_ORG_ID, name: 'Electrician Popescu', phone: '0721 300 400', email: 'contact@popescu-electric.exemplu', specialty: 'Electricitate', createdAt: AT, updatedAt: AT },
    ],
    tickets: [],
    maintenanceAttachments: [],
    inventory: [],
    documents: [],
    notifications: [],
    notificationPreferences: (
      ['upcoming_bill', 'overdue_bill', 'unpaid_rent', 'expiring_lease', 'expiring_insurance', 'scheduled_maintenance', 'warranty_expiration'] as const
    ).map((type) => ({
      id: id(),
      organizationId: DEMO_ORG_ID,
      userId: DEMO_USER_ID,
      type,
      enabled: true,
      daysBefore: [7, 3, 1, 0],
      emailEnabled: false,
      createdAt: AT,
      updatedAt: AT,
    })),
    exchangeRates: [],
    auditLogs: [
      {
        id: id(),
        organizationId: DEMO_ORG_ID,
        actorId: DEMO_USER_ID,
        action: 'seed',
        entityType: 'organization',
        entityId: DEMO_ORG_ID,
        summary: 'Set de demonstrație încărcat',
        createdAt: AT,
        updatedAt: AT,
      },
    ],
    settings: [
      {
        id: stableId(4),
        userId: DEMO_USER_ID,
        organizationId: DEMO_ORG_ID,
        reportingCurrency: 'RON',
        locale: 'ro',
        theme: 'system',
        timezone: 'Europe/Bucharest',
        createdAt: AT,
        updatedAt: AT,
      },
    ],
  }

  const categoryByKey = new Map(db.categories.map((category) => [category.key, category]))
  for (const year of [2025, 2026, 2027]) {
    for (let month = 1; month <= 12; month += 1) {
      if (year === 2025 && month < 12) continue
      db.exchangeRates.push({
        id: id(),
        organizationId: DEMO_ORG_ID,
        base: 'EUR',
        quote: 'RON',
        rateE6: demoRateE6(year, month),
        asOf: isoDate(year, month, 1),
        createdAt: AT,
        updatedAt: AT,
      })
    }
  }

  CATALOG.forEach((seed, index) => {
    const propertyId = stableId(101 + index)
    const row: Property = {
      id: propertyId,
      organizationId: DEMO_ORG_ID,
      code: seed.code,
      name: seed.name,
      addressLine: seed.address,
      city: 'Cluj-Napoca',
      postalCode: seed.postalCode,
      country: 'România',
      areaSqm: seed.area,
      rooms: seed.rooms,
      floor: seed.floor,
      occupancyStatus: seed.status,
      monthlyRentMinor: seed.rentMinor,
      rentCurrency: seed.rentCurrency,
      estimatedValueMinor: seed.valueMinor,
      valueCurrency: seed.valueCurrency,
      notes: '',
      archivedAt: null,
      createdAt: AT,
      updatedAt: AT,
    }
    db.properties.push(row)
    db.images.push({
      id: id(),
      organizationId: DEMO_ORG_ID,
      propertyId,
      source: 'inline',
      href: cover(200 + index * 12, seed.code),
      caption: seed.name,
      sortOrder: 0,
      createdAt: AT,
      updatedAt: AT,
    })

    let lease: Lease | null = null
    if (seed.tenant) {
      const tenantId = id()
      db.tenants.push({
        id: tenantId,
        organizationId: DEMO_ORG_ID,
        propertyId,
        fullName: seed.tenant.name,
        phone: seed.tenant.phone,
        email: seed.tenant.email,
        notes: '',
        archivedAt: null,
        createdAt: AT,
        updatedAt: AT,
      })
      lease = {
        id: id(),
        organizationId: DEMO_ORG_ID,
        propertyId,
        tenantId,
        startDate: '2025-09-01',
        endDate: seed.leaseEnd ?? '2027-08-31',
        monthlyRentMinor: seed.rentMinor,
        currency: seed.rentCurrency,
        depositMinor: seed.rentMinor,
        paymentDueDay: seed.dueDay,
        status: 'active',
        createdAt: AT,
        updatedAt: AT,
      }
      db.leases.push(lease)
      db.documents.push({
        id: id(),
        organizationId: DEMO_ORG_ID,
        name: `Contract închiriere ${seed.code}.txt`,
        category: 'contracts',
        mimeType: 'text/plain',
        size: 240,
        source: 'inline',
        href: `data:text/plain;charset=utf-8,${encodeURIComponent(`Contract demonstrativ\n${seed.name}\nChiriaș: ${seed.tenant.name}\nPerioadă: 2025-09-01 — ${lease.endDate}\nChirie lunară înregistrată în aplicație.`)}`,
        propertyId,
        tenantId,
        leaseId: lease.id,
        expenseId: null,
        maintenanceTicketId: null,
        inventoryItemId: null,
        expiresAt: lease.endDate,
        archivedAt: null,
        createdAt: AT,
        updatedAt: AT,
      })
    }

    if (lease && seed.code === 'AP-08') {
      const deposit: Income = {
        id: id(),
        organizationId: DEMO_ORG_ID,
        propertyId,
        leaseId: lease.id,
        type: 'deposit',
        recurringRuleId: null,
        occurrenceDate: null,
        title: `Garanție ${seed.code}`,
        amountMinor: seed.rentMinor,
        currency: seed.rentCurrency,
        dueDate: '2026-01-05',
        statusOverride: null,
        notes: 'Garanție încasată la începutul perioadei urmărite.',
        archivedAt: null,
        createdAt: AT,
        updatedAt: AT,
      }
      db.incomes.push(deposit)
      db.incomePayments.push({
        id: id(),
        organizationId: DEMO_ORG_ID,
        incomeId: deposit.id,
        amountMinor: deposit.amountMinor,
        currency: deposit.currency,
        paidAt: '2026-01-05',
        note: '',
        createdAt: AT,
        updatedAt: AT,
      })
    }

    if (lease) {
      const rentRule = rule({
        id: id(),
        propertyId,
        categoryId: categoryByKey.get('rent')?.id ?? null,
        target: 'income',
        incomeType: 'rent',
        title: `Chirie ${seed.code}`,
        amount: seed.rentMinor,
        currency: seed.rentCurrency,
        frequency: 'monthly',
        dueDay: seed.dueDay,
        classification: 'operating',
      })
      db.recurringRules.push(rentRule)
      for (let month = 1; month <= 12; month += 1) {
        const due = clampDate(2026, month, seed.dueDay)
        const income: Income = {
          id: id(),
          organizationId: DEMO_ORG_ID,
          propertyId,
          leaseId: lease.id,
          type: 'rent',
          recurringRuleId: rentRule.id,
          occurrenceDate: due,
          title: `Chirie ${seed.code}`,
          amountMinor: seed.rentMinor,
          currency: seed.rentCurrency,
          dueDate: due,
          statusOverride: null,
          notes: '',
          archivedAt: null,
          createdAt: AT,
          updatedAt: AT,
        }
        db.incomes.push(income)
        if (paymentKind(month, seed.dueDay) === 'paid') {
          db.incomePayments.push({
            id: id(),
            organizationId: DEMO_ORG_ID,
            incomeId: income.id,
            amountMinor: income.amountMinor,
            currency: income.currency,
            paidAt: due,
            note: '',
            createdAt: AT,
            updatedAt: AT,
          })
        }
      }
    }

    for (const utility of seed.utilities) {
      const accountId = id()
      db.utilityAccounts.push({
        id: accountId,
        organizationId: DEMO_ORG_ID,
        propertyId,
        type: utility.type,
        provider: utility.provider,
        customerNumber: `CLJ-${seed.code}-${utility.type.toUpperCase()}`,
        contractNumber: `CT-${seed.code}-${utility.type.slice(0, 3).toUpperCase()}`,
        billingFrequency: 'monthly',
        estimatedMonthlyMinor: utility.baseMinor,
        currency: 'RON',
        nextDueDate: clampDate(2026, 12, utility.dueDay),
        paymentResponsibility: utility.responsibility ?? 'owner',
        ownerShareBps: utility.ownerShareBps ?? 10_000,
        active: true,
        createdAt: AT,
        updatedAt: AT,
      })
      db.meterReadings.push({
        id: id(),
        organizationId: DEMO_ORG_ID,
        utilityAccountId: accountId,
        readingDate: '2026-11-28',
        value: 1000 + index * 37 + utility.dueDay,
        unit: utility.type === 'gas' ? 'm³' : utility.type === 'water' ? 'm³' : 'kWh',
        createdAt: AT,
        updatedAt: AT,
      })
      const category = categoryByKey.get(utility.type)
      const utilityRule = rule({
        id: id(),
        propertyId,
        categoryId: category?.id ?? null,
        target: 'expense',
        incomeType: null,
        title: category?.nameRo ?? utility.type,
        amount: utility.baseMinor,
        currency: 'RON',
        frequency: 'monthly',
        dueDay: utility.dueDay,
        classification: category?.classification ?? 'operating',
        responsibility: utility.responsibility ?? 'owner',
        ownerShareBps: utility.ownerShareBps ?? 10_000,
        provider: utility.provider,
      })
      db.recurringRules.push(utilityRule)
      for (let month = 1; month <= 12; month += 1) {
        const due = clampDate(2026, month, utility.dueDay)
        const special = seed.code === 'AP-09' && utility.type === 'electricity' && month === 11 ? 'partial' : undefined
        addExpense(db, id, {
          propertyId,
          category: category!,
          ruleId: utilityRule.id,
          title: `${category?.nameRo ?? utility.type} ${seed.code}`,
          amount: vary(utility.baseMinor, index * 13 + month + utility.dueDay),
          due,
          provider: utility.provider,
          invoiceNumber: `${seed.code}-${utility.type}-${2026}${String(month).padStart(2, '0')}`,
          responsibility: utility.responsibility ?? 'owner',
          ownerShareBps: utility.ownerShareBps ?? 10_000,
          kind: paymentKind(month, utility.dueDay, special),
        })
      }
    }

    const taxCategory = categoryByKey.get('taxes')!
    addExpense(db, id, {
      propertyId,
      category: taxCategory,
      ruleId: null,
      title: `Impozit clădiri ${seed.code}`,
      amount: 45_000,
      due: '2026-03-15',
      provider: 'Primăria Cluj-Napoca',
      invoiceNumber: `${seed.code}-TAX-2026`,
      responsibility: 'owner',
      ownerShareBps: 10_000,
      kind: 'paid',
    })

    if (seed.code !== 'AP-07' && seed.code !== 'AP-11') {
      const insurance = categoryByKey.get('insurance')!
      addExpense(db, id, {
        propertyId,
        category: insurance,
        ruleId: null,
        title: `Asigurare locuință ${seed.code}`,
        amount: 72_000,
        due: '2026-06-10',
        provider: 'Allianz Asigurări',
        invoiceNumber: `${seed.code}-INS-2026`,
        responsibility: 'owner',
        ownerShareBps: 10_000,
        kind: 'paid',
      })
    }
  })

  const apt04 = db.properties.find((item) => item.code === 'AP-04')
  const financing = db.categories.find((item) => item.key === 'financing')
  if (apt04 && financing) {
    const loanRule = rule({
      id: id(),
      propertyId: apt04.id,
      categoryId: financing.id,
      target: 'expense',
      incomeType: null,
      title: 'Rată credit AP-04',
      amount: 150_000,
      currency: 'RON',
      frequency: 'monthly',
      dueDay: 2,
      classification: 'financing',
      provider: 'Banca Exemplu',
    })
    db.recurringRules.push(loanRule)
    for (let month = 1; month <= 12; month += 1) {
      const due = clampDate(2026, month, 2)
      addExpense(db, id, {
        propertyId: apt04.id,
        category: financing,
        ruleId: loanRule.id,
        title: 'Rată credit AP-04',
        amount: 150_000,
        due,
        provider: 'Banca Exemplu',
        invoiceNumber: `AP-04-LOAN-2026${String(month).padStart(2, '0')}`,
        responsibility: 'owner',
        ownerShareBps: 10_000,
        kind: 'paid',
      })
    }
  }

  const apt07 = db.properties.find((item) => item.code === 'AP-07')
  const capex = db.categories.find((item) => item.key === 'capex')
  if (apt07 && capex) {
    addExpense(db, id, {
      propertyId: apt07.id,
      category: capex,
      ruleId: null,
      title: 'Renovare baie AP-07',
      amount: 2_500_000,
      due: '2026-10-20',
      provider: 'SC Instal Termo SRL',
      invoiceNumber: 'AP-07-CAPEX-2026',
      responsibility: 'owner',
      ownerShareBps: 10_000,
      kind: 'paid',
    })
  }

  if (!apt07) throw new Error('AP-07 missing from seed')
  const repairs = db.categories.find((item) => item.key === 'repairs')!
  const apt05 = db.properties.find((item) => item.code === 'AP-05')!
  const apt02 = db.properties.find((item) => item.code === 'AP-02')!
  const apt03 = db.properties.find((item) => item.code === 'AP-03')!
  const contractor = db.contractors[0]!
  const repairExpenseId = id()
  db.expenses.push({
    id: repairExpenseId,
    organizationId: DEMO_ORG_ID,
    propertyId: apt05.id,
    categoryId: repairs.id,
    recurringRuleId: null,
    occurrenceDate: null,
    detached: false,
    title: 'Reparație baterie baie AP-05',
    amountMinor: 35_000,
    currency: 'RON',
    invoiceDate: '2026-11-12',
    dueDate: '2026-11-12',
    provider: contractor.name,
    invoiceNumber: 'AP-05-REP-202611',
    description: 'Înlocuire baterie',
    notes: '',
    responsibility: 'owner',
    ownerShareBps: 10_000,
    classification: 'operating',
    statusOverride: null,
    maintenanceTicketId: null,
    attachmentDocumentId: null,
    archivedAt: null,
    createdAt: AT,
    updatedAt: AT,
  })
  db.expensePayments.push({
    id: id(),
    organizationId: DEMO_ORG_ID,
    expenseId: repairExpenseId,
    amountMinor: 35_000,
    currency: 'RON',
    paidAt: '2026-11-12',
    note: '',
    createdAt: AT,
    updatedAt: AT,
  })

  const ticketDone = id()
  const linked = db.expenses.find((expense) => expense.id === repairExpenseId)
  if (linked) linked.maintenanceTicketId = ticketDone
  db.tickets.push(
    {
      id: id(),
      organizationId: DEMO_ORG_ID,
      propertyId: apt02.id,
      title: 'Infiltrație sub chiuvetă',
      category: 'Instalații',
      description: 'Apă sub chiuveta din bucătărie. Verificare urgentă.',
      priority: 'urgent',
      status: 'new',
      contractorId: contractor.id,
      scheduledDate: null,
      estimatedCostMinor: 40_000,
      finalCostMinor: null,
      currency: 'RON',
      linkedExpenseId: null,
      createdAt: AT,
      updatedAt: AT,
    },
    {
      id: id(),
      organizationId: DEMO_ORG_ID,
      propertyId: apt03.id,
      title: 'Verificare centrală',
      category: 'Revizie',
      description: 'Revizie programată a centralei termice.',
      priority: 'normal',
      status: 'scheduled',
      contractorId: contractor.id,
      scheduledDate: '2026-12-18',
      estimatedCostMinor: 25_000,
      finalCostMinor: null,
      currency: 'RON',
      linkedExpenseId: null,
      createdAt: AT,
      updatedAt: AT,
    },
    {
      id: id(),
      organizationId: DEMO_ORG_ID,
      propertyId: apt07.id,
      title: 'Renovare baie',
      category: 'Renovare',
      description: 'Lucrări în curs la baie.',
      priority: 'high',
      status: 'in_progress',
      contractorId: contractor.id,
      scheduledDate: '2026-12-10',
      estimatedCostMinor: 2_500_000,
      finalCostMinor: null,
      currency: 'RON',
      linkedExpenseId: null,
      createdAt: AT,
      updatedAt: AT,
    },
    {
      id: ticketDone,
      organizationId: DEMO_ORG_ID,
      propertyId: apt05.id,
      title: 'Reparație baterie',
      category: 'Instalații',
      description: 'Baterie înlocuită.',
      priority: 'normal',
      status: 'completed',
      contractorId: contractor.id,
      scheduledDate: '2026-11-12',
      estimatedCostMinor: 35_000,
      finalCostMinor: 35_000,
      currency: 'RON',
      linkedExpenseId: repairExpenseId,
      createdAt: AT,
      updatedAt: AT,
    },
  )

  db.inventory.push(
    {
      id: id(),
      organizationId: DEMO_ORG_ID,
      propertyId: db.properties.find((item) => item.code === 'AP-01')!.id,
      name: 'Frigider Arctic',
      category: 'appliance',
      serialNumber: 'ARC-2024-01928',
      purchaseDate: '2024-12-20',
      purchasePriceMinor: 189_900,
      currency: 'RON',
      warrantyExpires: '2026-12-22',
      condition: 'good',
      notes: '',
      photoSource: null,
      photoHref: '',
      createdAt: AT,
      updatedAt: AT,
    },
    {
      id: id(),
      organizationId: DEMO_ORG_ID,
      propertyId: apt04!.id,
      name: 'Mașină de spălat',
      category: 'appliance',
      serialNumber: 'WS-88341',
      purchaseDate: '2023-04-02',
      purchasePriceMinor: 220_000,
      currency: 'RON',
      warrantyExpires: '2026-04-02',
      condition: 'good',
      notes: '',
      photoSource: null,
      photoHref: '',
      createdAt: AT,
      updatedAt: AT,
    },
    {
      id: id(),
      organizationId: DEMO_ORG_ID,
      propertyId: db.properties.find((item) => item.code === 'AP-06')!.id,
      name: 'Canapea',
      category: 'furniture',
      serialNumber: '',
      purchaseDate: '2022-06-01',
      purchasePriceMinor: 450_000,
      currency: 'RON',
      warrantyExpires: null,
      condition: 'fair',
      notes: '',
      photoSource: null,
      photoHref: '',
      createdAt: AT,
      updatedAt: AT,
    },
  )

  const insuranceDocProperty = apt02.id
  db.documents.push({
    id: id(),
    organizationId: DEMO_ORG_ID,
    name: 'Poliță asigurare AP-02.svg',
    category: 'insurance',
    mimeType: 'image/svg+xml',
    size: 400,
    source: 'inline',
    href: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="800"><rect width="640" height="800" fill="#f8fafc"/><text x="48" y="120" font-family="Arial" font-size="28" fill="#101828">Poliță demonstrativă</text><text x="48" y="180" font-family="Arial" font-size="18" fill="#667085">Apartament 02 · expiră 18 decembrie 2026</text></svg>')}`,
    propertyId: insuranceDocProperty,
    tenantId: null,
    leaseId: null,
    expenseId: null,
    maintenanceTicketId: null,
    inventoryItemId: null,
    expiresAt: '2026-12-18',
    archivedAt: null,
    createdAt: AT,
    updatedAt: AT,
  })

  return db
}

function rule(input: {
  id: string
  propertyId: string
  categoryId: string | null
  target: 'expense' | 'income'
  incomeType: 'rent' | null
  title: string
  amount: number
  currency: 'RON' | 'EUR'
  frequency: 'monthly'
  dueDay: number
  classification: ExpenseCategory['classification']
  responsibility?: ExpenseResponsibility
  ownerShareBps?: number
  provider?: string
}): RecurringRule {
  return {
    id: input.id,
    organizationId: DEMO_ORG_ID,
    propertyId: input.propertyId,
    categoryId: input.categoryId,
    target: input.target,
    incomeType: input.incomeType,
    title: input.title,
    estimatedAmountMinor: input.amount,
    currency: input.currency,
    frequency: input.frequency,
    interval: 1,
    intervalUnit: 'month',
    startDate: clampDate(2026, 1, input.dueDay),
    endDate: null,
    dayOfMonth: input.dueDay,
    responsibility: input.responsibility ?? 'owner',
    ownerShareBps: input.ownerShareBps ?? 10_000,
    classification: input.classification,
    provider: input.provider ?? '',
    active: true,
    skippedDates: [],
    createdAt: AT,
    updatedAt: AT,
  }
}

function addExpense(
  db: Database,
  id: () => string,
  input: {
    propertyId: string
    category: ExpenseCategory
    ruleId: string | null
    title: string
    amount: number
    due: string
    provider: string
    invoiceNumber: string
    responsibility: ExpenseResponsibility
    ownerShareBps: number
    kind: 'paid' | 'partial' | 'unpaid'
  },
): Expense {
  const expense: Expense = {
    id: id(),
    organizationId: DEMO_ORG_ID,
    propertyId: input.propertyId,
    categoryId: input.category.id,
    recurringRuleId: input.ruleId,
    occurrenceDate: input.ruleId ? input.due : null,
    detached: false,
    title: input.title,
    amountMinor: input.amount,
    currency: 'RON',
    invoiceDate: input.due,
    dueDate: input.due,
    provider: input.provider,
    invoiceNumber: input.invoiceNumber,
    description: '',
    notes: '',
    responsibility: input.responsibility,
    ownerShareBps: input.ownerShareBps,
    classification: input.category.classification,
    statusOverride: null,
    maintenanceTicketId: null,
    attachmentDocumentId: null,
    archivedAt: null,
    createdAt: AT,
    updatedAt: AT,
  }
  db.expenses.push(expense)
  if (input.kind === 'paid' || input.kind === 'partial') {
    db.expensePayments.push({
      id: id(),
      organizationId: DEMO_ORG_ID,
      expenseId: expense.id,
      amountMinor: input.kind === 'paid' ? expense.amountMinor : Math.round(expense.amountMinor / 2),
      currency: 'RON',
      paidAt: input.due,
      note: input.kind === 'partial' ? 'Plată parțială' : '',
      createdAt: AT,
      updatedAt: AT,
    })
  }
  return expense
}
