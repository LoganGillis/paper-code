import { describe as suite, expect, it } from 'vitest'
import { makePage } from '@shared/test-fixtures'
import { at, fixtureEnv, fixturePages } from './fixtures'
import { analyze, signatureParams, stringValue, type Analysis } from './infer'
import { describe, type Shape } from './shapes'

/** The shape of the last top-level statement's expression, or of variable `name`. */
function typeOfName(analysis: Analysis, name: string): Shape {
  let found: Shape = { t: 'unknown' }
  analysis.tree.iterate({
    enter: (ref) => {
      if (ref.name === 'VariableDefinition' && analysis.text(ref.node) === name) {
        found = analysis.typeOf(ref.node)
      }
    }
  })
  return found
}

function shapeOf(source: string, name = 'x', typescript = false): Shape {
  return typeOfName(at(source, { typescript }).analysis, name)
}

function columns(shape: Shape): string[] {
  if (shape.t !== 'table' && shape.t !== 'row' && shape.t !== 'grouped') {
    throw new Error(`not a table: ${describe(shape)}`)
  }
  return shape.columns.map((column) => column.name)
}

const ORDERS = ['order_id', 'date', 'customer', 'region', 'sku', 'qty', 'status']

suite('loading pages', () => {
  it('types a default import of a CSV page as its table', () => {
    const shape = shapeOf(`import x from 'orders'`)
    expect(columns(shape)).toEqual(ORDERS)
    expect(shape).toMatchObject({ t: 'table', exact: true, rows: 12, page: 'orders' })
  })

  it('types $csv, require, and a spec with a space or an extension the same way', () => {
    expect(columns(shapeOf(`const x = $csv("orders")`))).toEqual(ORDERS)
    expect(columns(shapeOf(`const x = require('orders')`))).toEqual(ORDERS)
    expect(columns(shapeOf(`const x = $csv('orders.csv')`))).toEqual(ORDERS)
    expect(columns(shapeOf(`const x = $csv('Home/orders')`))).toEqual(['id', 'amount'])
    expect(columns(shapeOf(`const x = $csv('Workshop/Data/archive')`))).toEqual(['year', 'amount'])
  })

  it('reads column kinds and values from the data', () => {
    const shape = shapeOf(`import x from 'orders'`)
    if (shape.t !== 'table') throw new Error('not a table')
    const byName = Object.fromEntries(shape.columns.map((column) => [column.name, column]))
    expect(byName.qty.kind).toBe('number')
    expect(byName.date.kind).toBe('date')
    expect(byName.status.kind).toBe('string')
    expect(byName.status.values).toEqual(['paid', 'pending', 'refunded'])
  })

  it('types $json and a JSON import as the value’s shape', () => {
    expect(describe(shapeOf(`const x = $json('settings').owner.email`))).toBe('string')
    expect(describe(shapeOf(`import s from 'settings'\nconst x = s.plans[0].seats`))).toBe('number')
    expect(describe(shapeOf(`import s from 'settings'\nconst x = s.regions`))).toBe('string[]')
    expect(describe(shapeOf(`import { retries } from 'settings'\nconst x = retries`))).toBe(
      'number'
    )
  })

  it('types module imports: default, named, namespace, require', () => {
    expect(describe(shapeOf(`import u from 'utils'\nconst x = u.version`))).toBe('number')
    expect(describe(shapeOf(`import { TAX } from 'utils'\nconst x = TAX`))).toBe('number')
    expect(describe(shapeOf(`import { total as t } from 'utils'\nconst x = t({})`))).toBe('number')
    expect(columns(shapeOf(`import { paid } from 'utils'\nconst x = paid()`))).toEqual(ORDERS)
    expect(describe(shapeOf(`import * as u from 'utils'\nconst x = u.TAX`))).toBe('number')
    expect(describe(shapeOf(`const u = require('utils')\nconst x = u.default.label`))).toBe(
      'string'
    )
    expect(describe(shapeOf(`import { later } from 'utils'\nconst x = await later()`))).toBe(
      'string'
    )
  })

  it('types module.exports modules', () => {
    expect(describe(shapeOf(`import l from 'legacy'\nconst x = l.limit`))).toBe('number')
    expect(describe(shapeOf(`const { limit } = require('legacy')\nconst x = String(limit)`))).toBe(
      'string'
    )
    expect(columns(shapeOf(`import { table } from 'legacy'\nconst x = table`))).toEqual([
      'sku',
      'product',
      'category',
      'unit_price',
      'in_stock'
    ])
  })

  it('falls back to an unknown table when the page is missing, ambiguous, or still loading', () => {
    expect(shapeOf(`const x = $csv('nope')`)).toEqual({ t: 'table', columns: [], exact: false })
    expect(shapeOf(`const x = $csv('dup')`)).toEqual({ t: 'table', columns: [], exact: false })
    const { analysis } = at(`const x = $csv('orders')`, { loading: ['orders'] })
    expect(typeOfName(analysis, 'x')).toEqual({ t: 'table', columns: [], exact: false })
    expect(analysis.waiting).toBe(true)
    expect(shapeOf(`const x = $json('broken')`).t).toBe('unknown')
  })

  it('de-duplicates headers the way the runtime does', () => {
    expect(columns(shapeOf(`const x = $csv('Q1 sales')`))).toEqual([
      'Order Date',
      'Total Amount',
      'total amount',
      'col4',
      'Paid?'
    ])
  })
})

suite('following values', () => {
  it('follows const, let, reassignment, and destructuring', () => {
    expect(columns(shapeOf(`import o from 'orders'\nconst y = o\nlet x = y`))).toEqual(ORDERS)
    expect(columns(shapeOf(`let x\nx = $csv('orders')`))).toEqual(ORDERS)
    expect(describe(shapeOf(`let x = null\nx = 3`))).toBe('number')
    expect(describe(shapeOf(`const [row] = $csv('orders')\nconst { region: x } = row`))).toBe(
      'string'
    )
    expect(
      describe(shapeOf(`const [, second] = $csv('orders')\nconst { qty } = second\nconst x = qty`))
    ).toBe('number')
    expect(describe(shapeOf(`const { owner: { email: x } } = $json('settings')`))).toBe('string')
    expect(describe(shapeOf(`const { missing: x = 5 } = $json('settings')`))).toBe('number')
    expect(describe(shapeOf(`const [a, ...x] = [1, 2, 3]`))).toBe('number[]')
  })

  it('types index access, iteration, and spread', () => {
    expect(columns(shapeOf(`const x = $csv('orders')[0]`))).toEqual(ORDERS)
    expect(columns(shapeOf(`for (const x of $csv('orders')) {}`))).toEqual(ORDERS)
    expect(describe(shapeOf(`const x = [...$csv('orders')].map((r) => r.qty)`))).toBe('number[]')
    expect(describe(shapeOf(`const x = $csv('orders').rows.map((r) => r.customer)[0]`))).toBe(
      'string'
    )
    expect(describe(shapeOf(`const t = $csv('Q1 sales')\nconst x = t[0]["Order Date"]`))).toBe(
      'string'
    )
    expect(describe(shapeOf(`for (const x in {a: 1}) {}`))).toBe('string')
  })

  it('types callback parameters from the call they are passed to', () => {
    const cases: Array<[string, string]> = [
      [`$csv('orders').where((x) => x.qty > 1)`, 'row'],
      [`$csv('orders').where((r, x) => true)`, 'number'],
      [`$csv('orders').assign({ total: (x) => x.qty })`, 'row'],
      [`$csv('orders').rows.forEach((x) => {})`, 'row'],
      [`$csv('orders').rows.filter(function (x) { return true })`, 'row'],
      [`$csv('orders').toObjects().sort((a, x) => 0)`, 'row'],
      [`$json('settings').plans.map((x) => x.id)`, 'object'],
      [`$json('settings').regions.forEach((x) => {})`, 'string'],
      [`[1, 2].reduce((x, n) => x + n, 0)`, 'number'],
      [`[1, 2].reduce((sum, x) => sum + x, 0)`, 'number'],
      [`Promise.resolve($csv('orders')).then((x) => x)`, 'table'],
      [`Object.entries($json('settings').owner).forEach(([k, x]) => {})`, 'string'],
      [`Array.from($csv('orders'), (x) => x.qty)`, 'row']
    ]
    for (const [source, kind] of cases) {
      expect(shapeOf(source).t, source).toBe(kind)
    }
    const grouped = shapeOf(`$csv('orders').groupBy('region').agg({ n: (x) => x.length })`)
    expect(describe(grouped)).toContain('[]')
  })

  it('types $Date chains from the docs', () => {
    expect(describe(shapeOf(`const x = $today.addDays(1).format('YYYY')`))).toBe('string')
    expect(describe(shapeOf(`const x = $date('2026-01-01').startOf('week')`))).toBe('$Date')
    expect(describe(shapeOf(`const x = $now.diff($today, 'hours')`))).toBe('number')
    expect(describe(shapeOf(`const x = $today.isWeekend`))).toBe('boolean')
    expect(describe(shapeOf(`const d = $tomorrow\nconst x = d.toNative()`))).toBe('Date')
  })

  it('types operators, ternaries, and fallbacks', () => {
    expect(describe(shapeOf(`const x = 1 + 2`))).toBe('number')
    expect(describe(shapeOf(`const x = 'a' + 2`))).toBe('string')
    expect(describe(shapeOf('const x = `a${1}`'))).toBe('string')
    expect(describe(shapeOf(`const x = a ? 1 : 2`))).toBe('number')
    expect(columns(shapeOf(`const x = flag ? $csv('orders') : $csv('orders').head()`))).toEqual(
      ORDERS
    )
    expect(columns(shapeOf(`const x = maybe ?? $csv('orders')`))).toEqual(ORDERS)
    expect(columns(shapeOf(`const x = null || $csv('orders')`))).toEqual(ORDERS)
    expect(describe(shapeOf(`const x = !a`))).toBe('boolean')
    expect(describe(shapeOf(`const x = a === b`))).toBe('boolean')
    expect(describe(shapeOf(`const x = typeof a`))).toBe('string')
    expect(describe(shapeOf(`const x = (1, 'a')`))).toBe('string')
  })

  it('types functions defined in the file by what they return', () => {
    expect(columns(shapeOf(`function load() { return $csv('orders') }\nconst x = load()`))).toEqual(
      ORDERS
    )
    expect(describe(shapeOf(`const f = (n) => n ? 'a' : 'b'\nconst x = f(1)`))).toBe('string')
    expect(describe(shapeOf(`async function f() { return 1 }\nconst x = f()`))).toBe(
      'Promise<number>'
    )
    expect(describe(shapeOf(`async function f() { return 1 }\nconst x = await f()`))).toBe('number')
    expect(describe(shapeOf(`const o = { get() { return 1 } }\nconst x = o.get()`))).toBe('number')
    expect(describe(shapeOf(`function f() { if (a) return 1; return 2 }\nconst x = f()`))).toBe(
      'number'
    )
    expect(describe(shapeOf(`function f() {}\nconst x = f()`))).toBe('undefined')
  })

  it('respects scope and shadowing', () => {
    const source = `const x = 1\nfunction f() { const x = 'a'; return x }\nconst y = f()`
    expect(describe(shapeOf(source, 'y'))).toBe('string')
    expect(describe(shapeOf(`const $today = 1\nconst x = $today`))).toBe('number')
    expect(describe(shapeOf(`{ let a = 'inner' }\nconst a = 1\nconst x = a`))).toBe('number')
  })

  it('types native values and statics', () => {
    expect(describe(shapeOf(`const x = 'a b'.split(' ')`))).toBe('string[]')
    expect(describe(shapeOf(`const x = [1, 2].map((n) => String(n))`))).toBe('string[]')
    expect(describe(shapeOf(`const x = [1, 2].find((n) => n > 1)`))).toBe('number')
    expect(describe(shapeOf(`const x = Math.max(1, 2)`))).toBe('number')
    expect(describe(shapeOf(`const x = JSON.stringify({})`))).toBe('string')
    expect(describe(shapeOf(`const x = Object.keys({ a: 1 })`))).toBe('string[]')
    expect(describe(shapeOf(`const x = Object.values({ a: 1, b: 2 })`))).toBe('number[]')
    expect(describe(shapeOf(`const x = new Date()`))).toBe('Date')
    expect(describe(shapeOf(`const x = [[1], [2]].flat()`))).toBe('number[]')
    expect(describe(shapeOf(`const x = await Promise.all([$today, 1])`))).toBe('[$Date, number]')
    expect(describe(shapeOf(`const x = (1.5).toFixed(1)`))).toBe('string')
  })

  it('builds tables from rows', () => {
    expect(columns(shapeOf(`const x = $Table.fromRows([{ a: 1, b: 'x' }])`))).toEqual(['a', 'b'])
    expect(columns(shapeOf(`const x = new $Table($csv('orders').rows)`))).toEqual(ORDERS)
    const mapped = `const x = $Table.fromRows($csv('orders').rows.map((r) => ({ ...r, big: r.qty > 2 })))`
    expect(columns(shapeOf(mapped))).toEqual([...ORDERS, 'big'])
  })
})

suite('TypeScript', () => {
  it('is not confused by annotations, casts, and generics', () => {
    const ts = (source: string, name = 'x'): Shape => shapeOf(source, name, true)
    expect(columns(ts(`import o from 'orders'\nconst x: unknown = o as any`))).toEqual(ORDERS)
    expect(columns(ts(`const x = $csv('orders')!`))).toEqual(ORDERS)
    expect(columns(ts(`const x = $csv('orders') satisfies object`))).toEqual(ORDERS)
    expect(describe(ts(`function f(n: number): string { return String(n) }\nconst x = f(1)`))).toBe(
      'string'
    )
    expect(describe(ts(`const f = <T,>(v: T): T => v\nconst x = f<number>(1)`))).toBe('any')
    expect(describe(ts(`$csv('orders').where((x: any) => x.qty > 1)`))).toContain('order_id')
    expect(describe(ts(`function f(x: string[]) {}`))).toBe('string[]')
    expect(
      describe(ts(`interface Row { qty: number }\nfunction f(r: Row) { const x = r.qty }`))
    ).toBe('number')
    expect(describe(ts(`declare const y: number\nlet x: string`))).toBe('string')
  })
})

suite('robustness', () => {
  it('never throws on broken or odd code', () => {
    const sources = [
      '',
      'const',
      'const x = ',
      'import x from',
      'import { } from',
      '$csv(',
      '$csv("orders").',
      'orders.where((row) => row.',
      'const { a, ...b } = ; const [c] =',
      'function f( { return',
      'x.y.z(((',
      '}}}}',
      'const x = x',
      'const a = b; const b = a; const x = a',
      'function f() { return f() }\nconst x = f()',
      'const f = () => g(); const g = () => f(); const x = f()',
      'for (const x of x) {}',
      'class A { m() { return this.m() } }'
    ]
    for (const source of sources) {
      const analysis = analyze(source, fixtureEnv())
      expect(() => typeOfName(analysis, 'x'), source).not.toThrow()
      expect(() => analysis.exports(), source).not.toThrow()
    }
  })

  it('gives up on runaway chains instead of hanging', () => {
    const deep = `const x = ${'('.repeat(300)}1${')'.repeat(300)}`
    expect(() => shapeOf(deep)).not.toThrow()
    const long = `const x = $csv('orders')${'.head()'.repeat(400)}`
    expect(() => shapeOf(long)).not.toThrow()
  })

  it('does not follow modules that import each other forever', () => {
    const pages = [
      ...fixturePages(),
      makePage({
        id: 'a',
        title: 'a',
        type: 'javascript',
        spaceId: 's1',
        content: `import b from 'b'\nexport default b`
      }),
      makePage({
        id: 'b',
        title: 'b',
        type: 'javascript',
        spaceId: 's1',
        content: `import a from 'a'\nexport default a`
      })
    ]
    const { analysis } = at(`import x from 'a'`, { pages })
    expect(typeOfName(analysis, 'x').t).toBe('unknown')
  })
})

suite('helpers', () => {
  it('reads string literals, even unfinished ones', () => {
    expect(stringValue('"abc"')).toBe('abc')
    expect(stringValue("'a\\'b'")).toBe("a'b")
    expect(stringValue('"a\\nb"')).toBe('a\nb')
    expect(stringValue('"abc')).toBe('abc')
    expect(stringValue('"')).toBe('')
    expect(stringValue('"\\u0041"')).toBe('A')
  })

  it('splits signatures', () => {
    expect(signatureParams('(n, unit) → $Date')).toEqual(['n', 'unit'])
    expect(signatureParams('(n=5) → $Table')).toEqual(['n=5'])
    expect(signatureParams('() → number')).toEqual([])
    expect(
      signatureParams('(callback: (item: T, index: number) => U, thisArg?: any): U[]')
    ).toEqual(['callback: (item: T, index: number) => U', 'thisArg?: any'])
    expect(signatureParams('number')).toBeNull()
  })
})

suite('parameters of the script’s own functions', () => {
  it('takes a parameter’s type from the first call that passes one', () => {
    const source = `import orders from 'orders'
function top(table, n) { return table.where('status', 'paid').head(n) }
const best = top(orders, 3)
const pick = (rows, label = 'x') => rows.select('qty')
const few = pick(orders)`
    expect(shapeOf(source, 'table').t).toBe('table')
    expect(shapeOf(source, 'n').t).toBe('number')
    expect(columns(shapeOf(source, 'best'))).toEqual(ORDERS)
    expect(columns(shapeOf(source, 'few'))).toEqual(['qty'])
  })

  it('gives up quietly on recursion and on names that are not the function', () => {
    const source = `function walk(node) { return node ? walk(node.next) : node }
function other(x) { return x }
{ const other = (y) => y; other(1) }`
    expect(shapeOf(source, 'node').t).toBe('unknown')
    expect(shapeOf(source, 'x').t).toBe('unknown')
    expect(shapeOf(source, 'y').t).toBe('number')
  })
})
