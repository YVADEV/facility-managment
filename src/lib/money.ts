import type { Currency, ExchangeRate } from '@/types/domain.ts'

const SCALE = 1_000_000

export function majorToMinor(input: string): number | null {
  const normalized = input.trim().replace(/\s/g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  const [whole, frac = ''] = normalized.split('.')
  const cents = `${frac}00`.slice(0, 2)
  return Number(whole) * 100 + Number(cents)
}

export function minorToMajor(amountMinor: number): number {
  return amountMinor / 100
}

export function rateE6On(rates: ExchangeRate[], asOf: string): number | null {
  let best: ExchangeRate | null = null
  for (const rate of rates) {
    if (rate.asOf > asOf) continue
    if (!best || rate.asOf > best.asOf) best = rate
  }
  return best?.rateE6 ?? null
}

export function convertMinor(
  amountMinor: number,
  from: Currency,
  to: Currency,
  rateE6: number | null,
): number | null {
  if (from === to) return amountMinor
  if (rateE6 == null || rateE6 <= 0) return null
  if (from === 'EUR' && to === 'RON') return Math.round((amountMinor * rateE6) / SCALE)
  if (from === 'RON' && to === 'EUR') return Math.round((amountMinor * SCALE) / rateE6)
  return null
}

export function convertWithRates(
  amountMinor: number,
  from: Currency,
  to: Currency,
  rates: ExchangeRate[],
  asOf: string,
): number | null {
  if (from === to) return amountMinor
  return convertMinor(amountMinor, from, to, rateE6On(rates, asOf))
}

export function formatRate(rateE6: number): string {
  return (rateE6 / SCALE).toFixed(4)
}

export function parseRateToE6(input: string): number | null {
  const normalized = input.trim().replace(',', '.')
  if (!/^\d+(\.\d{1,6})?$/.test(normalized)) return null
  const value = Number(normalized)
  if (!Number.isFinite(value) || value <= 0) return null
  return Math.round(value * SCALE)
}
