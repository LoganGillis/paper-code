import { describe as suite, expect, it } from 'vitest'
import { GUIDE_ORDERS_CSV, GUIDE_PRODUCTS_CSV } from '@shared/guide-data'
import { $Date, $date } from '@shared/helpers/dates'
import {
  DATE_MEMBERS,
  GROUPED_MEMBERS,
  TABLE_MEMBERS,
  type HelperReturn
} from '@shared/helpers/docs'
import { $Grouped, $Table } from '@shared/helpers/table'
import { at, SALES_CSV } from './fixtures'
import type { Shape } from './shapes'

const PRELUDE = `const orders = $csv('orders')
const products = $csv('products')
const sales = $csv('Q1 sales')
`

/** Runs `expression` against the real helpers. */
function run(expression: string): unknown {
  const body = new Function('orders', 'products', 'sales', '$Table', `return (${expression})`)
  return body(
    $Table.fromCsv(GUIDE_ORDERS_CSV),
    $Table.fromCsv(GUIDE_PRODUCTS_CSV),
    $Table.fromCsv(SALES_CSV),
    $Table
  )
}

function predict(expression: string): Shape {
  const { analysis } = at(`${PRELUDE}const result = ${expression}`)
  let found: Shape = { t: 'unknown' }
  analysis.tree.iterate({
    enter: (ref) => {
      if (ref.name === 'VariableDefinition' && analysis.text(ref.node) === 'result') {
        found = analysis.typeOf(ref.node)
      }
    }
  })
  return found
}

/** Expressions whose result columns the engine claims to know exactly. */
const EXACT = [
  `orders`,
  `orders.head(3)`,
  `orders.tail()`,
  `orders.sample(2)`,
  `orders.where('status', 'paid')`,
  `orders.where({ region: 'East' })`,
  `orders.where((row) => row.qty > 1)`,
  `orders.sort('qty', 'desc')`,
  `orders.sort(['region', 'qty'])`,
  `orders.dropNull()`,
  `orders.dropNull('status')`,
  `orders.fill('status', 'unknown')`,
  `orders.fill({ status: 'unknown', region: 'None' })`,
  `orders.select('customer', 'qty')`,
  `orders.select('qty', 'customer', 'qty')`,
  `orders.select('customer', 'nope')`,
  `orders.drop('sku', 'status')`,
  `orders.drop('nope')`,
  `orders.rename({ qty: 'quantity' })`,
  `orders.rename({ qty: 'quantity', 'order_id': "id", nope: 'x' })`,
  `orders.rename({ qty: 'region' })`,
  `orders.unique()`,
  `orders.unique('customer')`,
  `orders.unique('region', 'status')`,
  `orders.assign({ total: (row) => row.qty * 2 })`,
  `orders.assign({ qty: (row) => String(row.qty), flag: true, label: 'x' })`,
  `orders.assign({ "line total": 1 }).select("line total", 'qty')`,
  `orders.groupBy('region').count()`,
  `orders.groupBy('region', 'status').count()`,
  `orders.groupBy('region').sum('qty')`,
  `orders.groupBy('region').mean('qty')`,
  `orders.groupBy('region').agg({ qty: 'sum', order_id: 'count' })`,
  `orders.groupBy('region').agg({ qty: 'max', customer: 'first', status: 'last', date: 'min' })`,
  `orders.groupBy('region').agg({ region: 'count' })`,
  `orders.groupBy('region').agg({ big: (rows) => rows.length > 3, names: (rows) => rows.map((r) => r.customer).join(',') })`,
  `orders.groupBy().count()`,
  `orders.leftJoin(products, 'sku')`,
  `orders.innerJoin(products, 'sku')`,
  `orders.innerJoin(products, { left: 'sku', right: 'sku' })`,
  `orders.leftJoin(products.rename({ sku: 'code' }), { left: 'sku', right: 'code' })`,
  `orders.leftJoin(orders, 'order_id')`,
  `orders.innerJoin(orders.select('order_id', 'qty', 'status'), 'order_id')`,
  `orders.concat(orders)`,
  `orders.concat(products)`,
  `orders.select('qty').concat([{ qty: 1, extra: 'x' }])`,
  `orders.leftJoin(products, 'sku').groupBy('category').agg({ qty: 'sum', unit_price: 'mean' }).sort('qty', 'desc').head(3)`,
  `orders.where('status', 'paid').assign({ total: (r) => r.qty }).select('customer', 'total').rename({ total: 'sum' })`,
  `$Table.fromRows(orders.rows)`,
  `$Table.fromRows([{ a: 1, b: 'x' }, { a: 2, b: 'y' }])`,
  `new $Table(orders.toObjects())`,
  `$Table.fromRows(orders.rows.map((row) => ({ id: row.order_id, big: row.qty > 2 })))`,
  `$Table.fromRows(orders.rows.map((row) => ({ ...row, big: row.qty > 2 })))`,
  `sales`,
  `sales.select('Order Date', 'Paid?')`,
  `sales.rename({ 'Order Date': 'date', col4: 'note' })`,
  `orders.slice(2, 5)`,
  `orders.skip(3).top('qty', 2).bottom('qty')`,
  `orders.fillDown('status').trim().replace('sku', 'SKU-', '')`,
  `orders.intersect(orders.head(2), 'order_id')`,
  `orders.except(orders.head(2))`,
  `orders.rank('qty')`,
  `orders.rank('qty', 'asc', 'place')`,
  `orders.rank('qty', 'desc', 'region')`,
  `orders.cumsum('qty')`,
  `orders.cumsum('qty', 'running')`,
  `orders.countBy('region')`,
  `orders.describe()`,
  `orders.bins('qty', 2)`,
  `orders.split('sku', '-', ['kind', 'code'])`,
  `orders.split('customer', ' ', ['region', 'last'])`,
  `orders.combine(['region', 'status'], 'where')`,
  `orders.reorder('status', 'qty')`,
  `orders.cast({ qty: 'string', order_id: 'string' })`,
  `orders.melt('order_id')`,
  `orders.melt(['order_id', 'region'], 'field', 'cell')`,
  `orders.diff(orders.assign({ qty: 1 }), 'order_id')`,
  `orders.rightJoin(products, 'sku')`,
  `orders.fullJoin(products, 'sku')`,
  `orders.crossJoin(products.head(2))`,
  `orders.lookup(products, 'sku', 'unit_price', 'category')`,
  `orders.lookup(products, 'sku')`,
  `orders.union(orders.head(2))`,
  `orders.partition('status', 'paid')[0]`,
  `orders.chunk(5)[0]`,
  `orders.groupBy('region').min('qty')`,
  `orders.groupBy('region').max('date')`,
  `orders.groupBy('region').median('qty')`,
  `orders.groupBy('region').get('East')`,
  `orders.groupBy('region').having((rows) => rows.length > 2)`,
  `orders.groupBy('region').agg({ qty: 'std', customer: 'distinct', sku: 'mode' })`,
  `$Table.from(orders)`,
  `$Table.from(orders.rows)`,
  `$Table.from([{ a: 1, b: 'x' }])`,
  `$Table.fromJson({ data: [{ a: 1 }] })`
]

/** Expressions the engine must admit it is unsure about. */
const INEXACT = [
  `orders.select(...['qty'])`,
  `orders.select(name)`,
  `orders.drop(name)`,
  `orders.rename(map)`,
  `orders.rename({ [name]: 'x' })`,
  `orders.assign({ ...extra })`,
  `orders.assign(extra)`,
  `orders.fill('brand_new', 1)`,
  `orders.groupBy(name).count()`,
  `orders.groupBy('region').agg(spec)`,
  `orders.groupBy('region').sum(name)`,
  `orders.leftJoin(other, 'sku')`,
  `orders.leftJoin(products, name)`,
  `orders.concat(other)`,
  `orders.concat([extra])`,
  `$Table.fromRows(rows)`,
  `$Table.fromCsv(text)`,
  `orders.pivot('region', 'status', 'qty')`,
  `orders.transpose('order_id')`,
  `orders.split('sku', '-')`,
  `orders.rank('qty', 'desc', name)`,
  `orders.lookup(products, 'sku', name)`,
  `orders.cast(types)`,
  `orders.melt(name)`,
  `$Table.from([{ a: { b: 1 } }])`,
  `$Table.from(value)`
]

function valueKind(value: unknown): string {
  if (value === '' || value == null) return 'blank'
  return typeof value
}

suite('column tracking against the real $Table', () => {
  for (const expression of EXACT) {
    it(expression, () => {
      const actual = run(expression) as $Table
      const predicted = predict(expression)
      if (predicted.t !== 'table') throw new Error(`predicted ${predicted.t}`)
      expect(predicted.exact).toBe(true)
      expect(predicted.columns.map((column) => column.name)).toEqual(actual.columns)
      // A column the engine calls a number, text, or true/false holds only that (or blanks).
      for (const column of predicted.columns) {
        const kinds = new Set(actual.rows.map((row) => valueKind(row[column.name])))
        kinds.delete('blank')
        if (column.kind === 'number') expect([...kinds], column.name).toEqual(['number'])
        if (column.kind === 'boolean') expect([...kinds], column.name).toEqual(['boolean'])
        if (column.kind === 'string' || column.kind === 'date') {
          expect([...kinds], column.name).toEqual(['string'])
        }
        if (column.values && !column.more) {
          const seen = new Set(actual.rows.map((row) => row[column.name]))
          seen.delete('')
          seen.delete(null)
          seen.delete(undefined)
          for (const value of seen) expect(column.values, column.name).toContain(value)
        }
      }
    })
  }

  for (const expression of INEXACT) {
    it(`unsure: ${expression}`, () => {
      const predicted = predict(expression)
      if (predicted.t !== 'table') throw new Error(`predicted ${predicted.t}`)
      expect(predicted.exact).toBe(false)
    })
  }

  it('knows the row a callback or loop sees', () => {
    const { analysis } = at(`${PRELUDE}orders.leftJoin(products, 'sku').where((row) => row.qty)`)
    let row: Shape = { t: 'unknown' }
    analysis.tree.iterate({
      enter: (ref) => {
        if (ref.name === 'VariableDefinition' && analysis.text(ref.node) === 'row') {
          row = analysis.typeOf(ref.node)
        }
      }
    })
    const actual = run(`orders.leftJoin(products, 'sku')`) as $Table
    const seen = row as Shape
    if (seen.t !== 'row') throw new Error(`predicted ${seen.t}`)
    expect(seen.exact).toBe(true)
    expect(seen.columns.map((column) => column.name)).toEqual(actual.columns)
  })
})

function actualKind(value: unknown): HelperReturn | 'other' {
  if (value === undefined) return 'other'
  if (value instanceof $Table) return 'table'
  if (value instanceof $Grouped) return 'grouped'
  if (value instanceof $Date) return 'date'
  if (value instanceof Date) return 'nativeDate'
  if (Array.isArray(value)) {
    if (value.length === 2 && value.every((item) => typeof item === 'number')) return 'shape'
    if (value.length > 0 && value.every((item) => item instanceof $Table)) return 'tables'
    if (value.length > 0 && value.every((item) => item instanceof $Date)) return 'dates'
    if (value.every((item) => typeof item === 'string')) return 'strings'
    return value.every((item) => typeof item === 'object' && item !== null) ? 'rows' : 'list'
  }
  if (typeof value === 'object' && value !== null) return 'row'
  if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') {
    return typeof value as HelperReturn
  }
  return 'other'
}

suite('docs metadata against the real helpers', () => {
  const table = $Table.fromCsv(GUIDE_ORDERS_CSV)
  const args: Record<string, unknown[]> = {
    select: ['qty'],
    drop: ['qty'],
    rename: [{ qty: 'n' }],
    where: ['status', 'paid'],
    sort: ['qty'],
    unique: ['region'],
    assign: [{ x: 1 }],
    fill: ['status', 'x'],
    sample: [2],
    groupBy: ['region'],
    sum: ['qty'],
    mean: ['qty'],
    min: ['qty'],
    max: ['qty'],
    median: ['qty'],
    innerJoin: [table, 'order_id'],
    leftJoin: [table, 'order_id'],
    rightJoin: [table, 'order_id'],
    fullJoin: [table, 'order_id'],
    crossJoin: [table.head(2)],
    lookup: [table, 'order_id', 'qty'],
    union: [table],
    intersect: [table],
    except: [table],
    diff: [table, 'order_id'],
    concat: [table],
    find: ['status', 'paid'],
    some: ['status', 'paid'],
    every: ['status', 'paid'],
    map: [(row: { qty: number }) => row.qty],
    reduce: [(total: number) => total + 1, 0],
    partition: ['status', 'paid'],
    chunk: [5],
    top: ['qty'],
    bottom: ['qty'],
    rank: ['qty'],
    cumsum: ['qty'],
    pluck: ['qty'],
    distinct: ['region'],
    countBy: ['region'],
    std: ['qty'],
    variance: ['qty'],
    mode: ['region'],
    quantile: ['qty', 0.5],
    bins: ['qty'],
    pivot: ['region', 'status', 'qty'],
    melt: ['order_id'],
    explode: ['sku', '-'],
    split: ['sku', '-', ['a', 'b']],
    combine: [['region', 'status'], 'both'],
    reorder: ['qty'],
    cast: [{ qty: 'string' }],
    replace: ['sku', 'SKU', 'X']
  }

  it('every $Table member exists and returns what the docs say', () => {
    for (const doc of TABLE_MEMBERS) {
      const member = (table as unknown as Record<string, unknown>)[doc.label]
      expect(member, doc.label).not.toBeUndefined()
      const value =
        doc.kind === 'method'
          ? (member as (...list: unknown[]) => unknown).apply(table, args[doc.label] ?? [])
          : member
      if (doc.returns === 'cell' || doc.returns === undefined) continue
      const kind = actualKind(value)
      // A list of values may happen to hold only text or only rows.
      if (doc.returns === 'list') expect(['list', 'strings', 'rows'], doc.label).toContain(kind)
      else expect(kind, doc.label).toBe(doc.returns)
    }
  })

  it('every $Grouped member exists and returns what the docs say', () => {
    const grouped = table.groupBy('region')
    const groupedArgs: Record<string, unknown[]> = {
      agg: [{ qty: 'sum' }],
      sum: ['qty'],
      mean: ['qty'],
      min: ['qty'],
      max: ['qty'],
      median: ['qty'],
      each: [() => undefined],
      map: [(rows: $Table) => rows.length],
      get: ['East'],
      having: [() => true]
    }
    for (const doc of GROUPED_MEMBERS) {
      const member = (grouped as unknown as Record<string, unknown>)[doc.label]
      expect(member, doc.label).not.toBeUndefined()
      if (!doc.returns) continue
      const value =
        doc.kind === 'method'
          ? (member as (...list: unknown[]) => unknown).apply(grouped, groupedArgs[doc.label] ?? [])
          : member
      expect(actualKind(value), doc.label).toBe(doc.returns)
    }
  })

  it('every $Date member exists and returns what the docs say', () => {
    const date = $date('2026-08-18')
    const dateArgs: Record<string, unknown[]> = {
      add: [1, 'day'],
      sub: [1, 'day'],
      startOf: ['week'],
      endOf: ['week'],
      next: ['friday'],
      previous: ['friday'],
      at: [9, 30],
      isSame: [date],
      isBefore: [date],
      isAfter: [date],
      isSameOrBefore: [date],
      isSameOrAfter: [date],
      diff: [date, 'day'],
      format: ['YYYY'],
      businessDiff: [date],
      relativeTo: [date]
    }
    for (const doc of DATE_MEMBERS) {
      const member = (date as unknown as Record<string, unknown>)[doc.label]
      expect(member, doc.label).not.toBeUndefined()
      const value =
        doc.kind === 'method'
          ? (member as (...list: unknown[]) => unknown).apply(
              date,
              dateArgs[doc.label] ?? (/^(add|sub)/.test(doc.label) ? [1] : [])
            )
          : member
      expect(actualKind(value), doc.label).toBe(doc.returns)
    }
  })
})
