import type { Currency, Locale } from '@/types/domain.ts'
import { minorToMajor } from '@/lib/money.ts'

const INTL_LOCALE: Record<Locale, string> = { ro: 'ro-RO', en: 'en-GB' }

export function formatMoney(amountMinor: number, currency: Currency, locale: Locale): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: 'currency',
    currency,
    currencyDisplay: 'code',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minorToMajor(amountMinor))
}

export function formatPercent(value: number | null, locale: Locale): string {
  if (value == null) return '—'
  const formatted = new Intl.NumberFormat(INTL_LOCALE[locale], {
    style: 'percent',
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  }).format(value)
  return formatted
}

export function formatNumber(value: number, locale: Locale, digits = 0): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)
}

export function formatDate(iso: string, locale: Locale): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1))
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

export function formatMonth(year: number, month: number, locale: Locale): string {
  const date = new Date(Date.UTC(year, month - 1, 1))
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}
