import { describe, expect, it } from 'vitest'
import { buildMonthGrid, clampDate, isLeapYear, mondayIndex } from '@/lib/dates.ts'

describe('dates', () => {
  it('aligns December 2026 with Monday as the first weekday', () => {
    expect(mondayIndex('2026-12-01')).toBe(1)
    const grid = buildMonthGrid(2026, 12)
    expect(grid[0]).toEqual({ date: '2026-11-30', inMonth: false })
    expect(grid[1]).toEqual({ date: '2026-12-01', inMonth: true })
    const index = grid.findIndex((cell) => cell.date === '2026-12-15')
    expect(index % 7).toBe(1)
    expect(grid.filter((cell) => cell.inMonth)).toHaveLength(31)
    expect(grid).toHaveLength(35)
  })

  it('clamps the 29th, 30th and 31st, including leap years', () => {
    expect(isLeapYear(2024)).toBe(true)
    expect(isLeapYear(2028)).toBe(true)
    expect(isLeapYear(2026)).toBe(false)
    expect(clampDate(2024, 2, 29)).toBe('2024-02-29')
    expect(clampDate(2026, 2, 29)).toBe('2026-02-28')
    expect(clampDate(2026, 4, 31)).toBe('2026-04-30')
    expect(clampDate(2026, 1, 31)).toBe('2026-01-31')
  })
})
