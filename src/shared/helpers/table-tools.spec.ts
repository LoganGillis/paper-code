import { describe, expect, it } from 'vitest'
import { GUIDE_ORDERS_CSV, GUIDE_PRODUCTS_CSV } from '../guide-data'
import { $Date } from './dates'
import { $Table } from './table'

const orders = (): $Table => $Table.fromCsv(GUIDE_ORDERS_CSV)
const products = (): $Table => $Table.fromCsv(GUIDE_PRODUCTS_CSV)
const empty = new $Table([], ['a', 'b'])

describe('$Table conversion', () => {
  it('reads tables from JSON shapes and CSV text', () => {
    expect($Table.from([{ a: 1, b: { c: 2 } }]).columns).toEqual(['a', 'b.c'])
    expect($Table.from({ data: [{ x: 1 }] }).rows).toEqual([{ x: 1 }])
    expect($Table.from('a,b\n1,2\n').rows).toEqual([{ a: 1, b: 2 }])
    expect(() => $Table.from(5)).toThrow('A single value cannot become a table')
    expect(() => $Table.fromJson('[1]')).toThrow('$json.parse')
  })

  it('prints JSON, Markdown, and TSV', () => {
    const table = new $Table(
      [
        { a: 1, b: 'x|y' },
        { a: 2, b: 'tab\there' }
      ],
      ['a', 'b']
    )
    expect(JSON.parse(table.toJson())).toEqual(table.rows)
    expect(table.toMarkdown()).toBe('| a | b |\n| --- | --- |\n| 1 | x\\|y |\n| 2 | tab\there |')
    expect(table.toTsv()).toBe('a\tb\n1\tx|y\n2\ttab here')
    expect(new $Table().toMarkdown()).toBe('')
  })
})

describe('$Table rows', () => {
  it('slices, skips, and finds', () => {
    const table = orders()
    expect(table.slice(1, 3).pluck('order_id')).toEqual([1002, 1003])
    expect(table.skip(10).length).toBe(2)
    expect(table.first()?.order_id).toBe(1001)
    expect(table.last()?.order_id).toBe(1012)
    expect(table.find('customer', 'Fabrikam')?.order_id).toBe(1004)
    expect(table.find({ region: 'North' })?.order_id).toBe(1008)
    expect(table.find((row) => (row.qty as number) > 5)?.order_id).toBe(1008)
    expect(table.some('status', 'refunded')).toBe(true)
    expect(table.every((row) => (row.qty as number) > 0)).toBe(true)
    expect(empty.first()).toBeUndefined()
    expect(() => table.find('status')).toThrow('find takes a test')
  })

  it('maps, reduces, partitions, and chunks', () => {
    const table = orders()
    expect(table.map((row) => row.qty).length).toBe(12)
    expect(table.reduce((total, row) => total + (row.qty as number), 0)).toBe(27)
    const [paid, rest] = table.partition('status', 'paid')
    expect([paid.length, rest.length]).toEqual([9, 3])
    expect(table.chunk(5).map((part) => part.length)).toEqual([5, 5, 2])
    expect(() => table.chunk(0)).toThrow('chunk takes a whole number')
  })

  it('takes the top and bottom rows and ranks them', () => {
    const table = orders()
    expect(table.top('qty', 2).pluck('qty')).toEqual([6, 4])
    expect(table.bottom('qty', 1).pluck('qty')).toEqual([1])
    const ranked = table.rank('qty')
    expect(ranked.columns.at(-1)).toBe('rank')
    expect(ranked.find('order_id', 1008)?.rank).toBe(1)
    expect(ranked.where('qty', 3).pluck('rank')).toEqual([3, 3])
    expect(() => table.top('nope')).toThrow('top: no column "nope"')
  })

  it('adds running totals and fills down', () => {
    const totals = orders().cumsum('qty')
    expect(totals.pluck('qty_total').slice(0, 3)).toEqual([3, 5, 6])
    const sparse = new $Table([
      { g: 'a', v: 1 },
      { g: '', v: 2 },
      { g: null, v: 3 },
      { g: 'b', v: 4 }
    ])
    expect(sparse.fillDown('g').pluck('g')).toEqual(['a', 'a', 'a', 'b'])
    expect(sparse.rows[1].g).toBe('')
  })
})

describe('$Table stats', () => {
  it('describes number columns', () => {
    const stats = orders().describe()
    expect(stats.columns).toEqual([
      'column',
      'count',
      'mean',
      'std',
      'min',
      'q1',
      'median',
      'q3',
      'max'
    ])
    expect(stats.pluck('column')).toEqual(['order_id', 'qty'])
    expect(stats.find('column', 'qty')).toMatchObject({
      count: 12,
      mean: 2.25,
      min: 1,
      max: 6,
      median: 2
    })
    expect(empty.describe().length).toBe(0)
  })

  it('computes spread, mode, quantiles, counts, and distinct values', () => {
    const table = orders()
    expect(table.variance('qty')).toBeCloseTo(2.3864, 3)
    expect(table.std('qty')).toBeCloseTo(1.5448, 3)
    expect(table.mode('customer')).toBe('Northwind')
    expect(table.quantile('qty', 0.5)).toBe(2)
    expect(table.quantile('qty', 1)).toBe(6)
    expect(() => table.quantile('qty', 2)).toThrow('from 0 to 1')
    expect(table.countBy('region').rows[0]).toEqual({ region: 'East', count: 5 })
    expect(table.distinct('region')).toEqual(['East', 'West', 'South', 'North'])
    expect(empty.std('a')).toBeNull()
    expect(empty.mode('a')).toBeNull()
  })

  it('bins numbers', () => {
    expect(orders().bins('qty', 2).rows).toEqual([
      { from: 0, to: 2, count: 5 },
      { from: 2, to: 4, count: 5 },
      { from: 4, to: 6, count: 1 },
      { from: 6, to: 8, count: 1 }
    ])
    const auto = orders().bins('qty')
    expect(auto.rows.reduce((total, row) => total + (row.count as number), 0)).toBe(12)
    expect(empty.bins('a').length).toBe(0)
  })
})

describe('$Table reshape', () => {
  it('pivots and melts', () => {
    const wide = orders().pivot('region', 'status', 'qty')
    expect(wide.columns).toEqual(['region', 'paid', 'pending', 'refunded'])
    expect(wide.find('region', 'East')).toEqual({
      region: 'East',
      paid: 11,
      pending: 1,
      refunded: null
    })
    const counted = orders().pivot('region', 'status', 'order_id', 'count')
    expect(counted.find('region', 'North')?.pending).toBe(0)
    const long = wide.melt('region', 'status', 'qty')
    expect(long.columns).toEqual(['region', 'status', 'qty'])
    expect(long.length).toBe(12)
    expect(() => orders().pivot('region', 'status', 'qty', 'avg' as never)).toThrow(
      'Unknown aggregate'
    )
  })

  it('transposes', () => {
    const table = new $Table(
      [
        { k: 'a', x: 1, y: 2 },
        { k: 'b', x: 3, y: 4 }
      ],
      ['k', 'x', 'y']
    )
    expect(table.transpose('k').rows).toEqual([
      { k: 'x', a: 1, b: 3 },
      { k: 'y', a: 2, b: 4 }
    ])
    expect(table.transpose().columns).toEqual(['column', 'row 1', 'row 2'])
  })

  it('explodes, splits, and combines', () => {
    const table = new $Table([
      { name: 'Ada Lovelace', tags: ['a', 'b'] },
      { name: 'Bo', tags: 'x; y' }
    ])
    expect(table.explode('tags').length).toBe(3)
    expect(table.explode('tags', ';').pluck('tags')).toEqual(['a', 'b', 'x', 'y'])
    const split = table.split('name', ' ', ['first', 'last'])
    expect(split.rows.map((row) => [row.first, row.last])).toEqual([
      ['Ada', 'Lovelace'],
      ['Bo', null]
    ])
    expect(split.combine(['last', 'first'], 'sorted', ', ').pluck('sorted')).toEqual([
      'Lovelace, Ada',
      'Bo'
    ])
  })

  it('reorders, casts, trims, and replaces', () => {
    const table = orders()
    expect(table.reorder('status', 'qty').columns.slice(0, 3)).toEqual([
      'status',
      'qty',
      'order_id'
    ])
    const raw = new $Table([{ n: ' 1,200 ', d: '02/03/2026', ok: 'yes', s: 5 }])
    const cast = raw.cast({ n: 'number', d: 'date DD/MM/YYYY', ok: 'boolean', s: 'string' })
    expect(cast.rows[0].n).toBe(1200)
    expect(cast.rows[0].d).toBeInstanceOf($Date)
    expect(String(cast.rows[0].d)).toBe('2026-03-02')
    expect(cast.rows[0].ok).toBe(true)
    expect(cast.rows[0].s).toBe('5')
    expect(raw.rows[0].n).toBe(' 1,200 ')
    expect(() => raw.cast({ n: 'float' })).toThrow('Unknown type "float"')
    expect(raw.trim('n').rows[0].n).toBe('1,200')
    expect(table.replace('sku', 'SKU-', '').pluck('sku')[0]).toBe('TEA')
    expect(table.replace('status', /^p/, 'P').pluck('status')[0]).toBe('Paid')
  })
})

describe('$Table sets and joins', () => {
  it('joins right, full, and cross', () => {
    const left = new $Table(
      [
        { id: 1, a: 'x' },
        { id: 2, a: 'y' }
      ],
      ['id', 'a']
    )
    const right = new $Table(
      [
        { id: 2, b: 'q' },
        { id: 3, b: 'r' }
      ],
      ['id', 'b']
    )
    expect(left.rightJoin(right, 'id').rows).toEqual([
      { id: 2, a: 'y', b: 'q' },
      { id: 3, a: null, b: 'r' }
    ])
    expect(left.fullJoin(right, 'id').rows).toEqual([
      { id: 1, a: 'x' },
      { id: 2, a: 'y', b: 'q' },
      { id: 3, a: null, b: 'r' }
    ])
    expect(left.fullJoin(right, 'id').columns).toEqual(['id', 'a', 'b'])
    const cross = left.crossJoin(right)
    expect(cross.length).toBe(4)
    expect(cross.columns).toEqual(['id', 'a', 'id_right', 'b'])
  })

  it('looks up columns without repeating rows', () => {
    const priced = orders().lookup(products(), 'sku', 'unit_price')
    expect(priced.length).toBe(12)
    expect(priced.columns.at(-1)).toBe('unit_price')
    expect(priced.first()?.unit_price).toBe(8.5)
    expect(() => orders().lookup(products(), 'sku', 'price')).toThrow('no column "price"')
  })

  it('unions, intersects, excepts, and diffs', () => {
    const a = new $Table(
      [
        { id: 1, v: 'x' },
        { id: 2, v: 'y' }
      ],
      ['id', 'v']
    )
    const b = new $Table(
      [
        { id: 2, v: 'z' },
        { id: 3, v: 'w' }
      ],
      ['id', 'v']
    )
    expect(a.union(a).length).toBe(2)
    expect(a.intersect(b, 'id').pluck('id')).toEqual([2])
    expect(a.except(b, 'id').pluck('id')).toEqual([1])
    expect(a.except(b).length).toBe(2)
    expect(a.diff(b, 'id').rows).toEqual([
      { id: 1, change: 'removed', columns: '' },
      { id: 2, change: 'changed', columns: 'v' },
      { id: 3, change: 'added', columns: '' }
    ])
  })
})

describe('$Grouped', () => {
  it('aggregates more ways and walks groups', () => {
    const grouped = orders().groupBy('region')
    const stats = grouped.agg({ qty: 'std', customer: 'distinct', sku: 'mode', status: 'list' })
    expect(stats.find('region', 'East')).toMatchObject({ customer: 2, sku: 'SKU-TEA' })
    expect(grouped.max('qty').find('region', 'North')?.qty).toBe(6)
    expect(grouped.map((rows, key) => `${key.region}:${rows.length}`)).toEqual([
      'East:5',
      'West:3',
      'South:2',
      'North:2'
    ])
    expect(grouped.get('West').length).toBe(3)
    expect(grouped.get('West').columns).toEqual(orders().columns)
    expect(grouped.having((rows) => rows.length > 2).length).toBe(8)
    expect(() => grouped.agg({ qty: 'avg' as never })).toThrow('Unknown aggregate "avg" for "qty"')
    const seen: string[] = []
    grouped.each((rows, key) => seen.push(`${String(key.region)}${rows.length}`))
    expect(seen).toHaveLength(4)
  })
})

describe('inputs stay as they were', () => {
  it('never changes the table it was called on', () => {
    const table = orders()
    const before = JSON.stringify(table.rows)
    table.cast({ qty: 'string' }).trim().replace('sku', 'SKU', '').fillDown().rank('qty')
    table.pivot('region', 'status', 'qty').melt('region')
    table.split('customer', ' ', ['a', 'b']).combine(['a', 'b'], 'c').explode('sku', '-')
    expect(JSON.stringify(table.rows)).toBe(before)
  })
})
