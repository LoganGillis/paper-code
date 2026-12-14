import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { $date, $Date, $time, installDateHelpers, type DateUnitInput } from './dates'

const ORIGINAL_TZ = process.env.TZ

/** Each zone with its UTC offset in minutes on 2026-01-01 (getTimezoneOffset sign). */
const ZONES = [
  ['UTC', 0],
  ['America/New_York', 300],
  ['Europe/London', 0],
  ['Australia/Lord_Howe', -660],
  ['America/Santiago', 180]
] as const

function everyDay(start: string, days: number): $Date[] {
  const list = [$date(start)]
  for (let index = 1; index < days; index += 1) list.push(list[index - 1].addDays(1))
  return list
}

describe.each(ZONES)('in %s', (zone, offset) => {
  beforeAll(() => {
    process.env.TZ = zone
  })

  afterAll(() => {
    if (ORIGINAL_TZ === undefined) delete process.env.TZ
    else process.env.TZ = ORIGINAL_TZ
  })

  it('runs in the zone', () => {
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(offset)
  })

  it('counts each calendar day as one day, across every DST change', () => {
    const days = everyDay('2025-12-25', 380)
    for (let index = 1; index < days.length; index += 1) {
      const [before, after] = [days[index - 1], days[index]]
      expect(after.diff(before), `${after} - ${before}`).toBe(1)
      expect(before.diff(after)).toBe(-1)
      expect(after.at(12).diff(before.at(12), 'day')).toBe(1)
      expect(after.at(1).diff(before.at(23), 'day')).toBe(0)
    }
    for (let index = 7; index < days.length; index += 1) {
      expect(days[index].diff(days[index - 7], 'week')).toBe(1)
      expect(days[index].diff(days[index - 6], 'week')).toBe(0)
    }
  })

  it('adds hours as real elapsed time', () => {
    for (const day of everyDay('2025-12-25', 380)) {
      const noon = day.at(12)
      const later = noon.addHours(24)
      expect(later.valueOf() - noon.valueOf()).toBe(86_400_000)
      expect(later.diff(noon, 'hour')).toBe(24)
      expect(noon.addMinutes(90).valueOf() - noon.valueOf()).toBe(5_400_000)
      expect(noon.add(2, 'hours').valueOf() - noon.valueOf()).toBe(7_200_000)
    }
  })

  it('keeps $tomorrow two days after $yesterday on every day', () => {
    for (const day of everyDay('2025-12-25', 380)) {
      const scope: Record<string, unknown> = {}
      installDateHelpers(scope, () => day.at(12).toNative())
      expect((scope.$tomorrow as $Date).diff(scope.$yesterday as $Date, 'day')).toBe(2)
    }
  })

  it('counts months and years with borrowing in both directions', () => {
    expect($date('2026-03-10').diff($date('2026-01-15'), 'month')).toBe(1)
    expect($date('2026-01-15').diff($date('2026-03-10'), 'month')).toBe(-1)
    expect($date('2026-03-15').diff($date('2026-01-15'), 'month')).toBe(2)
    expect($date('2026-01-15').diff($date('2026-03-15'), 'month')).toBe(-2)
    expect($date('2026-02-28').diff($date('2026-01-31'), 'month')).toBe(1)
    expect($date('2026-01-31').diff($date('2026-02-28'), 'month')).toBe(-1)
    expect($date('2026-01-31').addMonths(1).diff($date('2026-01-31'), 'month')).toBe(1)
    expect($date('2026-03-01').diff($date('2025-06-01'), 'year')).toBe(0)
    expect($date('2025-06-01').diff($date('2026-03-01'), 'year')).toBe(0)
    expect($date('2027-06-01').diff($date('2025-06-02'), 'year')).toBe(1)
    expect($date('2025-06-02').diff($date('2027-06-01'), 'year')).toBe(-1)
    expect($date('2029-02-28').diff($date('2028-02-29'), 'year')).toBe(1)
    expect(Object.is($date('2026-01-01').diff($date('2026-01-02'), 'month'), 0)).toBe(true)
  })
})

describe('units', () => {
  it('accepts plurals and any case', () => {
    const day = $date('2026-08-18')
    expect(String(day.add(3, 'days'))).toBe('2026-08-21')
    expect(String(day.sub(1, 'Months' as DateUnitInput))).toBe('2026-07-18')
    expect($date('2026-08-20').diff(day, 'days')).toBe(2)
    expect(String(day.startOf('months'))).toBe('2026-08-01')
    expect(String(day.startOf('isoWeek'))).toBe('2026-08-17')
    expect(day.isSame($date('2026-08-01'), 'months')).toBe(true)
  })

  it('throws on an unknown unit', () => {
    const day = $date('2026-08-18')
    const bad = 'fortnight' as DateUnitInput
    expect(() => day.add(1, bad)).toThrow('Unknown unit: fortnight')
    expect(() => day.diff(day, bad)).toThrow('Unknown unit: fortnight')
    expect(() => day.startOf(bad)).toThrow('Unknown unit: fortnight')
    expect(() => day.endOf('toString' as DateUnitInput)).toThrow('Unknown unit: toString')
  })
})

describe('parsing', () => {
  it('rejects impossible dates and times', () => {
    expect(() => $date('2026-02-30')).toThrow('Cannot parse date: 2026-02-30')
    expect(() => $date('2026-13-45')).toThrow('Cannot parse date')
    expect(() => $time('2026-08-18 25:61')).toThrow('Cannot parse time')
    expect(() => $time('2026-08-18 24:00')).toThrow('Cannot parse time')
    expect(() => $date(2026, 2, 30)).toThrow('Invalid date: 2026, 2, 30')
    expect(() => $time(2026, 8, 18, 9, 60)).toThrow('Invalid date')
    expect(() => $date(new Date('nope'))).toThrow('Invalid date')
  })

  it('accepts leap days and real times', () => {
    expect(String($date('2028-02-29'))).toBe('2028-02-29')
    expect(String($time('2026-08-18 23:59:59.5'))).toBe('2026-08-18 23:59:59')
    expect($time('2026-08-18T23:59:59.5').millisecond).toBe(500)
  })

  it('keeps years below 100 as written', () => {
    expect(String($date('0050-01-01'))).toBe('0050-01-01')
    expect($date(50, 1, 1).year).toBe(50)
    expect($date('0050-03-31').addMonths(-1).toISO()).toBe('0050-02-28')
    expect($date('0050-06-15').startOf('year').year).toBe(50)
  })
})

describe('format', () => {
  it('prints text in brackets as is', () => {
    const at = $time('2026-08-18 15:04')
    expect(at.format('MMMM D, YYYY [at] h:mm a')).toBe('August 18, 2026 at 3:04 pm')
    expect($date('2026-08-18').format('[Today is] dddd')).toBe('Today is Tuesday')
    expect(at.format('[]YYYY')).toBe('2026')
  })
})

describe('$Date quarters, weeks, business days, and words', () => {
  it('knows quarters and ISO weeks', () => {
    const day = $date('2026-08-18')
    expect(day.quarter).toBe(3)
    expect(day.startOfQuarter().toString()).toBe('2026-07-01')
    expect(day.endOfQuarter().toString()).toBe('2026-09-30')
    expect(day.add(1, 'quarter').toString()).toBe('2026-11-18')
    expect($date('2026-01-01').isoWeek).toBe(1)
    expect($date('2027-01-01').isoWeek).toBe(53)
    expect($date('2027-01-01').isoWeekYear).toBe(2026)
    expect($date('2026-12-31').dayOfYear).toBe(365)
    expect($date('2028-02-10').daysInMonth).toBe(29)
    expect($date('2026-12-31').diff($date('2026-01-01'), 'quarter')).toBe(3)
  })

  it('counts and steps business days', () => {
    const friday = $date('2026-08-21')
    expect(friday.addBusinessDays(1).toString()).toBe('2026-08-24')
    expect(friday.addBusinessDays(-5).toString()).toBe('2026-08-14')
    expect($date('2026-08-22').addBusinessDays(1).toString()).toBe('2026-08-24')
    expect(friday.businessDiff($date('2026-08-17'))).toBe(4)
    expect($date('2026-08-17').businessDiff(friday)).toBe(-4)
    expect($date('2026-08-31').businessDiff($date('2026-08-01'))).toBe(21)
  })

  it('says how far apart two dates are in words', () => {
    const day = $date('2026-08-18')
    expect(day.addDays(3).relativeTo(day)).toBe('in 3 days')
    expect(day.subDays(1).relativeTo(day)).toBe('yesterday')
    expect(day.relativeTo(day)).toBe('today')
    expect(day.subDays(21).relativeTo(day)).toBe('3 weeks ago')
    expect(day.addMonths(5).relativeTo(day)).toBe('in 5 months')
    expect(day.subYears(3).relativeTo(day)).toBe('3 years ago')
    const now = $time(2026, 8, 18, 12, 0)
    expect(now.subMinutes(5).relativeTo(now)).toBe('5 minutes ago')
    expect(now.addHours(2).relativeTo(now)).toBe('in 2 hours')
    expect(now.addSeconds(10).relativeTo(now)).toBe('just now')
    expect(day.fromNow(() => new Date(2026, 7, 20))).toBe('2 days ago')
  })

  it('parses with a format and builds ranges', () => {
    expect($date.parse('02/03/2026', 'DD/MM/YYYY').toString()).toBe('2026-03-02')
    expect($date.parse('Mar 2, 2026 3:04 PM', 'MMM D, YYYY h:mm A').toString()).toBe(
      '2026-03-02 15:04:00'
    )
    expect($date.parse('2026-03-02').toString()).toBe('2026-03-02')
    expect(() => $date.parse('31/02/2026', 'DD/MM/YYYY')).toThrow('Cannot parse "31/02/2026"')
    expect(() => $date.parse('x', 'DD/MM/YYYY')).toThrow('Cannot parse')
    const range = $date.range('2026-03-30', '2026-04-02')
    expect(range.map(String)).toEqual(['2026-03-30', '2026-03-31', '2026-04-01', '2026-04-02'])
    expect($date.range('2026-01-31', '2026-05-01', 1, 'month').map(String)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30'
    ])
    expect(() => $date.range('2026-01-01', '2026-02-01', 0)).toThrow('whole number')
    expect($date.range('2026-02-01', '2026-01-01')).toEqual([])
  })
})
