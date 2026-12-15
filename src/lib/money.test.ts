import { describe, expect, it } from 'vitest'
import { convertMinor, majorToMinor, parseRateToE6 } from '@/lib/money.ts'

describe('money', () => {
  it('parses decimal major units with comma or dot', () => {
    expect(majorToMinor('1420')).toBe(142_000)
    expect(majorToMinor('1.420,50'.replace(/\./g, '').replace(',', '.'))).toBe(142_050)
    expect(majorToMinor('1420,5')).toBe(142_050)
    expect(majorToMinor('10.25')).toBe(1_025)
    expect(majorToMinor('')).toBeNull()
    expect(majorToMinor('12.345')).toBeNull()
  })

  it('converts EUR to RON with an integer exchange rate and refuses a missing rate', () => {
    expect(convertMinor(55_000, 'EUR', 'RON', 4_972_000)).toBe(273_460)
    expect(convertMinor(273_460, 'RON', 'EUR', 4_972_000)).toBe(55_000)
    expect(convertMinor(100, 'RON', 'RON', null)).toBe(100)
    expect(convertMinor(100, 'EUR', 'RON', null)).toBeNull()
  })

  it('parses a displayed exchange rate', () => {
    expect(parseRateToE6('4,972')).toBe(4_972_000)
    expect(parseRateToE6('0')).toBeNull()
  })
})
