import { describe, expect, it } from 'vitest'
import {
  bytes,
  compact,
  duration,
  list,
  money,
  number,
  ordinal,
  pad,
  percent,
  plural,
  round,
  slug,
  title,
  truncate
} from './format'

describe('$fmt numbers', () => {
  it('groups thousands and rounds', () => {
    expect(number(1234567.891)).toBe('1,234,567.89')
    expect(number(1234567.891, 0)).toBe('1,234,568')
    expect(number(5, 2)).toBe('5.00')
    expect(number(-0.001, 2)).toBe('0.00')
    expect(number(-1234.5)).toBe('-1,234.5')
    expect(number('1,200')).toBe('1,200')
    expect(number(1234.5, 1, ' ')).toBe('1 234.5')
    expect(round(1.005, 2)).toBe(1.01)
    expect(round(-2.5)).toBe(-3)
    expect(() => number('abc')).toThrow('$fmt.number takes a number, and got "abc"')
    expect(() => number(1, 2.5)).toThrow('decimals')
  })

  it('formats money, percents, compact numbers, and bytes', () => {
    expect(money(1234.5)).toBe('$1,234.50')
    expect(money(-3, '€')).toBe('-€3.00')
    expect(money(12, 'kr ', 0)).toBe('kr 12')
    expect(percent(0.125)).toBe('13%')
    expect(percent(0.125, 1)).toBe('12.5%')
    expect(compact(1520)).toBe('1.5K')
    expect(compact(2_300_000)).toBe('2.3M')
    expect(compact(999)).toBe('999')
    expect(bytes(1536)).toBe('1.5 KB')
    expect(bytes(500)).toBe('500 B')
    expect(bytes(5 * 1024 ** 3)).toBe('5 GB')
  })

  it('formats durations', () => {
    expect(duration(450)).toBe('450ms')
    expect(duration(3200)).toBe('3.2s')
    expect(duration(3_900_000)).toBe('1h 5m')
    expect(duration(90_061_000)).toBe('1d 1h')
    expect(duration(7_200_000)).toBe('2h')
  })
})

describe('$fmt text', () => {
  it('pluralizes and counts', () => {
    expect(plural(3, 'order')).toBe('3 orders')
    expect(plural(1, 'order')).toBe('1 order')
    expect(plural(2, 'box')).toBe('2 boxes')
    expect(plural(2, 'city')).toBe('2 cities')
    expect(plural(2, 'person', 'people')).toBe('2 people')
    expect(plural(1200, 'row')).toBe('1,200 rows')
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 113].map(ordinal)).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '113th'
    ])
  })

  it('pads, truncates, lists, slugs, and title-cases', () => {
    expect(pad(7, 3, '0')).toBe('007')
    expect(pad(-7, 4, '0')).toBe('-007')
    expect(pad('ab', 4)).toBe('  ab')
    expect(truncate('Hello world', 8)).toBe('Hello w…')
    expect(truncate('Hi', 8)).toBe('Hi')
    expect(list(['a', 'b', 'c'])).toBe('a, b and c')
    expect(list(['a', 'b'], 'or')).toBe('a or b')
    expect(list([])).toBe('')
    expect(slug('Héllo, World! 2026')).toBe('hello-world-2026')
    expect(title('big red-dog (eats)')).toBe('Big Red-Dog (Eats)')
  })
})
