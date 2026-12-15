export function bucharestToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bucharest',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function isoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`
}

export function parseIso(iso: string): { year: number; month: number; day: number } {
  const [year, month, day] = iso.split('-').map(Number)
  return { year: year ?? 1970, month: month ?? 1, day: day ?? 1 }
}

export function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function clampDate(year: number, month: number, day: number): string {
  const last = lastDayOfMonth(year, month)
  return isoDate(year, month, Math.min(Math.max(day, 1), last))
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

export function addDays(iso: string, days: number): string {
  const { year, month, day } = parseIso(iso)
  const utc = new Date(Date.UTC(year, month - 1, day))
  utc.setUTCDate(utc.getUTCDate() + days)
  return isoDate(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate())
}

export function daysBetween(from: string, to: string): number {
  const a = parseIso(from)
  const b = parseIso(to)
  const ua = Date.UTC(a.year, a.month - 1, a.day)
  const ub = Date.UTC(b.year, b.month - 1, b.day)
  return Math.round((ub - ua) / 86_400_000)
}

export function compareIso(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

export function monthBounds(year: number, month: number): { from: string; to: string } {
  return {
    from: isoDate(year, month, 1),
    to: isoDate(year, month, lastDayOfMonth(year, month)),
  }
}

export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

export function addMonthsClamp(iso: string, months: number, dayOfMonth: number): string {
  const { year, month } = parseIso(iso)
  const next = shiftMonth(year, month, months)
  return clampDate(next.year, next.month, dayOfMonth)
}

/** Monday = 0 … Sunday = 6, computed in UTC so the calendar date never shifts. */
export function mondayIndex(iso: string): number {
  const { year, month, day } = parseIso(iso)
  const sunday0 = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return (sunday0 + 6) % 7
}

export interface CalendarCell {
  date: string
  inMonth: boolean
}

export function buildMonthGrid(year: number, month: number): CalendarCell[] {
  const start = isoDate(year, month, 1)
  const offset = mondayIndex(start)
  const cursor = addDays(start, -offset)
  const daysInMonth = lastDayOfMonth(year, month)
  const total = offset + daysInMonth > 35 ? 42 : 35
  const cells: CalendarCell[] = []
  for (let i = 0; i < total; i += 1) {
    const date = addDays(cursor, i)
    const parts = parseIso(date)
    cells.push({ date, inMonth: parts.year === year && parts.month === month })
  }
  return cells
}

export function eachMonth(fromYear: number, fromMonth: number, count: number): { year: number; month: number }[] {
  const months: { year: number; month: number }[] = []
  for (let i = 0; i < count; i += 1) months.push(shiftMonth(fromYear, fromMonth, i))
  return months
}

export function monthsEndingAt(year: number, month: number, count: number): { year: number; month: number }[] {
  const start = shiftMonth(year, month, -(count - 1))
  return eachMonth(start.year, start.month, count)
}
