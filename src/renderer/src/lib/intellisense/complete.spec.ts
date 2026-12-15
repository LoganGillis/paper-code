import { describe, expect, it } from 'vitest'
import { DATE_MEMBERS, GROUPED_MEMBERS, TABLE_MEMBERS } from '@shared/helpers/docs'
import {
  completionsAt,
  importEdit,
  importName,
  roleAt,
  type Completions,
  type Info,
  type Item
} from './complete'
import { at, type FixtureOptions } from './fixtures'

type Options = FixtureOptions & { typescript?: boolean; explicit?: boolean }

function complete(source: string, options: Options = {}): Completions | null {
  const { analysis, pos } = at(source, options)
  return completionsAt(analysis, pos, options.explicit)
}

function labels(source: string, options: Options = {}): string[] {
  return (complete(source, options)?.items ?? []).map((item) => item.label)
}

function item(source: string, label: string, options: Options = {}): Item {
  const found = complete(source, options)?.items.find((entry) => entry.label === label)
  if (!found) throw new Error(`no "${label}" in ${labels(source, options).join(', ')}`)
  return found
}

async function infoOf(entry: Item): Promise<Info> {
  return typeof entry.info === 'function' ? entry.info() : (entry.info ?? {})
}

const ORDERS = ['order_id', 'date', 'customer', 'region', 'sku', 'qty', 'status']
const IMPORT = `import orders from 'orders'\nimport products from 'products'\n`

describe('page names', () => {
  it('offers CSV pages in $csv and JSON pages in $json', () => {
    const csv = labels(`$csv("¶")`)
    expect(csv).toContain('orders')
    expect(csv).toContain('Q1 sales')
    expect(csv).toContain('Home/orders')
    expect(csv).not.toContain('settings')
    expect(csv).not.toContain('utils')
    const json = labels(`$json('¶')`)
    expect(json).toEqual(expect.arrayContaining(['settings', 'broken', 'Home/rates']))
    expect(json).not.toContain('orders')
  })

  it('offers CSV, JSON, and script pages to import and require, never Markdown or itself', () => {
    for (const source of [`import x from "¶"`, `const x = require("¶")`, `await import("¶")`]) {
      const list = labels(source)
      expect(list, source).toEqual(
        expect.arrayContaining(['orders', 'settings', 'utils', 'legacy'])
      )
      expect(list, source).not.toContain('notes')
      expect(list, source).not.toContain('script')
    }
  })

  it('lists the nearest pages first and spells out ambiguous ones', () => {
    const list = labels(`$csv("¶")`)
    expect(list.indexOf('orders')).toBeLessThan(list.indexOf('Home/orders'))
    expect(list).toContain('Workshop/Data/dup')
    expect(list).toContain('Workshop/Old/dup')
    expect(list).not.toContain('dup')
  })

  it('completes a path one step at a time', () => {
    expect(item(`$csv("¶")`, 'Home/')).toMatchObject({ kind: 'folder', stay: true, again: true })
    expect(labels(`$csv("Home/¶")`)).toEqual(['Home/orders'])
    const inSpace = labels(`$csv("Workshop/¶")`)
    expect(inSpace).toEqual(expect.arrayContaining(['Workshop/orders', 'Workshop/Data/archive']))
    expect(inSpace).toContain('Workshop/Data/')
    expect(labels(`$csv("Workshop/Data/¶")`)).toEqual(
      expect.arrayContaining(['Workshop/Data/archive', 'Workshop/Data/dup'])
    )
  })

  it('says what a page is and, once read, what it holds', async () => {
    const orders = item(`$csv("¶")`, 'orders')
    expect(orders.detail).toBe('CSV · Workshop')
    const info = await infoOf(orders)
    expect(info.code).toContain('12 rows × 7 columns')
    expect(info.grid?.[0]).toEqual(['order_id', 'number', '1001, 1002, 1003, …'])
    const settings = await infoOf(item(`$json("¶")`, 'settings'))
    expect(settings.grid?.map((row) => row[0])).toContain('owner')
  })

  it('replaces the whole string and reports its quote', () => {
    const found = complete(`$csv('ord¶ers')`)
    expect(found).toMatchObject({ from: 6, to: 12, string: { quote: "'", closed: true } })
    expect(complete(`$csv("ord¶`)?.string).toEqual({ quote: '"', closed: false })
  })
})

describe('members', () => {
  it('offers table methods after a table, however it was made', () => {
    const names = TABLE_MEMBERS.map((doc) => doc.label)
    for (const source of [
      `${IMPORT}orders.¶`,
      `$csv("orders").¶`,
      `const t = require('orders')\nt.wh¶`,
      `${IMPORT}orders.where('status', 'paid').sort('qty').¶`,
      `${IMPORT}orders.groupBy('region').count().¶`
    ]) {
      expect(labels(source), source).toEqual(names)
    }
    expect(labels(`${IMPORT}orders.¶`)).not.toContain('region')
  })

  it('offers grouped and date members', () => {
    expect(labels(`${IMPORT}orders.groupBy('region').¶`)).toEqual(
      GROUPED_MEMBERS.map((d) => d.label)
    )
    const dates = DATE_MEMBERS.map((doc) => doc.label)
    expect(labels(`$today.¶`)).toEqual(dates)
    expect(labels(`$today.addDays(1).startOf('week').¶`)).toEqual(dates)
    expect(labels(`const d = $date('2026-01-01')\nd.for¶`)).toEqual(dates)
  })

  it('offers a row’s columns first, in header order', () => {
    for (const source of [
      `${IMPORT}orders.where((row) => row.¶)`,
      `${IMPORT}orders.rows.map((r) => r.¶)`,
      `${IMPORT}orders.assign({ total: (row) => row.¶ })`,
      `${IMPORT}for (const row of orders) row.¶`,
      `${IMPORT}orders[0].¶`,
      `${IMPORT}const [first] = orders\nfirst.q¶`,
      `${IMPORT}orders.toObjects().filter((row) => row.¶)`
    ]) {
      expect(labels(source).slice(0, 7), source).toEqual(ORDERS)
    }
    const qty = item(`${IMPORT}orders.where((row) => row.¶)`, 'qty')
    expect(qty).toMatchObject({ kind: 'column', detail: 'number' })
    expect(qty.boost).toBeGreaterThan(50)
  })

  it('tracks columns through a chain into the callback', () => {
    const source = `${IMPORT}orders.leftJoin(products, 'sku').assign({ total: (r) => r.qty * r.unit_price }).where((row) => row.¶)`
    const list = labels(source)
    expect(list).toEqual(expect.arrayContaining(['unit_price', 'category', 'total', 'qty']))
    expect(
      labels(`${IMPORT}orders.select('qty', 'sku').where((row) => row.¶)`).slice(0, 2)
    ).toEqual(['qty', 'sku'])
    expect(
      labels(`${IMPORT}orders.groupBy('region').count().where((g) => g.¶)`).slice(0, 2)
    ).toEqual(['region', 'count'])
  })

  it('writes a column that is not an identifier in brackets', () => {
    const source = `const sales = $csv('Q1 sales')\nsales.where((row) => row.Or¶)`
    const found = complete(source)
    const date = found?.items.find((entry) => entry.label === 'Order Date')
    const dot = source.replace('¶', '').lastIndexOf('.')
    expect(date).toMatchObject({ insert: '["Order Date"]', replaceFrom: dot })
    expect(item(`const sales = $csv('Q1 sales')\nsales[0]?.¶`, 'Paid?').insert).toBe('?.["Paid?"]')
    expect(item(source, 'col4').insert).toBeUndefined()
  })

  it('offers the keys of a JSON value, nested', () => {
    expect(labels(`import s from 'settings'\ns.¶`).slice(0, 6)).toEqual([
      'name',
      'retries',
      'debug',
      'owner',
      'regions',
      'plans'
    ])
    expect(labels(`$json('settings').owner.¶`).slice(0, 2)).toEqual(['email', 'full name'])
    expect(labels(`$json('settings').plans[0].¶`).slice(0, 4)).toEqual([
      'id',
      'seats',
      'tags',
      'trial'
    ])
    expect(labels(`$json('settings').plans.map((plan) => plan.¶)`).slice(0, 2)).toEqual([
      'id',
      'seats'
    ])
    expect(item(`$json('settings').¶`, 'owner').detail).toContain('email')
  })

  it('offers a module’s exports', () => {
    expect(labels(`import * as u from 'utils'\nu.¶`).slice(0, 5)).toEqual([
      'TAX',
      'total',
      'paid',
      'later',
      'default'
    ])
    expect(labels(`import u from 'utils'\nu.¶`).slice(0, 2)).toEqual(['label', 'version'])
    expect(labels(`const l = require('legacy')\nl.¶`).slice(0, 3)).toEqual([
      'helper',
      'limit',
      'table'
    ])
    expect(labels(`import { paid } from 'utils'\npaid().¶`)).toEqual(
      TABLE_MEMBERS.map((d) => d.label)
    )
  })

  it('offers secret names after $secrets, and nothing when they are unknown', () => {
    expect(labels(`$secrets.¶`)).toEqual(['API_KEY', 'DB_URL'])
    expect(complete(`$secrets.¶`, { secrets: null })?.items ?? []).toEqual([])
  })

  it('offers $Table statics', () => {
    expect(labels(`$Table.¶`)).toEqual(['fromCsv', 'fromRows', 'from', 'fromJson'])
  })

  it('offers nothing after a value it cannot type, a number, or a table’s non-member', () => {
    expect(complete(`mystery.¶`)).toBeNull()
    expect(complete(`const n = 1.¶`)).toBeNull()
  })

  it('still works when the next line is swallowed by the dot', () => {
    expect(labels(`${IMPORT}const t = orders.¶\nconst x = 1`)).toEqual(
      TABLE_MEMBERS.map((d) => d.label)
    )
  })

  it('empties the first quoted field of a helper snippet so the list can fill it', () => {
    expect(item(`${IMPORT}orders.¶`, 'where')).toMatchObject({
      snippet: 'where("${}", ${})',
      again: true
    })
    expect(item(`${IMPORT}orders.¶`, 'head').snippet).toBe('head(${n})')
    expect(item(`$today.¶`, 'format')).toMatchObject({ snippet: 'format("${}")', again: true })
  })
})

describe('string arguments', () => {
  it('offers columns wherever a method takes one', () => {
    for (const call of [
      `where("¶")`,
      `sort("¶")`,
      `sort(["¶"])`,
      `groupBy("¶")`,
      `sum("¶")`,
      `mean('¶')`,
      `min("¶")`,
      `select("¶")`,
      `drop("¶")`,
      `unique("¶")`,
      `dropNull("¶")`,
      `fill("¶", 0)`,
      `groupBy('region').sum("¶")`,
      `rename({ "¶": 'x' })`,
      `where({ "¶": 1 })`
    ]) {
      expect([...labels(`${IMPORT}orders.${call}`)].sort(), call).toEqual([...ORDERS].sort())
    }
  })

  it('leaves out columns already listed', () => {
    expect(labels(`${IMPORT}orders.select("qty", "¶")`)).not.toContain('qty')
    expect(labels(`${IMPORT}orders.select("qty", "¶", 'sku')`)).not.toContain('sku')
    expect(labels(`${IMPORT}orders.sort(["qty", "¶"])`)).not.toContain('qty')
    expect(labels(`${IMPORT}orders.where("qty", "¶")`)).not.toContain('qty')
  })

  it('offers the columns both tables have for a join', () => {
    expect(labels(`${IMPORT}orders.leftJoin(products, "¶")`)).toEqual(['sku'])
    expect(labels(`${IMPORT}orders.innerJoin(products, { left: "¶" })`)).toEqual(ORDERS)
    expect(labels(`${IMPORT}orders.innerJoin(products, { left: "sku", right: "¶" })`)).toContain(
      'unit_price'
    )
  })

  it('offers a column’s values to compare against', () => {
    const values = ['paid', 'pending', 'refunded']
    for (const source of [
      `orders.where("status", "¶")`,
      `orders.where({ status: "¶" })`,
      `orders.where((row) => row.status === "¶")`,
      `orders.where((row) => "¶" !== row.status)`,
      `orders.rows.filter((row) => row.status == '¶')`,
      `for (const row of orders) { switch (row.status) { case "¶": break } }`,
      `orders.where((row) => ["¶"].includes(row.status))`,
      `orders.where((row) => row.status.startsWith("¶"))`,
      `const { status } = orders[0]\nif (status === "¶") {}`
    ]) {
      expect(labels(`${IMPORT}${source}`), source).toEqual(values)
    }
    expect(labels(`${IMPORT}orders.where((row) => ["paid", "¶"].includes(row.status))`)).toEqual([
      'pending',
      'refunded'
    ])
    expect(labels(`$json('settings').plans.filter((plan) => plan.id === "¶")`)).toEqual([
      'free',
      'team'
    ])
  })

  it('puts number columns first for a method that adds them up', () => {
    expect(labels(`${IMPORT}orders.sum("¶")`).slice(0, 2)).toEqual(['order_id', 'qty'])
    expect(labels(`${IMPORT}orders.sort("¶")`)[1]).toBe('date')
  })

  it('offers quoted values for an empty value argument, when asked', () => {
    const asked = { explicit: true }
    expect(labels(`${IMPORT}orders.where("status", ¶)`, asked)).toEqual([
      '"paid"',
      '"pending"',
      '"refunded"'
    ])
    expect(labels(`${IMPORT}orders.where("qty", ¶)`, asked).slice(0, 2)).toEqual(['3', '2'])
    expect(complete(`${IMPORT}orders.where("status", ¶)`)).toBeNull()
    expect(labels(`${IMPORT}orders.where(¶)`, asked)).toContain('$today')
  })

  it('offers nothing for a number column’s value or a plain string', () => {
    expect(complete(`${IMPORT}orders.where("qty", "¶")`)).toBeNull()
    expect(complete(`const s = "¶"`)).toBeNull()
    expect(complete(`console.log("¶")`)).toBeNull()
    expect(complete(`${IMPORT}orders.rename({ qty: "¶" })`)).toBeNull()
  })

  it('offers units, directions, weekdays, aggregations, and format tokens', () => {
    const units = [
      'year',
      'quarter',
      'month',
      'week',
      'day',
      'hour',
      'minute',
      'second',
      'millisecond'
    ]
    expect(labels(`$today.add(1, "¶")`)).toEqual(units)
    expect(labels(`$today.startOf("¶")`)).toEqual(units)
    expect(labels(`$now.diff($today, "¶")`)).toEqual(units)
    expect(labels(`$today.isSame($now, '¶')`)).toEqual(units)
    expect(labels(`$today.next("¶")`)).toContain('friday')
    expect(labels(`${IMPORT}orders.sort("qty", "¶")`)).toEqual(['asc', 'desc'])
    expect(labels(`${IMPORT}orders.groupBy('region').agg({ qty: "¶" })`)).toEqual([
      'sum',
      'mean',
      'min',
      'max',
      'count',
      'first',
      'last',
      'median',
      'std',
      'variance',
      'mode',
      'distinct',
      'list'
    ])
    expect(labels(`${IMPORT}orders.pivot("region", "status", "qty", "¶")`)).toContain('mean')
    expect(labels(`$date.range($today, $tomorrow, 1, "¶")`)).toContain('quarter')
    const empty = labels(`$today.format("¶")`)
    expect(empty).toEqual(expect.arrayContaining(['YYYY-MM-DD', 'MMMM', 'dddd']))
    const later = complete(`$today.format("YYYY-M¶")`)
    expect(later?.from).toBe(`$today.format("YYYY-`.length)
    expect(later?.items.map((entry) => entry.label)).toContain('MMMM')
    expect(later?.items.every((entry) => entry.stay)).toBe(true)
  })

  it('offers secret names to $secret and $secrets["…"]', () => {
    expect(labels(`$secret("¶")`)).toEqual(['API_KEY', 'DB_URL'])
    expect(labels(`$secrets["¶"]`)).toEqual(['API_KEY', 'DB_URL'])
  })

  it('offers columns for a bracket key', () => {
    expect(labels(`const sales = $csv('Q1 sales')\nsales[0]["¶"]`)).toContain('Order Date')
  })

  it('works in a string that is still open', () => {
    expect(labels(`${IMPORT}orders.where("sta¶`)).toEqual(ORDERS)
    expect(labels(`$csv("ord¶`)).toContain('orders')
  })
})

describe('object keys and patterns', () => {
  it('offers columns as keys of rename, where, fill, and agg', () => {
    expect(labels(`${IMPORT}orders.rename({ ¶ })`)).toEqual(ORDERS)
    expect(labels(`${IMPORT}orders.where({ status: 'paid', ¶ })`)).not.toContain('status')
    expect(item(`${IMPORT}orders.where({ re¶ })`, 'region').insert).toBe('region: ')
    expect(item(`${IMPORT}orders.groupBy('region').agg({ ¶ })`, 'qty')).toMatchObject({
      snippet: 'qty: "${}"',
      again: true
    })
    expect(item(`$csv('Q1 sales').rename({ ¶ })`, 'Order Date').insert).toBe('"Order Date": ')
    expect(labels(`${IMPORT}orders.innerJoin(products, { ¶ })`)).toEqual(['left', 'right'])
  })

  it('offers nothing special in an unrelated object', () => {
    expect(complete(`const o = { ¶ }`)).toBeNull()
    expect(complete(`const o = { na¶ }`)).toBeNull()
  })

  it('offers a row’s columns inside a destructuring pattern', () => {
    expect(labels(`${IMPORT}const { ¶ } = orders[0]`)).toEqual(ORDERS)
    expect(labels(`${IMPORT}const { qty, ¶ } = orders[0]`)).not.toContain('qty')
    expect(labels(`${IMPORT}orders.where(({ ¶ }) => true)`)).toEqual(ORDERS)
    expect(labels(`const { ¶ } = $json('settings')`)).toContain('owner')
    expect(item(`const { ¶ } = $csv('Q1 sales')[0]`, 'Order Date').insert).toBe(
      '"Order Date": orderDate'
    )
  })

  it('offers a module’s exports inside import braces', () => {
    expect(labels(`import { ¶ } from 'utils'`)).toEqual(['TAX', 'total', 'paid', 'later'])
    expect(labels(`import { TAX, t¶ } from 'utils'`)).toEqual(['total', 'paid', 'later'])
    expect(labels(`import { ¶ } from 'settings'`)).toContain('retries')
    expect(labels(`import { ¶ } from 'legacy'`)).toEqual(['helper', 'limit', 'table'])
    expect(labels(`import { ¶ } from 'orders'`)).toEqual(['rows', 'columns', 'shape', 'length'])
  })
})

describe('bare names', () => {
  it('offers $ helpers and sandbox globals, never what the sandbox lacks', () => {
    const list = labels(`$¶`)
    expect(list).toEqual(expect.arrayContaining(['$today', '$csv', '$json', '$secret', '$Table']))
    const plain = labels(`con¶`)
    expect(plain).toContain('console')
    expect(plain).toContain('Math')
    for (const missing of [
      'Intl',
      'URL',
      'URLSearchParams',
      'fetch',
      'process',
      'Buffer',
      'window'
    ]) {
      expect(plain, missing).not.toContain(missing)
    }
  })

  it('opens the page list straight after $csv, $json, $secret, and require', () => {
    expect(item(`$c¶`, '$csv')).toMatchObject({ snippet: '$csv("${}")', again: true })
    expect(item(`$j¶`, '$json')).toMatchObject({ snippet: '$json("${}")', again: true })
    expect(item(`$s¶`, '$secret')).toMatchObject({ snippet: '$secret("${}")', again: true })
    expect(item(`req¶`, 'require')).toMatchObject({ snippet: 'require("${}")', again: true })
  })

  it('offers to import a page whose name is typed', () => {
    expect(item(`ord¶`, 'orders')).toMatchObject({
      kind: 'import',
      detail: 'import from "orders"',
      addImport: { name: 'orders', spec: 'orders' }
    })
    expect(item(`q1¶`, 'q1Sales').addImport).toEqual({ name: 'q1Sales', spec: 'Q1 sales' })
    expect(item(`ut¶`, 'utils').addImport).toEqual({ name: 'utils', spec: 'utils' })
    expect(item(`ra¶`, 'rates').addImport).toEqual({ name: 'rates', spec: 'Home/rates' })
  })

  it('does not offer a page that is already imported or whose name is taken', () => {
    expect(labels(`import orders from 'orders'\nord¶`)).not.toContain('orders')
    const renamed = complete(`import data from 'orders'\nord¶`)?.items ?? []
    expect(renamed.some((entry) => entry.addImport?.spec === 'orders')).toBe(false)
    expect(labels(`const orders = 1\nord¶`)).not.toContain('orders')
    expect(labels(`function f(settings) { se¶ }`)).not.toContain('settings')
  })

  it('does not repeat a global the script shadows', () => {
    expect(labels(`const console = 1\ncon¶`)).not.toContain('console')
  })

  it('stays out of comments, declarations, numbers, and templates', () => {
    expect(complete(`// ord¶`)).toBeNull()
    expect(complete(`/* $csv("¶") */`)).toBeNull()
    expect(complete(`const ord¶`)).toBeNull()
    expect(complete(`function f(ord¶) {}`)).toBeNull()
    expect(complete('const s = `ord¶`')).toBeNull()
    expect(complete(`const n = 12¶`)).toBeNull()
    expect(complete(`const o = { ord¶: 1 }`)).toBeNull()
  })

  it('completes inside a template’s ${…}', () => {
    expect(labels('import orders from "orders"\nconst s = `n: ${orders.¶}`')).toContain('where')
  })

  it('offers nothing unasked at an empty spot, and the globals when asked', () => {
    expect(complete(`const x = ¶`)).toBeNull()
    expect(labels(`const x = ¶`, { explicit: true })).toContain('$today')
  })
})

describe('TypeScript', () => {
  it('completes the same through annotations and casts', () => {
    const options = { typescript: true }
    expect(
      labels(`import orders from 'orders'\nconst t: unknown = orders as any\nt.¶`, options)
    ).toEqual(TABLE_MEMBERS.map((doc) => doc.label))
    expect(
      labels(
        `import orders from 'orders'\norders.where((row: any): boolean => row.¶)`,
        options
      ).slice(0, 7)
    ).toEqual(ORDERS)
    expect(labels(`const t = $csv('orders')!\nt.where("¶")`, options)).toEqual(ORDERS)
    expect(complete(`const x: str¶`, options)).toBeNull()
  })
})

describe('while a page is still being read', () => {
  it('offers table methods but no columns', () => {
    const options = { loading: ['orders'] }
    expect(labels(`import orders from 'orders'\norders.¶`, options)).toContain('where')
    expect(complete(`import orders from 'orders'\norders.where("¶")`, options)).toBeNull()
  })
})

describe('helpers', () => {
  it('reads an argument’s role, repeating the last for rest arguments', () => {
    expect(roleAt(['column', 'value'], 1)).toBe('value')
    expect(roleAt(['column', 'value'], 2)).toBeNull()
    expect(roleAt(['columns'], 3)).toBe('columns')
    expect(roleAt(undefined, 0)).toBeNull()
  })

  it('places an import after the last one, in the script’s own style', () => {
    const edit = (source: string): string => {
      const { analysis, source: text } = at(source)
      const { from, insert } = importEdit(analysis, 'orders', 'orders')
      return text.slice(0, from) + insert + text.slice(from)
    }
    expect(edit(`const x = 1`)).toBe(`import orders from 'orders'\nconst x = 1`)
    expect(edit(``)).toBe(`import orders from 'orders'\n`)
    expect(edit(`import a from "a";\nimport b from "b";\n\nrun()`)).toBe(
      `import a from "a";\nimport b from "b";\nimport orders from "orders";\n\nrun()`
    )
    expect(edit(`import a from 'a'\nconst x = 1`)).toBe(
      `import a from 'a'\nimport orders from 'orders'\nconst x = 1`
    )
    const { analysis } = at(`const x = 1`)
    expect(importEdit(analysis, 'it', "it's").insert).toBe(`import it from 'it\\'s'\n`)
  })

  it('names an import after the page', () => {
    const free = (): boolean => false
    expect(importName('orders', free)).toBe('orders')
    expect(importName('Q1 sales', free)).toBe('q1Sales')
    expect(importName('2026 plan', free)).toBe('_2026Plan')
    expect(importName('class', free)).toBe('classPage')
    expect(importName('!!!', free)).toBe('page')
    expect(importName('orders', (name) => name === 'orders')).toBe('orders2')
  })
})

describe('helper library', () => {
  it('lists the methods of $csv, $json, $date, and $fmt after a dot', () => {
    expect(labels(`$csv.¶`)).toEqual(['save', 'parse', 'stringify'])
    expect(labels(`$json.¶`)).toEqual(
      expect.arrayContaining(['save', 'get', 'set', 'diff', 'toTable'])
    )
    expect(labels(`$date.¶`)).toEqual(['parse', 'range'])
    expect(labels(`$fmt.¶`)).toEqual(
      expect.arrayContaining(['number', 'money', 'percent', 'bytes'])
    )
    expect(labels(`$fmt.¶`)).not.toContain('call')
    expect(labels(`$f¶`)).toContain('$fmt')
  })

  it('offers columns in the new table methods', () => {
    expect(labels(`${IMPORT}orders.pivot("¶")`)).toEqual(expect.arrayContaining(ORDERS))
    expect(labels(`${IMPORT}orders.top("¶")`)[0]).toBe('order_id')
    expect(labels(`${IMPORT}orders.cast({ ¶ })`)).toEqual(expect.arrayContaining(['qty', 'date']))
    expect(labels(`${IMPORT}orders.lookup(products, "¶")`)).toEqual(['sku'])
  })

  it('follows columns through joins and reshapes', () => {
    const joined = labels(`${IMPORT}orders.fullJoin(products, "sku").sort("¶")`)
    expect(joined).toEqual(expect.arrayContaining(['product', 'unit_price', 'qty']))
    const pivoted = labels(`${IMPORT}orders.pivot("region", "status", "qty").sort("¶")`)
    expect(pivoted).toEqual(expect.arrayContaining(['region', 'paid', 'pending', 'refunded']))
    const looked = labels(
      `${IMPORT}orders.lookup(products, "sku", "unit_price").assign({ total: (row) => row.¶ })`
    )
    expect(looked).toContain('unit_price')
    expect(labels(`${IMPORT}orders.describe().where("¶")`)).toEqual(
      expect.arrayContaining(['column', 'mean', 'q3'])
    )
    expect(labels(`${IMPORT}orders.find((row) => row.¶)`)).toEqual(expect.arrayContaining(ORDERS))
    expect(labels(`${IMPORT}orders.groupBy("region").map((rows, key) => key.¶)`)).toContain(
      'region'
    )
    expect(
      labels(`${IMPORT}const t = $csv.save("copy", orders.select("qty"))\nt.where("¶")`)
    ).toEqual(['qty'])
  })
})
