import { afterEach, describe, expect, it } from 'vitest'
import { $date } from './dates'
import { $Table, asNumber, coerceCell } from './table'

describe('coerceCell', () => {
  it('coerces one numeric grammar, including exponents', () => {
    for (const [text, value] of [
      ['12', 12],
      [' 12 ', 12],
      ['-3.5', -3.5],
      ['+5', 5],
      ['.5', 0.5],
      ['5.', 5],
      ['0', 0],
      ['0.25', 0.25],
      ['1e3', 1000],
      ['1E+06', 1_000_000],
      ['1.5e-05', 0.000015],
      ['1e+21', 1e21]
    ] as const) {
      expect(coerceCell(text)).toBe(value)
    }
  })

  it('keeps IDs, huge integers, and non-decimal forms as text', () => {
    for (const text of ['02134', '007', '-01', '00.5', '12345678901234567890', '0x10', '0b11']) {
      expect(coerceCell(text)).toBe(text)
    }
    for (const text of ['Infinity', 'NaN', '1,234', '2026-08-18', 'NULL']) {
      expect(coerceCell(text)).toBe(text)
    }
  })

  it('reads booleans in any case', () => {
    expect([coerceCell('true'), coerceCell('TRUE'), coerceCell('False')]).toEqual([
      true,
      true,
      false
    ])
    expect(coerceCell('null')).toBeNull()
    expect(coerceCell('')).toBe('')
  })
})

describe('asNumber', () => {
  it('uses the same grammar as coerceCell', () => {
    expect(asNumber('1e3')).toBe(1000)
    expect(asNumber(' 02134 ')).toBe(2134)
    expect(asNumber('0x10')).toBeNull()
    expect(asNumber('0b11')).toBeNull()
    expect(asNumber('Infinity')).toBeNull()
    expect(asNumber('1e999')).toBeNull()
    expect(asNumber(true)).toBe(1)
  })

  it('skips hex and binary strings when summing', () => {
    expect($Table.fromCsv('a\n0x10\n0b11\n1e3\n2').sum('a')).toBe(1002)
  })
})

describe('$Table.fromCsv', () => {
  it('keeps zip codes intact through where and toCsv', () => {
    const zips = $Table.fromCsv('zip,city\n02134,Boston\n10001,NYC')
    expect(zips.where('zip', '02134').length).toBe(1)
    expect(zips.toCsv()).toBe('zip,city\n02134,Boston\n10001,NYC')
  })

  it('keeps every column when headers repeat, are blank, or collide', () => {
    expect($Table.fromCsv('name,name\nA,B').toObjects()).toEqual([{ name: 'A', name_2: 'B' }])
    const blank = $Table.fromCsv('a,,col2\n1,2,3')
    expect(blank.columns).toEqual(['a', 'col2_2', 'col2'])
    expect(blank[0]).toEqual({ a: 1, col2_2: 2, col2: 3 })
  })

  it('keeps a __proto__ or toString column as plain data', () => {
    const table = $Table.fromCsv('__proto__,toString,b\nX,Y,1')
    const row = table[0] as Record<string, unknown>
    expect(Object.keys(row)).toEqual(['__proto__', 'toString', 'b'])
    expect(row.toString).toBe('Y')
    expect(Object.getPrototypeOf(row)).toBe(Object.prototype)
    expect(table.toCsv()).toBe('__proto__,toString,b\nX,Y,1')
    expect(table.select('__proto__').toObjects()[0]).toEqual(
      Object.defineProperty({}, '__proto__', { value: 'X', enumerable: true })
    )
  })

  it('keeps header order and header-only columns', () => {
    const years = $Table.fromCsv('name,2025,2024\nA,1,2')
    expect(years.columns).toEqual(['name', '2025', '2024'])
    expect(years.toCsv()).toBe('name,2025,2024\nA,1,2')
    const empty = $Table.fromCsv('a,b,c\n')
    expect(empty.columns).toEqual(['a', 'b', 'c'])
    expect(empty.shape).toEqual([0, 3])
    expect(empty.toCsv()).toBe('a,b,c')
    expect(years.where(() => false).columns).toEqual(['name', '2025', '2024'])
    expect(years.drop('2025').columns).toEqual(['name', '2024'])
    expect(years.rename({ name: 'who' }).columns).toEqual(['who', '2025', '2024'])
    expect(years.assign({ total: 3 }).columns).toEqual(['name', '2025', '2024', 'total'])
  })

  it('round-trips a cell with a tab', () => {
    const table = $Table.fromRows([{ a: 'x\ty', b: 1 }])
    expect($Table.fromCsv(table.toCsv()).toObjects()).toEqual([{ a: 'x\ty', b: 1 }])
  })
})

describe('$Table aggregates', () => {
  it('finds min and max of very large columns', () => {
    const big = $Table.fromRows(Array.from({ length: 300_000 }, (_, index) => ({ v: index })))
    expect(big.max('v')).toBe(299_999)
    expect(big.min('v')).toBe(0)
    expect(big.groupBy().agg({ v: 'max' }).rows).toEqual([{ v: 299_999 }])
  })

  it('compares native dates and $Dates by time', () => {
    const table = $Table.fromCsv('day\n2026-01-03\n2026-01-05\n2026-01-10\n2025-12-31').assign({
      when: (row) => new Date(`${String(row.day)}T00:00:00`),
      local: (row) => $date(String(row.day))
    })
    const order = ['2025-12-31', '2026-01-03', '2026-01-05', '2026-01-10']
    expect(table.sort('when').rows.map((row) => row.day)).toEqual(order)
    expect(table.sort('local').rows.map((row) => row.day)).toEqual(order)
    expect((table.max('when') as Date).getDate()).toBe(10)
    expect(String(table.min('local'))).toBe('2025-12-31')
  })
})

describe('$Table.sort', () => {
  it('keeps blanks last in both directions', () => {
    const csv = $Table.fromCsv('k,n\na,5\nb,\nc,1\nd,3')
    expect(csv.sort('n').rows.map((row) => row.n)).toEqual([1, 3, 5, ''])
    expect(csv.sort('n', 'desc').rows.map((row) => row.n)).toEqual([5, 3, 1, ''])
    const rows = $Table.fromRows([{ n: 5 }, { n: null }, { n: 1 }, {}])
    expect(rows.sort('n').rows.map((row) => row.n)).toEqual([1, 5, null, undefined])
    expect(rows.sort('n', 'desc').rows.map((row) => row.n)).toEqual([5, 1, null, undefined])
  })

  describe('without Intl or localeCompare', () => {
    const intl = globalThis.Intl
    const localeCompare = String.prototype.localeCompare
    afterEach(() => {
      globalThis.Intl = intl
      String.prototype.localeCompare = localeCompare
    })

    it('sorts text case-insensitively with digit runs as numbers', () => {
      // QuickJS has no Intl; the sort must not need it.
      Reflect.deleteProperty(globalThis, 'Intl')
      String.prototype.localeCompare = () => {
        throw new Error('localeCompare used')
      }
      const table = $Table.fromRows(
        ['item10', 'Item2', 'item1', 'banana', 'Apple', 'item02', 'apple'].map((name) => ({
          name
        }))
      )
      expect(table.sort('name').rows.map((row) => row.name)).toEqual([
        'Apple',
        'apple',
        'banana',
        'item1',
        'Item2',
        'item02',
        'item10'
      ])
      expect(table.max('name')).toBe('item10')
      expect(table.min('name')).toBe('Apple')
    })
  })
})

describe('$Table proxy', () => {
  it('returns the table itself for default, and only canonical indexes', () => {
    const table = $Table.fromCsv('id\n1\n2\n3') as $Table & { default: $Table }
    expect(table.default).toBe(table)
    expect(table.default[0]).toEqual({ id: 1 })
    expect((table as unknown as Record<string, unknown>)['01']).toBeUndefined()
    const page = $Table.fromCsv('id\n1')
    Object.defineProperty(page, 'default', { configurable: true, enumerable: false, value: page })
    expect((page as $Table & { default: $Table }).default[0]).toEqual({ id: 1 })
  })
})

describe('$Table.unique', () => {
  it('drops duplicate rows, or projects to the given columns', () => {
    const table = $Table.fromCsv('customer,qty\nA,1\nB,2\nA,1\nA,3')
    expect(table.unique().length).toBe(3)
    expect(table.unique('customer').toObjects()).toEqual([{ customer: 'A' }, { customer: 'B' }])
    expect(table.unique('customer').columns).toEqual(['customer'])
  })
})
